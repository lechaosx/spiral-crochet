import type { Design, DesignNode, Join } from './design.ts';
import { integratePanel } from './numerics.ts';
import { MINIMUM_LIVE } from './pattern.ts';
import {
  type Curve,
  curvatureAt,
  curveSpeed,
  directionsOf,
  drawSide,
  type Ends,
  halfway,
  sampleCurve,
  turn,
} from './sides.ts';

export const nodeRadius = ({ size }: DesignNode): number =>
  size.kind === 'radius' ? size.mm : size.mm / (2 * Math.PI);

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
  /** How the side meets the next one. That is less than the design asks where the two cannot. */
  readonly join: Join;
}

type LaidSide = Omit<LaidCurve, 'join'>;

/** Directions that differ by less than this many degrees are one. */
const SAME_DIRECTION = 0.01;

const meetsSmoothly = (before: LaidSide, after: LaidSide): boolean =>
  Math.abs(turn(directionsOf(before.curve).in, directionsOf(after.curve).out)) < SAME_DIRECTION;

/** The gentler of two bends to the same side, and none between bends to opposite sides. */
const gentler = (a: number, b: number): number =>
  a * b <= 0 ? 0 : Math.sign(a) * Math.min(Math.abs(a), Math.abs(b));

/**
 * Draws the sides so that they meet the way the design asks. What a side leaves open gives way, in
 * this order:
 *
 * - A straight side leaves nothing open. It runs from node to node.
 * - An arc leaves its bend open, so it can follow one neighbour. Next to a straight side it follows
 *   that, and arcs next to it follow in turn. Without one, it follows an oval, or keeps its own bend.
 *   Of two such neighbours it follows the one before.
 * - The ends of an oval turn towards straight sides, arcs and the oval before.
 * - A free side follows all others. Two of them share the direction halfway between their handles, and
 *   the gentler of their curvatures.
 *
 * Arcs and ovals only turn so far. A join that takes more is drawn as less, at a corner that opens
 * from there. Who follows whom depends on kinds and joins alone, never on where the nodes are:
 * otherwise sides would jump while a node is moved.
 */
function joinSides(
  { tip, segments }: Design['shape'],
  lay: (segment: number, ends: Ends) => LaidSide,
): readonly LaidCurve[] {
  const joins = [tip, ...segments.map(({ to }) => to)].map(({ join }) => join);
  const kindOf = (segment: number) => segments[segment]?.curve.kind;
  const own = segments.map((_, i) => lay(i, {}));
  const sides = [...own];
  const isSettled = segments.map((_, i) => kindOf(i) === 'straight');

  /** Turns the ends of a side as asked. Returns whether anything was asked. */
  const settle = (segment: number, asked: Ends): boolean => {
    if (asked.out === undefined && asked.in === undefined) return false;
    const now = directionsOf(own[segment].curve);
    const isSame = (a: number | undefined, b: number) =>
      a === undefined || Math.abs(turn(a, b)) < 1e-9;
    const isAsIs = isSame(asked.out, now.out) && isSame(asked.in, now.in);
    sides[segment] = isAsIs ? own[segment] : lay(segment, asked);
    return true;
  };
  /** The directions in which the neighbours that count meet a side, where it is to be smooth. */
  const askedOf = (segment: number, counts: (neighbour: number) => boolean): Ends => {
    const isAsked = (neighbour: number, node: number) =>
      sides[neighbour] !== undefined && joins[node] !== 'corner' && counts(neighbour);
    const [before, after] = [segment - 1, segment + 1];
    return {
      out: isAsked(before, segment) ? directionsOf(sides[before].curve).in : undefined,
      in: isAsked(after, after) ? directionsOf(sides[after].curve).out : undefined,
    };
  };

  const settled = (segment: number) => isSettled[segment];
  const all = segments.map((_, i) => i);
  const arcs = all.filter((i) => kindOf(i) === 'round');
  for (const i of [...arcs, ...arcs.toReversed()]) {
    if (!isSettled[i]) isSettled[i] = settle(i, askedOf(i, settled));
  }
  for (const i of arcs) {
    if (isSettled[i]) continue;
    settle(
      i,
      askedOf(i, (side) => isSettled[side] || kindOf(side) === 'oval'),
    );
    isSettled[i] = true;
  }
  for (const i of all.filter((i) => kindOf(i) === 'oval')) {
    settle(i, askedOf(i, settled));
    isSettled[i] = true;
  }

  const isFree = (segment: number) => kindOf(segment) === 'free';
  const free = all.filter(isFree);
  /** The direction in which two free sides pass a node. */
  const between = (node: number) =>
    halfway(directionsOf(own[node - 1].curve).in, directionsOf(own[node].curve).out);
  const askedOfFree = free.map((i) => {
    const { out, in: arriving } = askedOf(i, () => true);
    return {
      out: out !== undefined && isFree(i - 1) ? between(i) : out,
      in: arriving !== undefined && isFree(i + 1) ? between(i + 1) : arriving,
    };
  });
  free.forEach((i, k) => {
    settle(i, askedOfFree[k]);
  });

  const directed = [...sides];
  const curvatureOf = (node: number): number | undefined => {
    const [before, after] = [directed[node - 1], directed[node]];
    if (joins[node] !== 'extra-smooth' || !before || !after) return undefined;
    const [arriving, leaving] = [curvatureAt(before.curve, 'in'), curvatureAt(after.curve, 'out')];
    if (isFree(node - 1) && isFree(node)) return gentler(arriving, leaving);
    return isFree(node) ? arriving : leaving;
  };
  free.forEach((i, k) => {
    const [outCurvature, inCurvature] = [curvatureOf(i), curvatureOf(i + 1)];
    if (outCurvature === undefined && inCurvature === undefined) return;
    sides[i] = lay(i, { ...askedOfFree[k], outCurvature, inCurvature });
  });

  return sides.map((side, i) => {
    const [next, wanted] = [sides[i + 1], joins[i + 1]];
    if (next === undefined || wanted === 'corner' || !meetsSmoothly(side, next)) {
      return { ...side, join: 'corner' };
    }
    const difference = curvatureAt(side.curve, 'in') - curvatureAt(next.curve, 'out');
    const isEven = Math.abs(difference) * Math.min(side.length, next.length) < 1e-3;
    return { ...side, join: wanted === 'extra-smooth' && isEven ? 'extra-smooth' : 'smooth' };
  });
}

/**
 * Places the nodes. A node at a fixed fabric length is moved along the axis until its segment has
 * that length. `meridianLengths[i]` is the length of the curve to aim for in segment `i` for that.
 */
export function layOutMeridian(
  { shape }: Pick<Design, 'shape'>,
  meridianLengths: readonly number[],
): readonly LaidCurve[] {
  const { tip, segments } = shape;
  const radii = [tip, ...segments.map(({ to }) => to)].map(nodeRadius);

  const lay = (segment: number, ends: Ends): LaidSide => {
    const { placement, curve: kind } = segments[segment];
    const [from, r] = [radii[segment], radii[segment + 1]];
    const drawn = (rise: number) => drawSide(kind, { r: from, z: 0 }, { r, z: rise }, ends);
    if (placement.kind === 'rise') {
      const curve = drawn(placement.mm);
      return { curve, length: curveLength(curve), isShortest: false };
    }
    const sign = placement.direction === 'forward' ? 1 : -1;
    const found = riseForLength((x) => curveLength(drawn(sign * x)), meridianLengths[segment]);
    const isClose = Math.hypot(r - from, found.rise) < CLOSEST;
    const curve = drawn(sign * (isClose ? CLOSEST : found.rise));
    return { curve, length: curveLength(curve), isShortest: found.isShortest || isClose };
  };

  let start = 0;
  return joinSides(shape, lay).map(({ curve, ...side }) => {
    const z = start;
    start += curve[curve.length - 1].z;
    return { ...side, curve: curve.map((point) => ({ r: point.r, z: z + point.z })) };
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
