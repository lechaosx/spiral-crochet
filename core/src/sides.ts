import { LARGEST_BEND, type SideCurve } from './design.ts';

/** A point of the meridian: `r` is the row's circumference over 2 pi, `z` its height on the axis. */
export interface MeridianPoint {
  readonly r: number;
  readonly z: number;
}

/** Control points of a Bezier curve: four, or six where a curvature is asked for at an end. */
export type Curve = readonly MeridianPoint[];

export interface CurveSample extends MeridianPoint {
  readonly dr: number;
  readonly dz: number;
}

/** De Casteljau's construction, for any number of control points. */
function sampleAny(curve: Curve, u: number): CurveSample {
  let points = curve;
  while (points.length > 2) {
    points = points.slice(1).map(({ r, z }, i) => ({
      r: points[i].r + u * (r - points[i].r),
      z: points[i].z + u * (z - points[i].z),
    }));
  }
  const [a, b] = points;
  const degree = curve.length - 1;
  return {
    r: a.r + u * (b.r - a.r),
    z: a.z + u * (b.z - a.z),
    dr: degree * (b.r - a.r),
    dz: degree * (b.z - a.z),
  };
}

export function sampleCurve(curve: Curve, u: number): CurveSample {
  if (curve.length !== 4) return sampleAny(curve, u);
  const [a, b, c, d] = curve;
  const v = 1 - u;
  const wa = v * v * v;
  const wb = 3 * v * v * u;
  const wc = 3 * v * u * u;
  const wd = u * u * u;
  return {
    r: wa * a.r + wb * b.r + wc * c.r + wd * d.r,
    z: wa * a.z + wb * b.z + wc * c.z + wd * d.z,
    dr: 3 * (v * v * (b.r - a.r) + 2 * v * u * (c.r - b.r) + u * u * (d.r - c.r)),
    dz: 3 * (v * v * (b.z - a.z) + 2 * v * u * (c.z - b.z) + u * u * (d.z - c.z)),
  };
}

/** Length of the curve's derivative by its parameter. */
export function curveSpeed(curve: Curve, u: number): number {
  if (curve.length !== 4) {
    const { dr, dz } = sampleAny(curve, u);
    return Math.hypot(dr, dz);
  }
  const [a, b, c, d] = curve;
  const v = 1 - u;
  const wa = 3 * v * v;
  const wb = 6 * v * u;
  const wc = 3 * u * u;
  const dr = wa * (b.r - a.r) + wb * (c.r - b.r) + wc * (d.r - c.r);
  const dz = wa * (b.z - a.z) + wb * (c.z - b.z) + wc * (d.z - c.z);
  return Math.sqrt(dr * dr + dz * dz);
}

const RADIAN = 180 / Math.PI;

/** The angle in degrees that turns one direction into another, from -180 to 180. */
export function turn(from: number, to: number): number {
  const by = (to - from) % 360;
  return by > 180 ? by - 360 : by < -180 ? by + 360 : by;
}

const directionOf = (from: MeridianPoint, to: MeridianPoint): number =>
  Math.atan2(to.r - from.r, to.z - from.z) * RADIAN;

/** Directions of travel at both ends of a curve, in degrees the way handles have them. */
export const directionsOf = (curve: Curve): { readonly out: number; readonly in: number } => ({
  out: directionOf(curve[0], curve[1]),
  in: directionOf(curve[curve.length - 2], curve[curve.length - 1]),
});

const cross = (a: MeridianPoint, b: MeridianPoint) => a.r * b.z - a.z * b.r;
const minus = (a: MeridianPoint, b: MeridianPoint) => ({ r: a.r - b.r, z: a.z - b.z });

/** Curvature at an end of a curve, per mm and signed by the side that it bends to. */
export function curvatureAt(curve: Curve, end: 'out' | 'in'): number {
  const [at, control, next] = end === 'out' ? curve : curve.toReversed();
  const [handle, beyond] = [minus(control, at), minus(next, at)];
  const length = Math.hypot(handle.r, handle.z);
  if (length === 0) return 0;
  const degree = curve.length - 1;
  const bend = ((degree - 1) / degree) * (cross(handle, beyond) / length ** 3);
  return end === 'out' ? bend : -bend;
}

/** What the neighbours of a side ask of its ends: directions in degrees, and curvatures. */
export interface Ends {
  readonly out?: number;
  readonly in?: number;
  readonly outCurvature?: number;
  readonly inCurvature?: number;
}

/** Length of the handles, over the distance of the nodes, that make a curve an arc of a circle. */
const arcReach = (bend: number) => 1 / (3 * Math.cos(bend / 2 / RADIAN) ** 2);

/** The same for a quarter of an ellipse, over the way to where the directions of its ends cross. */
const OVAL_REACH = (4 / 3) * Math.tan(Math.PI / 8);

/** The largest sum of the angles between an oval's ends and the line between its nodes, in degrees. */
const LARGEST_TURN = 120;

/**
 * An oval whose nodes lie within this many degrees of one level, or of one size, is too flat to turn
 * its ends fully. It gradually becomes the straight line that it is without any height or width.
 */
const FLAT = 3;

type Handle = { readonly angle: number; readonly reach: number } | null;

/** The curve from `a` to `d` that leaves and arrives along handles. */
function withHandles(a: MeridianPoint, d: MeridianPoint, out: Handle, arriving: Handle): Curve {
  const chord = Math.hypot(d.r - a.r, d.z - a.z);
  const control = (origin: MeridianPoint, handle: Handle, sign: 1 | -1): MeridianPoint => {
    if (handle === null) {
      return { r: origin.r + (sign * (d.r - a.r)) / 3, z: origin.z + (sign * (d.z - a.z)) / 3 };
    }
    const angle = (handle.angle * Math.PI) / 180;
    const extent = sign * handle.reach * chord;
    return { r: origin.r + extent * Math.sin(angle), z: origin.z + extent * Math.cos(angle) };
  };
  return [a, control(a, out, 1), control(d, arriving, -1), d];
}

/**
 * Brings an angle within `reach` of 0, at most 90 degrees. Beyond that it stays at the limit, and goes
 * back through 0 on the way around to the other limit, so that it never jumps.
 */
function limited(angle: number, reach: number): number {
  const size = Math.abs(turn(0, angle));
  return Math.sign(turn(0, angle)) * Math.min(size, reach, 180 - size);
}

function drawArc(a: MeridianPoint, d: MeridianPoint, ownBend: number, ends: Ends): Curve {
  const chord = directionOf(a, d);
  const wanted =
    ends.out !== undefined
      ? turn(chord, ends.out)
      : ends.in !== undefined
        ? turn(ends.in, chord)
        : ownBend;
  const bend = limited(wanted, LARGEST_BEND);
  const reach = arcReach(bend);
  return withHandles(a, d, { angle: chord + bend, reach }, { angle: chord - bend, reach });
}

/**
 * Any two directions that cross beside the line between the nodes give a quarter of an ellipse, seen
 * askew. Along the axis and square to it, that is an upright one.
 */
function drawOval(
  a: MeridianPoint,
  d: MeridianPoint,
  bulges: 'outward' | 'inward',
  ends: Ends,
): Curve {
  const { r, z } = minus(d, a);
  const chord = directionOf(a, d);
  const side = z > 0 === (bulges === 'outward') ? 1 : -1;
  // Angles between the line from node to node and the ends, towards the side of the bulge.
  const sideways = Math.atan2(Math.abs(z), Math.abs(r)) * RADIAN;
  const along = 90 - sideways;
  const roundness = Math.min(1, sideways / FLAT, along / FLAT);
  // Bulging outward, a widening curve goes sideways first and a narrowing one last.
  const upright = r > 0 === (bulges === 'outward') ? [sideways, along] : [along, sideways];
  const own = upright.map((angle) => roundness * Math.max(FLAT, angle));
  /** An angle as asked, as far as the one at the other end leaves room for it. */
  const towards = (angle: number, other: number) => {
    const [low, high] = [roundness * FLAT, roundness * LARGEST_TURN - other];
    const middle = (low + high) / 2;
    return middle + limited(side * angle - middle, (high - low) / 2);
  };

  const out = ends.out === undefined ? own[0] : towards(turn(chord, ends.out), own[1]);
  const arriving = ends.in === undefined ? own[1] : towards(turn(ends.in, chord), out);
  // How far from each node the directions of the ends cross, over the distance of the nodes.
  const crossing = (opposite: number) => {
    if (roundness === 0) return 0.5;
    const share = Math.sin(opposite / RADIAN) / Math.sin((out + arriving) / RADIAN);
    return 0.5 + roundness * (share - 0.5);
  };
  return withHandles(
    a,
    d,
    { angle: chord + side * out, reach: OVAL_REACH * crossing(arriving) },
    { angle: chord - side * arriving, reach: OVAL_REACH * crossing(out) },
  );
}

/** The same curve with one more control point. */
const elevated = (curve: Curve): Curve => {
  const count = curve.length;
  return Array.from({ length: count + 1 }, (_, i) => {
    const [before, after] = [curve[Math.max(0, i - 1)], curve[Math.min(i, count - 1)]];
    const part = i / count;
    return {
      r: part * before.r + (1 - part) * after.r,
      z: part * before.z + (1 - part) * after.z,
    };
  });
};

/** Gives the start of a curve with six control points a curvature, and leaves its direction. */
function curved(curve: Curve, curvature: number): Curve {
  const [at, control, next, ...rest] = curve;
  const [handle, beyond] = [minus(control, at), minus(next, at)];
  const reach = Math.hypot(handle.r, handle.z);
  if (reach === 0) return curve;
  const [er, ez] = [handle.r / reach, handle.z / reach];
  // Handles longer than the radius of the bend would swing the curve far out.
  const shorter = Math.min(reach, 0.8 / Math.abs(curvature));
  const along = (er * beyond.r + ez * beyond.z) * (shorter / reach);
  const aside = 1.25 * curvature * shorter ** 2;
  return [
    at,
    { r: at.r + shorter * er, z: at.z + shorter * ez },
    { r: at.r + along * er - aside * ez, z: at.z + along * ez + aside * er },
    ...rest,
  ];
}

function drawFree(
  a: MeridianPoint,
  d: MeridianPoint,
  handles: { readonly out: Handle; readonly in: Handle },
  ends: Ends,
): Curve {
  const turned = (handle: Handle, angle: number | undefined): Handle =>
    angle === undefined ? handle : { angle, reach: handle?.reach ?? 1 / 3 };
  let curve = withHandles(a, d, turned(handles.out, ends.out), turned(handles.in, ends.in));
  const { outCurvature, inCurvature } = ends;
  if (outCurvature !== undefined || inCurvature !== undefined) {
    curve = elevated(elevated(curve));
    if (outCurvature !== undefined) curve = curved(curve, outCurvature);
    if (inCurvature !== undefined) curve = curved(curve.toReversed(), -inCurvature).toReversed();
  }
  return curve;
}

/** Draws a side from `a` to `d` with its ends as asked, or as near to that as its kind allows. */
export function drawSide(
  side: SideCurve,
  a: MeridianPoint,
  d: MeridianPoint,
  ends: Ends = {},
): Curve {
  if (side.kind === 'straight') return withHandles(a, d, null, null);
  if (side.kind === 'round') return drawArc(a, d, side.bend, ends);
  if (side.kind === 'oval') return drawOval(a, d, side.bulges, ends);
  return drawFree(a, d, side, ends);
}

/** The direction halfway between two. Of opposite ones it is the first, and it never jumps. */
export function halfway(first: number, second: number): number {
  const by = turn(first, second);
  return first + Math.sign(by) * Math.min(Math.abs(by) / 2, 180 - Math.abs(by));
}
