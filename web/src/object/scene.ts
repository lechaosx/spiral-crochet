import {
  BufferAttribute,
  BufferGeometry,
  Plane as ClippingPlane,
  Color,
  ColorManagement,
  LinearSRGBColorSpace,
  Mesh,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { Selection } from '../editor/selection.ts';
import type { Stretch } from '../pattern/summary.ts';
import type { Shape } from '../shape/nodes.ts';
import type { StartsAt } from '../shape/view.ts';
import { type Cut, isCutAway, type Plane, workedPairs } from './cut.ts';
import { arrowMaterial, COLOURS, type Colours, tileMaterial, tileUniforms } from './materials.ts';
import { CORNERS, LOOKS, middleOf, type ObjectModel, TILE_TRIANGLES } from './model.ts';
import { boundsOfRings, outlineOf, type Rings, ringsOf } from './outline.ts';
import { createViewpoint, type Seen } from './viewpoint.ts';

/** Everything that decides what is seen, apart from where it is seen from. */
export interface Sight {
  readonly model: ObjectModel;
  /** The drawn shape lies over the stitches, and those that are far off it are coloured. */
  readonly hasDrawn: boolean;
  readonly hasSpiral: boolean;
  /** Takes away the side that its direction points to. */
  readonly cut: { readonly plane: Plane; readonly edges: Cut } | null;
  readonly chosen: { readonly stitch: number; readonly stretch: Stretch } | null;
  /** The last stitch before what is shown only faintly; null if all of it is shown alike. */
  readonly upTo: number | null;
  readonly selection: Selection | null;
  /** The stitches of each part, if a press chooses one of those and not a stitch. */
  readonly parts: readonly Stretch[] | null;
  /** It is that of an earlier shape. */
  readonly isOld: boolean;
  /** The shape that was asked for, where the stitches do not come out like it. */
  readonly wanted: Shape | null;
  /** What the shape would be with a problem solved. */
  readonly proposal: Shape | null;
  readonly startsAt: StartsAt;
}

/** Elements that are kept over a place of the object, or around a shape. */
export interface Tags {
  readonly start: HTMLElement;
  readonly chosen: HTMLElement;
  readonly wanted: SVGPathElement;
  readonly proposal: SVGPathElement;
}

export interface ObjectScene {
  show(sight: Sight): void;
  zoom(factor: number): void;
  /** Turns the object, by angles in radians. */
  turn(sideways: number, upward: number): void;
  /** Moves the object across the screen, by parts of what is in view. */
  move(right: number, up: number): void;
  /** Back to the front, slightly from above, with all of it in view. */
  showAll(): void;
  /** Looks straight at the cut. */
  faceCut(): void;
  /** Turns a stitch to the front if it is at the back. */
  reveal(stitch: number): void;
  /** Goes close to a stitch, unless the user has chosen what is in view and it does not insist. */
  approach(stitch: number, insists: boolean): void;
  /** Takes the colours of the style sheet again. */
  repaint(): void;
  dispose(): void;
}

/** Least that is seen above and below the stitch that is approached, in mm. */
const NEAREST = 30;
/** An object that is shorter than this has few lines of the drawn shape, in pixels. */
const SMALL = 400;
/** Pixels that a pointer may wander while it chooses a stitch. */
const SLACK = 5;

/** Draws the object into an element. Throws where the browser cannot draw in 3D. */
export function createScene(
  host: HTMLElement,
  tags: Tags,
  onChoose: (stitch: number | null) => void,
  onOpen: (stitch: number) => void,
  onSeen: (seen: Seen) => void,
): ObjectScene {
  // Colours are used as the style sheet gives them.
  ColorManagement.enabled = false;
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.localClippingEnabled = true;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);

  const colours = Object.fromEntries(
    Object.keys(COLOURS).map((name) => [name, new Color()]),
  ) as unknown as Colours;
  const clipping = new ClippingPlane();
  const uniforms = tileUniforms(colours);
  const fabric = new Mesh(new BufferGeometry(), tileMaterial(uniforms, false));
  const toCome = new Mesh(fabric.geometry, tileMaterial(uniforms, true));
  const arrows = new Mesh(new BufferGeometry(), arrowMaterial(colours.spiral));
  const line = (colour: keyof Colours, linewidth: number, options: { isBehind?: boolean } = {}) => {
    const material = new LineMaterial({ linewidth });
    material.color = colours[colour];
    if (options.isBehind) {
      Object.assign(material, { transparent: true, opacity: 0.28, depthTest: false });
    }
    const lines = new LineSegments2(new LineSegmentsGeometry(), material);
    lines.frustumCulled = false;
    return lines;
  };
  const lines = {
    net: line('drawnLine', 1.2),
    netBehind: line('drawnLine', 1.2, { isBehind: true }),
    spiral: line('spiral', 2.2),
    worked: line('spiral', 4),
    point: line('marker', 3.5),
    pointBehind: line('marker', 3.5, { isBehind: true }),
    cutFabric: line('fabric', 1),
    cutDrawn: line('drawnLine', 2.5),
  };
  lines.cutFabric.material.worldUnits = true;
  const scene = new Scene();
  scene.add(fabric, toCome, arrows, ...Object.values(lines));
  // It is nearly always in view, and finding out takes longer than drawing it.
  for (const part of [fabric, toCome, arrows]) part.frustumCulled = false;

  let sight: Sight | null = null;
  let [wanted, proposal]: (Rings | null)[] = [null, null];
  let frame = 0;

  const readColours = () => {
    const probe = document.createElement('span');
    host.append(probe);
    for (const [name, token] of Object.entries(COLOURS)) {
      probe.style.color = `var(${token})`;
      colours[name as keyof Colours].setStyle(getComputedStyle(probe).color);
    }
    probe.remove();
  };

  const tag = (element: HTMLElement, at: Vector3 | null, out: Vector3) => {
    element.hidden = at === null;
    if (at === null) return;
    const isBehind = out.dot(view.camera.position.clone().sub(at)) < 0;
    element.classList.toggle('is-behind', isBehind);
    at.project(view.camera);
    const x = ((at.x + 1) / 2) * canvas.clientWidth;
    const y = ((1 - at.y) / 2) * canvas.clientHeight;
    element.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
  };

  const draw = () => {
    frame = 0;
    if (sight === null || canvas.clientWidth === 0) return;
    // Lines are as wide as their row has room for.
    const room = sight.model.stitchWidth * view.scale();
    const isWorked = lines.worked.visible;
    lines.spiral.material.linewidth = Math.min(3, Math.max(1, room * (isWorked ? 0.1 : 0.2)));
    lines.worked.material.linewidth = Math.min(5, Math.max(1.5, room * 0.3));
    // Lines that are close together would hide the stitches below them.
    const isSmall = longestOf(sight.model) * view.scale() < SMALL;
    for (const { geometry } of [lines.net, lines.netBehind]) {
      geometry.instanceCount = isSmall ? sight.model.drawn.coarse : Number.POSITIVE_INFINITY;
    }
    const size = Math.min(arrowSize(sight.model), 13 / view.scale());
    arrows.material.uniforms.size.value = Math.max(0.5 * sight.model.stitchWidth, size);
    renderer.render(scene, view.camera);
    onSeen(view.seen());
    const { model, chosen, cut } = sight;
    const start = sight.hasSpiral ? new Vector3().fromArray(model.places) : null;
    tag(tags.start, start, new Vector3().fromArray(model.outward));
    const marked = chosen === null || sight.isOld ? null : markOf(model, chosen.stitch);
    const isThere = marked !== null && !(cut && isCutAway(cut.plane, marked.place));
    tag(tags.chosen, isThere ? marked.place : null, marked?.outward ?? new Vector3());
    const { clientWidth: width, clientHeight: height } = canvas;
    for (const [element, rings] of [
      [tags.wanted, wanted],
      [tags.proposal, proposal],
    ] as const) {
      element.setAttribute('d', rings === null ? '' : outlineOf(rings, view.camera, width, height));
    }
  };
  const render = () => {
    if (frame === 0) frame = requestAnimationFrame(draw);
  };
  const view = createViewpoint(canvas, render);

  const setLine = (target: LineSegments2, pairs: Float32Array | null) => {
    target.visible = pairs !== null && pairs.length > 0;
    if (pairs === null || pairs.length === 0) return;
    target.geometry.dispose();
    target.geometry = new LineSegmentsGeometry().setPositions(pairs);
  };

  const layModel = (model: ObjectModel) => {
    const index = fabric.geometry.getIndex();
    const count = model.net.kinds.length;
    const needed = count * TILE_TRIANGLES.length;
    const isEnough = index !== null && index.count >= needed;
    // The triangles are the same for every pattern, so they stay where they are.
    if (isEnough) fabric.geometry.setIndex(null);
    fabric.geometry.dispose();
    fabric.geometry = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(model.tiles.positions, 3))
      .setAttribute('normal', new BufferAttribute(model.tiles.normals, 4, true))
      .setAttribute('looks', new BufferAttribute(model.tiles.looks, LOOKS))
      .setIndex(isEnough ? index : new BufferAttribute(trianglesFor(count), 1));
    fabric.geometry.setDrawRange(0, needed);
    toCome.geometry = fabric.geometry;
  };

  const layCut = ({ model, cut }: Sight) => {
    const plane = cut?.plane ?? { normal: { x: 0, y: 0, z: 0 }, at: 1 };
    const { x, y, z } = plane.normal;
    uniforms.cut.value.set(x, y, z, plane.at);
    clipping.normal.set(-x, -y, -z);
    clipping.constant = plane.at;
    const planes = cut === null ? [] : [clipping];
    for (const { material } of [lines.net, lines.netBehind, lines.spiral, lines.worked, arrows]) {
      material.clippingPlanes = planes;
    }
    setLine(lines.cutFabric, cut?.edges.fabric ?? null);
    setLine(lines.cutDrawn, cut?.edges.drawn ?? null);
    lines.cutFabric.material.linewidth = model.thickness;
    // In front of the fabric, which is as thick as it is.
    lines.cutDrawn.position.set(x, y, z).multiplyScalar(model.thickness / 2 + 0.5);
  };

  const laySpiral = ({ model, hasSpiral }: Sight) => {
    arrows.visible = hasSpiral;
    const path = hasSpiral ? spiralOver(model) : null;
    setLine(lines.spiral, path && pairsOf(path));
    if (path === null) return;
    // The way up to the chosen stitch is a part of the same line.
    const { attributes } = lines.spiral.geometry;
    lines.worked.geometry.dispose();
    lines.worked.geometry = new LineSegmentsGeometry();
    lines.worked.geometry.setAttribute('instanceStart', attributes.instanceStart);
    lines.worked.geometry.setAttribute('instanceEnd', attributes.instanceEnd);
    arrows.geometry.dispose();
    const { positions, offsets } = arrowsAlong(path, model);
    arrows.geometry = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(positions, 3))
      .setAttribute('offset', new BufferAttribute(offsets, 3));
  };

  const layPoint = ({ model: { drawn: shape }, selection }: Sight) => {
    const chosen =
      selection === null
        ? []
        : selection.kind === 'point'
          ? [shape.points[selection.index]]
          : [
              shape.points[selection.index],
              shape.sides[selection.index],
              shape.points[selection.index + 1],
            ];
    // An older object can have fewer points.
    const there = chosen.filter((path) => path !== undefined).map(pairsOf);
    const all = there.length === 0 ? null : Float32Array.from(there.flatMap((path) => [...path]));
    setLine(lines.point, all);
    setLine(lines.pointBehind, all);
  };

  const show = (next: Sight) => {
    const before = sight;
    sight = next;
    const isNew = before?.model !== next.model;
    const { model, hasDrawn, chosen } = next;
    if (isNew) {
      layModel(model);
      setLine(lines.net, model.drawn.net);
      setLine(lines.netBehind, model.drawn.net);
    }
    if (isNew || before?.cut !== next.cut) layCut(next);
    if (isNew || before?.hasSpiral !== next.hasSpiral) laySpiral(next);
    if (isNew || before?.selection !== next.selection) layPoint(next);

    lines.net.visible = hasDrawn;
    lines.netBehind.visible = hasDrawn;
    lines.cutDrawn.visible = hasDrawn && next.cut !== null;
    lines.cutFabric.material.color = hasDrawn ? colours.section : colours.fabric;
    uniforms.hasDrawn.value = hasDrawn;
    uniforms.isOld.value = next.isOld;
    const { firstParent, parents, count: all } = model.stitches;
    const mark = next.isOld ? null : chosen;
    uniforms.chosen.value = mark?.stitch ?? -1;
    const { parts, selection } = next;
    // A point is a row between two parts, and is shown as that alone.
    const part = selection?.kind === 'section' ? parts?.[selection.index] : undefined;
    const { first, count } = mark?.stretch ?? part ?? { first: -1, count: 0 };
    uniforms.stretch.value.set(first, first + count);
    if (parts !== before?.parts) lightUp(null);
    const below = mark === null ? -1 : firstParent[mark.stitch];
    uniforms.below.value.set(below, below < 0 || mark === null ? -1 : below + parents[mark.stitch]);
    const worked = next.isOld ? null : next.upTo;
    toCome.visible = worked !== null;
    uniforms.worked.value = worked ?? all;
    if (next.cut !== null) {
      lines.cutFabric.geometry.instanceCount = workedPairs(next.cut.edges, worked ?? all);
    }

    // Once a stitch is chosen the way up to it stands out.
    lines.worked.visible = next.hasSpiral && mark !== null && mark.stitch > 0;
    if (mark !== null) lines.worked.geometry.instanceCount = mark.stitch;
    lines.spiral.visible = next.hasSpiral && worked === null;
    // Every one has three corners.
    const every = arrowSpacing(model);
    const passed = worked === null ? Number.POSITIVE_INFINITY : Math.ceil((worked - 2) / every);
    arrows.geometry.setDrawRange(0, 3 * Math.max(0, passed));

    const { startsAt, isOld } = next;
    const isOther = before?.wanted !== next.wanted;
    if (isOther) wanted = next.wanted && ringsOf(next.wanted, startsAt);
    if (before?.proposal !== next.proposal) {
      proposal = next.proposal && ringsOf(next.proposal, startsAt);
    }
    // A shape that cannot be crocheted is in view as well, however much larger it is.
    if (isNew || before?.isOld !== isOld || (isOld && isOther)) {
      const extent = { ...model.bounds, places: model.drawn.positions };
      view.setExtent(isOld && wanted !== null ? boundsOfRings(wanted, extent) : extent);
    }
    if (before === null) view.showAll();
    render();
  };

  // Choosing a stitch
  const raycaster = new Raycaster();
  let pressed: { x: number; y: number; id: number } | null = null;
  const stitchAt = (event: MouseEvent): number | null => {
    if (sight === null) return null;
    const { left, top, width, height } = canvas.getBoundingClientRect();
    const at = new Vector2(
      ((event.clientX - left) / width) * 2 - 1,
      1 - ((event.clientY - top) / height) * 2,
    );
    raycaster.setFromCamera(at, view.camera);
    const { cut, model } = sight;
    const hit = raycaster
      .intersectObject(fabric)
      .find(({ point }) => cut === null || !isCutAway(cut.plane, point));
    if (hit?.faceIndex == null) return null;
    const tile = Math.floor((hit.faceIndex * 3) / TILE_TRIANGLES.length);
    const stitch = model.net.stitches[tile];
    // Where a closed end is drawn together there are only the stitches around it.
    return stitch < model.stitches.count ? stitch : model.net.corners[CORNERS * tile];
  };
  /** Lights up the part that a press at a stitch would choose. */
  const lightUp = (stitch: number | null) => {
    const part = stitch === null ? null : sight?.parts?.findLast(({ first }) => first <= stitch);
    canvas.style.cursor = part ? 'pointer' : '';
    const [first, end] = part ? [part.first, part.first + part.count] : [-1, -1];
    const { value } = uniforms.over;
    if (value.x === first && value.y === end) return;
    value.set(first, end);
    render();
  };
  const hover = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || sight === null || sight.parts === null) return;
    lightUp(event.buttons > 0 || sight.isOld ? null : stitchAt(event));
  };
  const press = (event: PointerEvent) => {
    view.stop();
    // A second finger zooms.
    pressed =
      pressed === null && event.button === 0
        ? { x: event.clientX, y: event.clientY, id: event.pointerId }
        : null;
  };
  const release = (event: PointerEvent) => {
    const start = pressed;
    pressed = null;
    if (start === null || start.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > SLACK) return;
    if (sight !== null && !sight.isOld) onChoose(stitchAt(event));
  };
  const forget = () => {
    pressed = null;
  };
  canvas.addEventListener('pointermove', hover);
  canvas.addEventListener('pointerleave', () => lightUp(null));
  canvas.addEventListener('pointerdown', press, { capture: true });
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', forget);
  canvas.addEventListener('dblclick', (event) => {
    const stitch = sight === null || sight.isOld ? null : stitchAt(event);
    if (stitch !== null) onOpen(stitch);
  });

  const resize = () => {
    const { clientWidth, clientHeight } = host;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.setSize(clientWidth, clientHeight);
    view.setSize(clientWidth, clientHeight);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  const theme = matchMedia('(prefers-color-scheme: dark)');
  const repaint = () => {
    readColours();
    render();
  };
  readColours();
  theme.addEventListener('change', repaint);
  canvas.addEventListener('webglcontextrestored', render);

  return {
    show,
    zoom: (factor) => {
      const chosen = sight === null || sight.isOld ? null : sight.chosen;
      view.zoom(factor, sight && chosen && markOf(sight.model, chosen.stitch).place);
    },
    turn: view.turn,
    move: view.move,
    showAll: view.showAll,
    faceCut: () => {
      if (sight?.cut != null) view.face(sight.cut.plane.normal);
    },
    reveal: (stitch) => {
      if (sight === null) return;
      const { place, outward } = markOf(sight.model, stitch);
      view.reveal(place, outward);
    },
    approach: (stitch, insists) => {
      if (sight === null) return;
      const { from, to } = sight.model.bounds;
      const { place, outward } = markOf(sight.model, stitch);
      const radius = Math.hypot(place.x - (from.x + to.x) / 2, place.z - (from.z + to.z) / 2);
      view.approach(place, outward, Math.max(NEAREST, 1.15 * radius), insists);
    },
    repaint,
    dispose: () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      theme.removeEventListener('change', repaint);
      view.dispose();
      for (const { geometry, material } of [fabric, toCome, arrows, ...Object.values(lines)]) {
        geometry.dispose();
        material.dispose();
      }
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** Where a stitch is marked. */
const markOf = (model: ObjectModel, stitch: number) => {
  const { x, y, z } = middleOf(model, stitch);
  return {
    place: new Vector3(x, y, z),
    outward: new Vector3().fromArray(model.outward, 3 * stitch),
  };
};

function trianglesFor(tiles: number): Uint32Array {
  // Some more than needed, so that growing a little does not take new ones.
  const triangles = new Uint32Array(Math.ceil(tiles * 1.3) * TILE_TRIANGLES.length);
  for (let i = 0; i < triangles.length; i++) {
    const tile = Math.floor(i / TILE_TRIANGLES.length);
    triangles[i] = tile * CORNERS + TILE_TRIANGLES[i % TILE_TRIANGLES.length];
  }
  return triangles;
}

/** A line of places as the pairs that its parts go between. */
function pairsOf(path: Float32Array): Float32Array {
  const parts = path.length / 3 - 1;
  const pairs = new Float32Array(6 * parts);
  for (let i = 0; i < parts; i++) pairs.set(path.subarray(3 * i, 3 * i + 6), 6 * i);
  return pairs;
}

/** From stitch to stitch, a little above the fabric. */
const spiralOver = ({ places, outward, stitches: { count }, stitchWidth }: ObjectModel) =>
  places.slice(0, 3 * count).map((value, i) => value + (stitchWidth / 16) * outward[i]);

/** How long the object is in the direction in which it is longest, in mm. */
const longestOf = ({ bounds: { from, to } }: ObjectModel) =>
  Math.max(to.x - from.x, to.y - from.y, to.z - from.z);

/** Length of the arrows with all of the object in view, in mm. */
const arrowSize = (model: ObjectModel) => Math.max(0.6 * model.stitchWidth, longestOf(model) / 60);
/** Stitches from one arrow to the next. */
const arrowSpacing = (model: ObjectModel) =>
  Math.max(9, Math.round((8 * arrowSize(model)) / model.stitchWidth));

/** Arrowheads along the spiral, as triangles that lie on the fabric. */
function arrowsAlong(path: Float32Array, model: ObjectModel) {
  const positions: number[] = [];
  const offsets: number[] = [];
  const [at, ahead, out, side] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let i = 3; i < path.length / 3 - 1; i += arrowSpacing(model)) {
    at.fromArray(path, 3 * i);
    ahead
      .fromArray(path, 3 * (i + 1))
      .sub(side.fromArray(path, 3 * (i - 1)))
      .normalize();
    out.fromArray(model.outward, 3 * i);
    side.crossVectors(ahead, out).normalize();
    for (const [along, across] of [
      [0.9, 0],
      [-0.4, 0.55],
      [-0.4, -0.55],
    ]) {
      positions.push(at.x, at.y, at.z);
      const offset = out.clone().divideScalar(12).addScaledVector(ahead, along);
      offsets.push(...offset.addScaledVector(side, across));
    }
  }
  return { positions: Float32Array.from(positions), offsets: Float32Array.from(offsets) };
}
