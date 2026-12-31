import {
  BufferAttribute,
  BufferGeometry,
  Plane as ClippingPlane,
  Color,
  ColorManagement,
  DoubleSide,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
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
import { type Cut, type Plane, STITCH_TRIANGLES } from './cut.ts';
import { COLOURS, type Colours, drawnMaterial, fabricMaterial } from './materials.ts';
import { CORNERS, LOOKS, type ObjectModel } from './model.ts';
import { createViewpoint } from './viewpoint.ts';

export type Picture = 'stitches' | 'drawn' | 'both' | 'difference';

/** Everything that decides what is seen, apart from where it is seen from. */
export interface Sight {
  readonly model: ObjectModel;
  readonly picture: Picture;
  readonly hasSpiral: boolean;
  /** Takes away the side that its direction points to. */
  readonly cut: { readonly plane: Plane; readonly edges: Cut } | null;
  readonly chosen: { readonly stitch: number; readonly stretch: Stretch } | null;
  readonly selection: Selection | null;
  /** The stitches of the part that is edited. */
  readonly part: Stretch | null;
  /** It is that of an earlier shape. */
  readonly isOld: boolean;
}

/** Elements that are kept over a place of the object. */
export interface Tags {
  readonly start: HTMLElement;
  readonly chosen: HTMLElement;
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
  /** Takes the colours of the style sheet again. */
  repaint(): void;
  dispose(): void;
}

/** Pixels that a pointer may wander while it chooses a stitch. */
const SLACK = 5;

/** Draws the object into an element. Throws where the browser cannot draw in 3D. */
export function createScene(
  host: HTMLElement,
  tags: Tags,
  onChoose: (stitch: number | null) => void,
  onOpen: (stitch: number) => void,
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
  const fabric = new Mesh(new BufferGeometry(), fabricMaterial(colours));
  const drawn = new Mesh(new BufferGeometry(), drawnMaterial(colours));
  const arrows = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ side: DoubleSide }));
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
  scene.add(fabric, drawn, arrows, ...Object.values(lines));
  // It is nearly always in view, and finding out takes longer than drawing it.
  for (const part of [fabric, drawn, arrows]) part.frustumCulled = false;

  let sight: Sight | null = null;
  let frame = 0;

  const readColours = () => {
    const probe = document.createElement('span');
    host.append(probe);
    for (const [name, token] of Object.entries(COLOURS)) {
      probe.style.color = `var(${token})`;
      colours[name as keyof Colours].setStyle(getComputedStyle(probe).color);
    }
    probe.remove();
    arrows.material.color = colours.spiral;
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
    renderer.render(scene, view.camera);
    const { model, chosen } = sight;
    const start = sight.hasSpiral ? new Vector3().fromArray(model.spiral) : null;
    tag(tags.start, start, new Vector3().fromArray(model.outward));
    const index = chosen?.stitch ?? 0;
    const isMarked = chosen !== null && !sight.isOld;
    const out = new Vector3().fromArray(model.outward, 3 * (2 * index + 1));
    tag(tags.chosen, isMarked ? middleOf(model, index) : null, out);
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
    const cells = model.fabric.looks.length / LOOKS / CORNERS;
    const needed = cells * STITCH_TRIANGLES.length;
    const isEnough = index !== null && index.count >= needed;
    // The triangles are the same for every pattern, so they stay where they are.
    if (isEnough) fabric.geometry.setIndex(null);
    fabric.geometry.dispose();
    fabric.geometry = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(model.fabric.positions, 3))
      .setAttribute('normal', new BufferAttribute(model.fabric.normals, 4, true))
      .setAttribute('looks', new BufferAttribute(model.fabric.looks, LOOKS))
      .setIndex(isEnough ? index : new BufferAttribute(trianglesFor(cells), 1));
    fabric.geometry.setDrawRange(0, needed);
    drawn.geometry.dispose();
    drawn.geometry = new BufferGeometry()
      .setAttribute('position', new BufferAttribute(model.drawn.positions, 3))
      .setAttribute('normal', new BufferAttribute(model.drawn.normals, 4, true))
      .setIndex(new BufferAttribute(model.drawn.triangles, 1));
  };

  const layCut = ({ model, cut, picture }: Sight) => {
    const plane = cut?.plane ?? { normal: { x: 0, y: 0, z: 0 }, at: 1 };
    const { x, y, z } = plane.normal;
    for (const { material } of [fabric, drawn]) material.uniforms.cut.value.set(x, y, z, plane.at);
    clipping.normal.set(-x, -y, -z);
    clipping.constant = plane.at;
    const planes = cut === null ? [] : [clipping];
    for (const { material } of [lines.net, lines.netBehind, lines.spiral, lines.worked, arrows]) {
      material.clippingPlanes = planes;
    }
    setLine(lines.cutFabric, cut && picture !== 'drawn' ? cut.edges.fabric : null);
    setLine(lines.cutDrawn, cut && picture !== 'stitches' ? cut.edges.drawn : null);
    lines.cutFabric.material.linewidth = model.thickness;
    // In front of the fabric, which is as thick as it is.
    lines.cutDrawn.position.set(x, y, z).multiplyScalar(model.thickness / 2 + 0.5);
  };

  const laySpiral = ({ model, hasSpiral }: Sight) => {
    arrows.visible = hasSpiral;
    const path = hasSpiral ? lifted(model.spiral, model.outward, model.stitchWidth / 16) : null;
    setLine(lines.spiral, path && pairsOf(path));
    if (path === null) return;
    // The way up to the chosen stitch is a part of the same line.
    const { attributes } = lines.spiral.geometry;
    lines.worked.geometry.dispose();
    lines.worked.geometry = new LineSegmentsGeometry();
    lines.worked.geometry.setAttribute('instanceStart', attributes.instanceStart);
    lines.worked.geometry.setAttribute('instanceEnd', attributes.instanceEnd);
    arrows.geometry.dispose();
    arrows.geometry = new BufferGeometry().setAttribute(
      'position',
      new BufferAttribute(arrowsAlong(path, model), 3),
    );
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
    const { model, picture, chosen } = next;
    if (isNew) {
      layModel(model);
      setLine(lines.net, model.drawn.net);
      setLine(lines.netBehind, model.drawn.net);
    }
    if (isNew || before?.cut !== next.cut || before.picture !== picture) layCut(next);
    if (isNew || before?.hasSpiral !== next.hasSpiral) laySpiral(next);
    if (isNew || before?.selection !== next.selection) layPoint(next);

    const hasFabric = picture !== 'drawn';
    fabric.visible = hasFabric;
    drawn.visible = !hasFabric;
    lines.net.visible = picture === 'both' || picture === 'drawn';
    lines.netBehind.visible = picture === 'both';
    lines.cutFabric.material.color = picture === 'difference' ? colours.asDrawn : colours.fabric;
    const { uniforms } = fabric.material;
    uniforms.isDifference.value = picture === 'difference';
    uniforms.isOld.value = next.isOld;
    drawn.material.uniforms.isOld.value = next.isOld;
    const { firstParent, parents } = model.stitches;
    const mark = next.isOld ? null : chosen;
    uniforms.chosen.value = mark?.stitch ?? -1;
    const { first, count } = mark?.stretch ?? next.part ?? { first: -1, count: 0 };
    uniforms.stretch.value.set(first, first + count);
    const below = mark === null ? -1 : firstParent[mark.stitch];
    uniforms.below.value.set(below, below < 0 || mark === null ? -1 : below + parents[mark.stitch]);

    // Once a stitch is chosen the way up to it stands out.
    lines.worked.visible = next.hasSpiral && mark !== null;
    if (mark !== null) lines.worked.geometry.instanceCount = 2 * mark.stitch + 1;

    if (isNew) view.setExtent(model.bounds);
    if (before === null) view.showAll();
    render();
  };

  // Choosing a stitch
  const raycaster = new Raycaster();
  let pressed: { x: number; y: number; id: number } | null = null;
  const stitchAt = (event: MouseEvent): number | null => {
    if (sight === null || !fabric.visible) return null;
    const { left, top, width, height } = canvas.getBoundingClientRect();
    const at = new Vector2(
      ((event.clientX - left) / width) * 2 - 1,
      1 - ((event.clientY - top) / height) * 2,
    );
    raycaster.setFromCamera(at, view.camera);
    const { cut, model } = sight;
    const hit = raycaster.intersectObject(fabric).find(({ point: { x, y, z } }) => {
      if (cut === null) return true;
      const { normal, at: limit } = cut.plane;
      return x * normal.x + y * normal.y + z * normal.z <= limit;
    });
    if (hit?.faceIndex == null) return null;
    const stitch = Math.floor((hit.faceIndex * 3) / STITCH_TRIANGLES.length);
    return stitch < model.stitches.count ? stitch : null;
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
      view.zoom(factor, sight && chosen && middleOf(sight.model, chosen.stitch));
    },
    turn: view.turn,
    move: view.move,
    showAll: view.showAll,
    faceCut: () => {
      if (sight?.cut != null) view.face(sight.cut.plane.normal);
    },
    reveal: (stitch) => {
      if (sight === null) return;
      const { spiral, outward } = sight.model;
      const middle = 3 * (2 * stitch + 1);
      view.reveal(
        new Vector3().fromArray(spiral, middle),
        new Vector3().fromArray(outward, middle),
      );
    },
    repaint,
    dispose: () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      theme.removeEventListener('change', repaint);
      view.dispose();
      for (const { geometry, material } of [fabric, drawn, arrows, ...Object.values(lines)]) {
        geometry.dispose();
        material.dispose();
      }
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** Between the lower and the upper edge of a stitch. */
function middleOf({ fabric: { positions } }: ObjectModel, stitch: number): Vector3 {
  const [lower, upper] = [1, 4].map((corner) =>
    new Vector3().fromArray(positions, 3 * (CORNERS * stitch + corner)),
  );
  return lower.lerp(upper, 0.5);
}

function trianglesFor(cells: number): Uint32Array {
  // Some more than needed, so that growing a little does not take new ones.
  const triangles = new Uint32Array(Math.ceil(cells * 1.3) * STITCH_TRIANGLES.length);
  for (let i = 0; i < triangles.length; i++) {
    const cell = Math.floor(i / STITCH_TRIANGLES.length);
    triangles[i] = cell * CORNERS + STITCH_TRIANGLES[i % STITCH_TRIANGLES.length];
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

function lifted(path: Float32Array, outward: Float32Array, by: number): Float32Array {
  return path.map((value, i) => value + by * outward[i]);
}

/** Arrowheads along the spiral, as triangles that lie on the fabric. */
function arrowsAlong(
  path: Float32Array,
  { outward, stitchWidth, bounds: { from, to } }: ObjectModel,
): Float32Array {
  const longest = Math.max(to.x - from.x, to.y - from.y, to.z - from.z);
  const size = Math.max(0.6 * stitchWidth, longest / 60);
  const every = 2 * Math.max(9, Math.round((8 * size) / stitchWidth));
  const corners: number[] = [];
  const [at, ahead, out, side] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let i = 3; i < path.length / 3 - 2; i += every) {
    at.fromArray(path, 3 * i);
    ahead
      .fromArray(path, 3 * (i + 1))
      .sub(side.fromArray(path, 3 * (i - 1)))
      .normalize();
    out.fromArray(outward, 3 * i);
    side.crossVectors(ahead, out).normalize();
    at.addScaledVector(out, size / 12);
    for (const [along, across] of [
      [0.9, 0],
      [-0.4, 0.55],
      [-0.4, -0.55],
    ]) {
      const corner = at.clone().addScaledVector(ahead, along * size);
      corners.push(...corner.addScaledVector(side, across * size));
    }
  }
  return Float32Array.from(corners);
}
