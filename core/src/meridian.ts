import type { Design, DesignNode, Gauge } from './design.ts';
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

export type MeridianProblem =
  | { readonly problem: 'coincident-nodes'; readonly segment: number }
  | {
      readonly problem: 'fabric-length-too-short';
      readonly segment: number;
      readonly mm: number;
      readonly shortestMm: number;
    };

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

export function nodeRadius({ size, fullness }: DesignNode, gauge: Gauge): number {
  switch (size.kind) {
    case 'radius':
      return size.mm;
    case 'circumference':
      return size.mm / (2 * Math.PI);
    case 'stitches':
      return (size.count * gauge.stitchWidth) / ((1 + fullness) * 2 * Math.PI);
  }
}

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

/**
 * The largest rise at which a curve is `wanted` long, or the rise at which it is shortest if it is
 * always longer. A curve is at least as long as its rise, so only rises up to `wanted` can qualify.
 */
function riseForLength(
  length: (rise: number) => number,
  wanted: number,
): { rise: number; shortest: number } {
  const steps = 16;
  let best = { rise: 0, shortest: Number.POSITIVE_INFINITY };
  for (let i = steps - 1; i >= 0; i--) {
    let low = (wanted * i) / steps;
    const found = length(low);
    if (found < best.shortest) best = { rise: low, shortest: found };
    if (found > wanted) continue;
    let high = (wanted * (i + 1)) / steps;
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
    return { rise, shortest: found };
  }
  return best;
}

/**
 * Places the nodes. A node at a fixed fabric length is moved along the axis until its segment has
 * that length. `meridianLengths[i]` is the length of the curve to aim for in segment `i` for that.
 */
export function layOutMeridian(
  { shape, gauge }: Pick<Design, 'shape' | 'gauge'>,
  meridianLengths: readonly number[],
): { readonly curves: readonly Curve[]; readonly problems: readonly MeridianProblem[] } {
  const curves: Curve[] = [];
  const problems: MeridianProblem[] = [];
  let from = shape.tip;
  let start: MeridianPoint = { r: nodeRadius(from, gauge), z: 0 };

  shape.segments.forEach(({ placement, to }, segment) => {
    const r = nodeRadius(to, gauge);
    const curveWithRise = (rise: number) => connect(from, to, start, { r, z: start.z + rise });
    let rise = placement.mm;
    if (placement.kind === 'fabricLength') {
      const wanted = meridianLengths[segment];
      const sign = placement.direction === 'forward' ? 1 : -1;
      const found = riseForLength((x) => curveLength(curveWithRise(sign * x)), wanted);
      rise = sign * found.rise;
      if (found.shortest > wanted * (1 + 1e-9)) {
        const shortestMm = (found.shortest * placement.mm) / wanted;
        problems.push({
          problem: 'fabric-length-too-short',
          segment,
          mm: placement.mm,
          shortestMm,
        });
      }
    }
    const curve = curveWithRise(rise);
    if (Math.hypot(curve[3].r - curve[0].r, curve[3].z - curve[0].z) < 1e-6) {
      problems.push({ problem: 'coincident-nodes', segment });
    }
    curves.push(curve);
    from = to;
    start = curve[3];
  });
  return { curves, problems };
}

/**
 * Stitches in the fabric along the meridian, ignoring what outlines and sideways offsets add, with
 * at least the fewest that can be worked in every row.
 */
export function meridianStitches({ shape, gauge }: Design): number {
  const { curves } = layOutMeridian(
    { shape, gauge },
    shape.segments.map(({ placement }) => placement.mm),
  );
  return curves.reduce((stitches, curve) => {
    const perMm = (u: number) => {
      const inRow = (2 * Math.PI * sampleCurve(curve, u).r) / gauge.stitchWidth;
      return Math.max(MINIMUM_LIVE, inRow) / gauge.rowHeight;
    };
    return stitches + integrateCurve(curve, perMm);
  }, 0);
}
