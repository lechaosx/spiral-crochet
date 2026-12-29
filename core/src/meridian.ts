import type { Design, DesignNode } from './design.ts';
import { integratePanel } from './numerics.ts';
import { MINIMUM_LIVE } from './pattern.ts';

/** A point of the meridian: `r` is the row's circumference over 2 pi, `z` its height on the axis. */
export interface MeridianPoint {
  readonly r: number;
  readonly z: number;
}

/** Control points of a cubic Bezier segment. */
export type Curve = readonly [MeridianPoint, MeridianPoint, MeridianPoint, MeridianPoint];

export interface CurveSample extends MeridianPoint {
  readonly dr: number;
  readonly dz: number;
}

export function sampleCurve([a, b, c, d]: Curve, u: number): CurveSample {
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
export function curveSpeed([a, b, c, d]: Curve, u: number): number {
  const v = 1 - u;
  const wa = 3 * v * v;
  const wb = 6 * v * u;
  const wc = 3 * u * u;
  const dr = wa * (b.r - a.r) + wb * (c.r - b.r) + wc * (d.r - c.r);
  const dz = wa * (b.z - a.z) + wb * (c.z - b.z) + wc * (d.z - c.z);
  return Math.sqrt(dr * dr + dz * dz);
}

export const nodeRadius = ({ size }: DesignNode): number =>
  size.kind === 'radius' ? size.mm : size.mm / (2 * Math.PI);

/** Direction of the curve as it leaves (`out`) or reaches (`in`) a node; null where it is straight. */
function handleOf({ tangent }: DesignNode, side: 'in' | 'out') {
  if (tangent.kind === 'corner') return tangent[side];
  return { angle: tangent.angle, reach: side === 'in' ? tangent.inReach : tangent.outReach };
}

function connect(from: DesignNode, to: DesignNode, a: MeridianPoint, d: MeridianPoint): Curve {
  const chord = Math.hypot(d.r - a.r, d.z - a.z);
  const control = (
    origin: MeridianPoint,
    handle: { angle: number; reach: number } | null,
    sign: 1 | -1,
  ): MeridianPoint => {
    if (handle === null) {
      return { r: origin.r + (sign * (d.r - a.r)) / 3, z: origin.z + (sign * (d.z - a.z)) / 3 };
    }
    const angle = (handle.angle * Math.PI) / 180;
    const extent = sign * handle.reach * chord;
    return { r: origin.r + extent * Math.sin(angle), z: origin.z + extent * Math.cos(angle) };
  };
  return [a, control(a, handleOf(from, 'out'), 1), control(d, handleOf(to, 'in'), -1), d];
}

/** Integral of a density, by the curve's parameter, over its length. */
function integrateCurve(curve: Curve, density: (u: number) => number): number {
  const panels = 48;
  const value = (u: number) => density(u) * curveSpeed(curve, u);
  let total = 0;
  for (let i = 0; i < panels; i++) total += integratePanel(value, i / panels, (i + 1) / panels);
  return total;
}

const curveLength = (curve: Curve): number => integrateCurve(curve, () => 1);

/** The rise from 0 up to `most` at which a curve is shortest. */
function shortestRise(length: (rise: number) => number, most: number): number {
  const steps = 16;
  const step = most / steps;
  let best = 0;
  let shortest = length(0);
  for (let i = 1; i <= steps; i++) {
    const found = length(i * step);
    if (found < shortest) [best, shortest] = [i * step, found];
  }
  // Golden section search around the best sample.
  const golden = (Math.sqrt(5) - 1) / 2;
  let [low, high] = [Math.max(0, best - step), Math.min(most, best + step)];
  for (let round = 0; round < 40; round++) {
    const [a, b] = [high - golden * (high - low), low + golden * (high - low)];
    if (length(a) < length(b)) high = b;
    else low = a;
  }
  const refined = (low + high) / 2;
  return length(refined) < shortest ? refined : best;
}

/**
 * The largest rise found at which a curve is `wanted` long, or the rise at which it is shortest if it
 * is always longer. A curve is at least as long as its rise, so only rises up to `wanted` can qualify.
 */
function riseForLength(
  length: (rise: number) => number,
  wanted: number,
): { rise: number; isShortest: boolean } {
  const steps = 16;
  let low = 0;
  let high = wanted;
  let found = Number.POSITIVE_INFINITY;
  for (let i = steps - 1; i >= 0 && found > wanted; i--) {
    low = (wanted * i) / steps;
    high = (wanted * (i + 1)) / steps;
    found = length(low);
  }
  if (!(found <= wanted)) {
    const rise = shortestRise(length, length(0));
    found = length(rise);
    if (!(found < wanted)) return { rise, isShortest: true };
    [low, high] = [rise, wanted];
  }
  // Regula falsi with the Illinois modification, which halves the weight of an end that stays.
  let below = found - wanted;
  let above = length(high) - wanted;
  let rise = low;
  for (let round = 0; round < 100 && high - low > 1e-12 * wanted; round++) {
    rise = above === below ? high : (low * above - high * below) / (above - below);
    const error = length(rise) - wanted;
    if (Math.abs(error) < 1e-11 * wanted) break;
    if (error < 0) {
      low = rise;
      below = error;
      above /= 2;
    } else {
      high = rise;
      above = error;
      below /= 2;
    }
  }
  return { rise, isShortest: false };
}

/** Nodes are never brought closer together than this to reach a fabric length, in mm. */
const CLOSEST = 1e-3;

export interface LaidCurve {
  readonly curve: Curve;
  readonly length: number;
  /** Whether the curve cannot be made as short as asked. It is then as short as it gets. */
  readonly isShortest: boolean;
}

/**
 * Places the nodes. A node at a fixed fabric length is moved along the axis until its segment has
 * that length. `meridianLengths[i]` is the length of the curve to aim for in segment `i` for that.
 */
export function layOutMeridian(
  { shape }: Pick<Design, 'shape'>,
  meridianLengths: readonly number[],
): readonly LaidCurve[] {
  let from = shape.tip;
  let start: MeridianPoint = { r: nodeRadius(from), z: 0 };

  return shape.segments.map(({ placement, to }, segment) => {
    const { r: startR, z: startZ } = start;
    const r = nodeRadius(to);
    const before = from;
    const curveWithRise = (rise: number) => connect(before, to, start, { r, z: startZ + rise });
    let rise = placement.mm;
    let isShortest = false;
    if (placement.kind === 'fabricLength') {
      const wanted = meridianLengths[segment];
      const sign = placement.direction === 'forward' ? 1 : -1;
      const found = riseForLength((x) => curveLength(curveWithRise(sign * x)), wanted);
      const isClose = Math.hypot(r - startR, found.rise) < CLOSEST;
      rise = sign * (isClose ? CLOSEST : found.rise);
      isShortest = found.isShortest || isClose;
    }
    const curve = curveWithRise(rise);
    from = to;
    start = curve[3];
    return { curve, length: curveLength(curve), isShortest };
  });
}

/**
 * Stitches in the fabric along the meridian, ignoring what outlines and sideways offsets add, with
 * at least the fewest that can be worked in every row.
 */
export function meridianStitches({ shape, gauge }: Design): number {
  const laid = layOutMeridian(
    { shape },
    shape.segments.map(({ placement }) => placement.mm),
  );
  return laid.reduce((stitches, { curve }) => {
    const perMm = (u: number) => {
      const inRow = (2 * Math.PI * sampleCurve(curve, u).r) / gauge.stitchWidth;
      return Math.max(MINIMUM_LIVE, inRow) / gauge.rowHeight;
    };
    return stitches + integrateCurve(curve, perMm);
  }, 0);
}
