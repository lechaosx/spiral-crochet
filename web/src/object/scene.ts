import type { RefObject } from 'react';
import {
  BufferAttribute,
  BufferGeometry,
  type Camera,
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
import { COLOURS, type Colours, tileMaterial, tileUniforms } from './materials.ts';
import { CORNERS, LOOKS, middleOf, type ObjectModel, TILE_TRIANGLES } from './model.ts';
import { boundsOfRings, lineBeside, outlineOf, type Rings, ringsOf, sideOf } from './outline.ts';
import { createViewpoint, type Seen, type Viewpoint } from './viewpoint.ts';

/** Everything that decides what is seen, apart from where it is seen from. */
export interface Sight {
  readonly model: ObjectModel;
  /** The step that is to do, or looked at. */
  readonly step: Stretch | null;
  /** Stitches that are made, if the others are shown only faintly. Null if all are shown alike. */
  readonly made: number | null;
  /** Stitches that are set off, because no change of the object reaches them. */
  readonly kept: number;
  readonly selection: Selection | null;
  /** The stitches of each part, if a press chooses one of those and not a stitch. */
  readonly parts: readonly Stretch[] | null;
  /** It is that of an earlier shape. */
  readonly isOld: boolean;
  /** The shape that was asked for, where the stitches do not come out like it. */
  readonly wanted: Shape | null;
  /** What the shape would be with a problem solved. */
  readonly startsAt: StartsAt;
}

/** Elements that are kept beside the object, or around a shape. */
export interface Tags {
  readonly wanted: SVGPathElement;
  /** Sizes, which are told where the object is, and the end of the part that is chosen. */
  readonly sizes: RefObject<HTMLElement | null>;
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
  /** Turns a stitch to the front if it is at the back. */
  reveal(stitch: number): void;
  /** Goes close to a stitch, unless the user has chosen what is in view and it does not insist. */
  approach(stitch: number, insists: boolean): void;
  /** Turns the object into how a flat sheet shows it, or back, as the viewpoint does. */
  glide: Viewpoint['glide'];
  land(): void;
  /** Takes the colours of the style sheet again. */
  repaint(): void;
  dispose(): void;
}

/** Least that is seen above and below the stitch that is approached, in mm. */
const NEAREST = 30;
/** Pixels that a pointer may wander while it chooses a stitch. */
const SLACK = 5;

/**
 * Draws the object into an element, whose padding stays free. Throws where the browser cannot draw in
 * 3D.
 */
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
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);

  const colours = Object.fromEntries(
    Object.keys(COLOURS).map((name) => [name, new Color()]),
  ) as unknown as Colours;
  const uniforms = tileUniforms(colours);
  uniforms.pixelRatio.value = renderer.getPixelRatio();
  const fabric = new Mesh(new BufferGeometry(), tileMaterial(uniforms, false));
  const toCome = new Mesh(fabric.geometry, tileMaterial(uniforms, true));
  const markerLine = ({ isBehind }: { isBehind: boolean }) => {
    const material = new LineMaterial({ linewidth: 3.5 });
    material.color = colours.marker;
    if (isBehind) {
      Object.assign(material, { transparent: true, opacity: 0.28, depthTest: false });
    }
    const lines = new LineSegments2(new LineSegmentsGeometry(), material);
    lines.frustumCulled = false;
    return lines;
  };
  const pointLines = [markerLine({ isBehind: false }), markerLine({ isBehind: true })];
  const scene = new Scene();
  scene.add(fabric, toCome, ...pointLines);
  // It is nearly always in view, and finding out takes longer than drawing it.
  for (const part of [fabric, toCome]) part.frustumCulled = false;

  let sight: Sight | null = null;
  let wanted: Rings | null = null;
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

  const draw = () => {
    frame = 0;
    if (sight === null || canvas.clientWidth === 0) return;
    renderer.render(scene, view.camera());
    onSeen(view.seen());
    placeSizes();
    const { clientWidth: width, clientHeight: height } = canvas;
    const line = wanted === null ? '' : outlineOf(wanted, view.camera(), width, height);
    tags.wanted.setAttribute('d', line);
  };
  /** Tells the sizes where the object is, and the part that they are of. */
  const placeSizes = () => {
    const element = tags.sizes.current;
    if (element === null || sight === null) return;
    const { clientWidth: width, clientHeight: height } = canvas;
    const { left, right, top, bottom, isUpright } = view.box();
    const { selection, model } = sight;
    const end = selection && selection.index + (selection.kind === 'section' ? 1 : 0);
    // An older object can have fewer points.
    const row = end === null ? undefined : model.drawn.points[end];
    const to = row && leftmostOf(row, view.camera());
    const [across, down] = [
      { left, right, 'end-x': to?.x },
      { top, bottom, 'end-y': to?.y },
    ];
    for (const [name, at = 0] of Object.entries(across)) {
      element.style.setProperty(`--${name}`, `${(((at + 1) / 2) * width).toFixed(1)}px`);
    }
    for (const [name, at = 0] of Object.entries(down)) {
      element.style.setProperty(`--${name}`, `${(((1 - at) / 2) * height).toFixed(1)}px`);
    }
    element.classList.toggle('is-tilted', !isUpright);
    const part = selection?.kind === 'section' ? model.drawn.parts[selection.index] : undefined;
    if (part !== undefined) {
      const side = sideOf(model.drawn, part, view.camera(), { width, height });
      const isDownward = sight.startsAt === 'top';
      const { path, label, away } = lineBeside(side, isDownward);
      element.querySelector('path')?.setAttribute('d', path);
      element.style.setProperty('--along-x', `${label.x.toFixed(1)}px`);
      element.style.setProperty('--along-y', `${label.y.toFixed(1)}px`);
      element.style.setProperty('--away-x', `${away.x}`);
      element.style.setProperty('--away-y', `${away.y}`);
    }
    element.hidden = false;
  };
  const render = () => {
    if (frame === 0) frame = requestAnimationFrame(draw);
  };
  const view = createViewpoint(canvas, render);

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
    const pairs = Float32Array.from(there.flatMap((path) => [...path]));
    for (const line of pointLines) {
      line.visible = pairs.length > 0;
      if (!line.visible) continue;
      line.geometry.dispose();
      line.geometry = new LineSegmentsGeometry().setPositions(pairs);
    }
  };

  const show = (next: Sight) => {
    const before = sight;
    sight = next;
    const isNew = before?.model !== next.model;
    const { model, isOld, made } = next;
    if (isNew) layModel(model);
    if (isNew || before?.selection !== next.selection) layPoint(next);

    uniforms.isOld.value = isOld;
    const step = isOld ? null : next.step;
    const { parts, selection } = next;
    // A point is a row between two parts, and is shown as that alone.
    const part = selection?.kind === 'section' ? parts?.[selection.index] : undefined;
    const { first, count } = step ?? part ?? { first: -1, count: 0 };
    uniforms.stretch.value.set(first, first + count);
    uniforms.isStep.value = step !== null;
    uniforms.kept.value = next.kept;
    if (parts !== before?.parts) lightUp(null);
    const { count: all } = model.stitches;
    const isPartly = made !== null && made < all && !isOld;
    toCome.visible = isPartly;
    // The fabric that closes an end is of no stitch, and comes after the last one.
    uniforms.made.value = isPartly ? made : all + 1;

    const { startsAt } = next;
    const isOther = before?.wanted !== next.wanted;
    if (isOther) wanted = next.wanted && ringsOf(next.wanted, startsAt);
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
    raycaster.setFromCamera(at, view.camera());
    const { model } = sight;
    const [hit] = raycaster.intersectObject(fabric);
    if (hit?.faceIndex == null) return null;
    const tile = Math.floor((hit.faceIndex * 3) / TILE_TRIANGLES.length);
    const stitch = model.net.stitches[tile];
    // The fabric that closes an end up to its point is of no stitch, and the ones around it are there.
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
    const style = getComputedStyle(host);
    view.setSize(clientWidth, clientHeight, {
      left: Number.parseFloat(style.paddingLeft),
      right: Number.parseFloat(style.paddingRight),
      top: Number.parseFloat(style.paddingTop),
      bottom: Number.parseFloat(style.paddingBottom),
    });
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
      const step = sight === null || sight.isOld ? null : sight.step;
      view.zoom(factor, sight && step && markOf(sight.model, step.first).place);
    },
    turn: view.turn,
    move: view.move,
    showAll: view.showAll,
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
    glide: (...way) => {
      // It was out of the page until now.
      resize();
      view.glide(...way);
      // Until the next picture the one from before would stand there.
      cancelAnimationFrame(frame);
      draw();
    },
    land: view.land,
    repaint,
    dispose: () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      theme.removeEventListener('change', repaint);
      view.dispose();
      for (const { geometry, material } of [fabric, toCome, ...pointLines]) {
        geometry.dispose();
        material.dispose();
      }
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** Where a row, given by coordinates one after the other, is seen furthest to the left. */
function leftmostOf(row: Float32Array, camera: Camera): Vector3 {
  const places = Array.from({ length: row.length / 3 }, (_, i) =>
    new Vector3().fromArray(row, 3 * i).project(camera),
  );
  return places.reduce((a, b) => (b.x < a.x ? b : a));
}

/** Where a stitch is, and which way it faces. */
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
