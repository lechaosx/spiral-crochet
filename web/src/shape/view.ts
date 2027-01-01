import {
  type MeridianPoint,
  type RowProfile,
  rowPoint,
  type Section,
  type SketchedSegment,
} from '@spiral-crochet/core';
import { UNITS, type Unit } from '../units.ts';
import { nodesOf, type Shape, sketchOf } from './nodes.ts';

/** Part of the drawing plane in view: what is at its centre, in mm, and how large a mm is shown. */
export interface View {
  readonly x: number;
  readonly z: number;
  /** Pixels per mm. */
  readonly scale: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Bounds {
  readonly left: number;
  readonly right: number;
  readonly from: number;
  readonly to: number;
}

/** Whether heights go up or down the screen from the start of the work. */
export type StartsAt = 'top' | 'bottom';
export type SeenFrom = 'front' | 'side';

const upward = (startsAt: StartsAt) => (startsAt === 'top' ? 1 : -1);

export const toScreen = (view: View, size: Size, startsAt: StartsAt, x: number, z: number) => ({
  x: size.width / 2 + (x - view.x) * view.scale,
  y: size.height / 2 + upward(startsAt) * (z - view.z) * view.scale,
});

export const fromScreen = (view: View, size: Size, startsAt: StartsAt, x: number, y: number) => ({
  x: view.x + (x - size.width / 2) / view.scale,
  z: view.z + (upward(startsAt) * (y - size.height / 2)) / view.scale,
});

const SCALES = { least: 0.02, most: 60 };

/** Zooms so that what is at a place on the screen stays there. */
export function zoomAt(
  view: View,
  size: Size,
  startsAt: StartsAt,
  at: { readonly x: number; readonly y: number },
  factor: number,
): View {
  const scale = Math.min(SCALES.most, Math.max(SCALES.least, view.scale * factor));
  const kept = fromScreen(view, size, startsAt, at.x, at.y);
  const moved = fromScreen({ ...view, scale }, size, startsAt, at.x, at.y);
  return { x: view.x + kept.x - moved.x, z: view.z + kept.z - moved.z, scale };
}

/** Shows all of the object. `margins` are the pixels to leave free around it. */
export function fitView(
  bounds: Bounds,
  size: Size,
  startsAt: StartsAt,
  margins: { readonly top: number; readonly bottom: number; readonly sides: number },
): View {
  const width = Math.max(1, bounds.right - bounds.left);
  const height = Math.max(1, bounds.to - bounds.from);
  const wanted = Math.min(
    Math.max(1, size.width - 2 * margins.sides) / width,
    Math.max(1, size.height - margins.top - margins.bottom) / height,
  );
  const scale = Math.min(SCALES.most, Math.max(SCALES.least, wanted));
  const lift = (margins.top - margins.bottom) / 2 / scale;
  return {
    x: (bounds.left + bounds.right) / 2,
    z: (bounds.from + bounds.to) / 2 - upward(startsAt) * lift,
    scale,
  };
}

export function isInView(bounds: Bounds, view: View, size: Size): boolean {
  const [halfWidth, halfHeight] = [size.width / 2 / view.scale, size.height / 2 / view.scale];
  return (
    bounds.left >= view.x - halfWidth &&
    bounds.right <= view.x + halfWidth &&
    bounds.from >= view.z - halfHeight &&
    bounds.to <= view.z + halfHeight
  );
}

/** Whether a view differs from one that shows everything by enough to want that back. */
export function isOffFit(view: View, fitted: View, size: Size, isByHand: boolean): boolean {
  const zoomed = Math.abs(Math.log(view.scale / fitted.scale));
  const moved = Math.hypot(view.x - fitted.x, view.z - fitted.z) * fitted.scale;
  // The object can have changed below it, which is no reason as long as it is well in view.
  const most = isByHand
    ? { zoomed: 0.01, moved: 2 }
    : { zoomed: Math.log(1.5), moved: 0.25 * Math.min(size.width, size.height) };
  return zoomed > most.zoomed || moved > most.moved;
}

/** Distance between the lines of a grid, from 1, 2 or 5 times a power of ten of the unit. */
export function gridStep(pixelsPerUnit: number, leastPixels: number): number {
  const least = leastPixels / pixelsPerUnit;
  const power = 10 ** Math.floor(Math.log10(least));
  return (
    [1, 2, 5, 10].map((factor) => factor * power).find((step) => step >= least * 0.999) ?? least
  );
}

/** The roundest step of a length, in mm, that still is about as fine as can be pointed at. */
export function roundStep(pixelsPerMm: number, unit: Unit): number {
  const { mm, digits } = UNITS[unit];
  return Math.max(10 ** -digits, gridStep(pixelsPerMm * mm, 3)) * mm;
}

export const centreOf = (row: Pick<RowProfile, 'x' | 'y'>, seenFrom: SeenFrom): number =>
  seenFrom === 'front' ? row.x : row.y;

export const isRoundOutline = ({ aspect, squareness }: Section): boolean =>
  aspect === 1 && squareness === 0;

/** Whether every row is a circle around the same centre, so that all views are alike. */
export const isTurned = (shape: Shape): boolean =>
  nodesOf(shape).every(
    ({ section, offset }) =>
      isRoundOutline(section) && offset.x === shape.tip.offset.x && offset.y === shape.tip.offset.y,
  );

/** Whether a mirror image of it is the same object, only turned. */
export function isMirrorSymmetric(shape: Shape): boolean {
  const nodes = nodesOf(shape);
  const { offset: first } = shape.tip;

  // The mirror has to stand along the shift, if there is one.
  const shifts = nodes.map(({ offset }) => ({ x: offset.x - first.x, y: offset.y - first.y }));
  const longest = shifts.reduce((a, b) => (Math.hypot(b.x, b.y) > Math.hypot(a.x, a.y) ? b : a));
  if (longest.x === 0 && longest.y === 0) return true;
  const angle = Math.atan2(longest.y, longest.x);
  const isStraight = shifts.every(
    ({ x, y }) => Math.abs(y * Math.cos(angle) - x * Math.sin(angle)) < 1e-6,
  );
  // An outline that repeats n times around has a mirror every half of a repeat.
  const isAlong = (repeats: number) => Math.abs(Math.sin(repeats * angle)) < 1e-6;
  return (
    isStraight &&
    nodes.every(
      ({ section: { aspect, squareness } }) =>
        (aspect === 1 || isAlong(2)) && (squareness === 0 || isAlong(4)),
    )
  );
}

/** What a row covers when the object is seen from one side. */
export function extentOf(
  row: RowProfile,
  shape: Shape,
  seenFrom: SeenFrom,
): { readonly left: number; readonly right: number } {
  const centre = centreOf(row, seenFrom);
  if (isTurned(shape)) return { left: centre - row.radius, right: centre + row.radius };
  let [left, right] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  const count = 48;
  for (let i = 0; i < count; i++) {
    const point = rowPoint(row, (2 * Math.PI * i) / count);
    const at = seenFrom === 'front' ? point.x : point.y;
    left = Math.min(left, at);
    right = Math.max(right, at);
  }
  return { left, right };
}

/** How high, wide and deep the object is. */
export function sizesOf(shape: Shape) {
  const rows = sketchOf(shape).flatMap(({ rows: own }) => own);
  const reach = (seenFrom: SeenFrom) => {
    const extents = rows.map((row) => extentOf(row, shape, seenFrom));
    return (
      Math.max(...extents.map(({ right }) => right)) - Math.min(...extents.map(({ left }) => left))
    );
  };
  const heights = rows.map(({ z }) => z);
  return {
    height: Math.max(...heights) - Math.min(...heights),
    width: reach('front'),
    depth: reach('side'),
  };
}

/** What the drawing covers: the object, and its side as if every row were a circle. */
export function boundsOf(
  shape: Shape,
  sketch: readonly SketchedSegment[],
  seenFrom: SeenFrom,
): Bounds {
  const bounds = { left: 0, right: 0, from: 0, to: 0 };
  for (const row of sketch.flatMap(({ rows }) => rows)) {
    const { left, right } = extentOf(row, shape, seenFrom);
    const side = centreOf(row, seenFrom) + row.radius;
    bounds.left = Math.min(bounds.left, left);
    bounds.right = Math.max(bounds.right, right, side);
    bounds.from = Math.min(bounds.from, row.z);
    bounds.to = Math.max(bounds.to, row.z);
  }
  return bounds;
}

export interface Snap {
  readonly at: MeridianPoint;
  /** Points whose size or height it took over; `axis` is the centre line. */
  readonly sizeOf: number | 'axis' | null;
  readonly heightOf: number | null;
}

/** Lines a dragged point up with others, the centre line or round numbers if it is close enough. */
export function snapPoint(
  wanted: MeridianPoint,
  others: readonly { readonly index: number; readonly at: MeridianPoint }[],
  reach: number,
  /** Between round values, for each of the two. */
  steps: MeridianPoint,
  /** Where it was dragged from, so that moving it one way leaves the other value as it is. */
  start?: MeridianPoint,
): Snap {
  const away = (value: number, key: 'r' | 'z') => Math.abs(value - wanted[key]);
  /** Whether what it had is nearer than another value. */
  const isKept = (value: number, key: 'r' | 'z') =>
    start !== undefined && away(start[key], key) < away(value, key);
  const isNear = (value: number, key: 'r' | 'z') =>
    away(value, key) <= reach && !isKept(value, key);
  const nearest = (key: 'r' | 'z') =>
    others
      .filter(({ at }) => isNear(at[key], key))
      .sort((a, b) => away(a.at[key], key) - away(b.at[key], key))[0];
  const round = (key: 'r' | 'z') => {
    const value = Math.round(wanted[key] / steps[key]) * steps[key];
    return start && isKept(value, key) ? start[key] : value;
  };

  const size = nearest('r');
  const isOnAxis = isNear(0, 'r');
  // Two points level with each other and of the same size would be one.
  const height = nearest('z');
  const isSamePlace = !isOnAxis && size !== undefined && size.index === height?.index;
  return {
    at: {
      r: isOnAxis ? 0 : (size?.at.r ?? round('r')),
      z: height !== undefined && !isSamePlace ? height.at.z : round('z'),
    },
    sizeOf: isOnAxis ? 'axis' : (size?.index ?? null),
    heightOf: isSamePlace ? null : (height?.index ?? null),
  };
}

/** Takes a length over from another one that is close enough, or else a round number. */
export function snapLength(wanted: number, others: readonly number[], reach: number, step: number) {
  const [nearest] = others
    .filter((other) => Math.abs(other - wanted) <= reach)
    .sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted));
  const isOther = nearest !== undefined;
  return { at: isOther ? nearest : Math.round(wanted / step) * step, isOther };
}
