import type { Design, DesignNode, Join } from './design.ts';
import { layOutMeridian, nodeRadius } from './meridian.ts';
import {
  cumulativeIntegral,
  hermite,
  hermiteSlope,
  lastIndexAtOrBelow,
  monotoneSlope,
  monotoneSlopes,
} from './numerics.ts';
import {
  isRound,
  type Outline,
  type OutlineSample,
  outlinePerimeter,
  sampleOutline,
  samplesFor,
} from './section.ts';
import { type Curve, curveSpeed, sampleCurve } from './sides.ts';

export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** What varies along the meridian. `scale` multiplies the outline and `twist` is in radians. */
interface Profile extends Outline {
  radius: number;
  scale: number;
  x: number;
  y: number;
  z: number;
  twist: number;
  fullness: number;
}

export type RowProfile = Readonly<Profile>;

/** A row of the surface: its profile, and the derivatives of that by fabric distance. */
export interface Row {
  readonly value: RowProfile;
  readonly slope: RowProfile;
}

export interface TabulatedRow extends Row {
  /** Closest and widest spacing to the neighbouring rows around the row, relative to the average. */
  readonly closestSpacing: number;
  readonly widestSpacing: number;
}

interface SurfaceSegment {
  readonly curve: Curve;
  /** How it meets the next one, see `LaidCurve`. */
  readonly join: Join;
  readonly rows: readonly TabulatedRow[];
  /** Fabric distance of each of `rows`. */
  readonly distance: Float64Array;
}

/**
 * The intended surface, addressed by fabric distance from the tip and by angle around the axis.
 * Fabric distance is the spacing of rows averaged around each row, so a row's circumference times a
 * small step of distance is the area between two rows.
 */
export interface Surface {
  readonly segments: readonly SurfaceSegment[];
  /** Fabric distance of every node, starting with 0 for the tip. */
  readonly nodeDistances: readonly number[];
  readonly length: number;
  readonly lobes: number;
  /** Whether the shape is a surface of revolution, so that every row is the same all the way round. */
  readonly isRevolution: boolean;
  /** Points around a row that resolve every outline of the shape. */
  readonly rowSamples: number;
}

export type SurfaceProblem =
  /** Two nodes at the same height with the same size leave nothing between them. */
  | { readonly problem: 'coincident-nodes'; readonly segment: number }
  /** Even with its nodes as close together as they get, a segment takes more than its fabric length. */
  | {
      readonly problem: 'fabric-length-too-short';
      readonly segment: number;
      readonly mm: number;
      readonly shortestMm: number;
    }
  | { readonly problem: 'negative-radius'; readonly segment: number; readonly radiusMm: number }
  | { readonly problem: 'vanishing-segment'; readonly segment: number }
  /** No layout was found that gives the segment its fabric length. */
  | {
      readonly problem: 'fabric-length-not-met';
      readonly segment: number;
      readonly mm: number;
      readonly reachedMm: number;
    }
  /** Less than a stitch fits around the shape between its ends. */
  | { readonly problem: 'pinched'; readonly node: number };

export type SurfaceResult =
  | { readonly ok: true; readonly surface: Surface }
  | { readonly ok: false; readonly problems: readonly SurfaceProblem[] };

type Attributes = Omit<Profile, 'radius' | 'scale' | 'z'>;

const attributesOf = ({ section, offset, fullness }: DesignNode): Attributes => ({
  aspect: section.aspect,
  squareness: section.squareness,
  lobeDepth: section.lobeDepth,
  twist: (section.twist * Math.PI) / 180,
  x: offset.x,
  y: offset.y,
  fullness,
});

const EASED = [
  'aspect',
  'squareness',
  'lobeDepth',
  'twist',
  'fullness',
] as const satisfies readonly (keyof Attributes)[];

const SHIFTS = ['x', 'y'] as const satisfies readonly (keyof Attributes)[];

function perimeterWithRate(outline: Outline, rates: Outline, lobes: number, samples: number) {
  const perimeter = outlinePerimeter(outline, lobes, samples);
  const fastest = Math.max(
    Math.abs(rates.aspect),
    Math.abs(rates.squareness),
    Math.abs(rates.lobeDepth),
  );
  // The outline is numerically constant, and the step to compare it over would overflow.
  if (fastest < 1e-12) return { perimeter, rate: 0 };
  const step = 1e-5 / fastest;
  const shifted = (by: number) =>
    outlinePerimeter(
      {
        aspect: outline.aspect + by * rates.aspect,
        squareness: outline.squareness + by * rates.squareness,
        lobeDepth: outline.lobeDepth + by * rates.lobeDepth,
      },
      lobes,
      samples,
    );
  return { perimeter, rate: (shifted(step) - shifted(-step)) / (2 * step) };
}

/** Average, smallest and largest spacing of neighbouring rows per unit of the profile's parameter. */
function rowSpacing(value: Profile, rate: Profile, lobes: number, samples: number) {
  const outline: OutlineSample = { radius: 0, slope: 0, rate: 0 };
  let total = 0;
  let weight = 0;
  let closest = Number.POSITIVE_INFINITY;
  let widest = 0;
  for (let i = 0; i < samples; i++) {
    const angle = (2 * Math.PI * i) / samples;
    sampleOutline(value, rate, lobes, angle - value.twist, outline);
    const { radius, slope } = outline;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const outward =
      rate.scale * radius +
      value.scale * (outline.rate - rate.twist * slope) +
      rate.x * cos +
      rate.y * sin;
    const around = rate.y * cos - rate.x * sin;
    const width = Math.hypot(radius, slope);
    const spacing = Math.hypot((radius * outward - slope * around) / width, rate.z);
    total += spacing * width;
    weight += width;
    closest = Math.min(closest, spacing);
    widest = Math.max(widest, spacing);
  }
  return { mean: total / weight, closest, widest };
}

const NO_CHANGE: Readonly<Profile> = {
  radius: 0,
  scale: 0,
  x: 0,
  y: 0,
  z: 0,
  aspect: 0,
  squareness: 0,
  lobeDepth: 0,
  twist: 0,
  fullness: 0,
};

const emptyProfile = (): Profile => ({ ...NO_CHANGE });

interface KnotAttribute {
  readonly key: (typeof EASED)[number];
  readonly from: number;
  readonly to: number;
  readonly fromSlope: number;
  readonly toSlope: number;
}

interface Shift {
  readonly key: (typeof SHIFTS)[number];
  /** Control values of a cubic by the parameter of the curve. */
  readonly controls: readonly [number, number, number, number];
}

function buildSegment(
  { curve, join }: Pick<SurfaceSegment, 'curve' | 'join'>,
  attributes: readonly KnotAttribute[],
  shifts: readonly Shift[],
  start: number,
  lobes: number,
  intervals: number,
  rowSamples: number,
): SurfaceSegment {
  const count = intervals + 1;
  const step = 1 / intervals;
  const speed = Float64Array.from({ length: count }, (_, i) => curveSpeed(curve, i * step));
  const arc = cumulativeIntegral(speed, step);
  const arcLength = arc[intervals];

  const constant = emptyProfile();
  for (const { key, from } of attributes) constant[key] = from;
  const varying = attributes.filter(
    ({ from, to, fromSlope, toSlope }) => from !== to || fromSlope !== 0 || toSlope !== 0,
  );
  const outlineVaries = varying.some(
    ({ key }) => key === 'aspect' || key === 'squareness' || key === 'lobeDepth',
  );
  // Turning a circle about its centre changes nothing.
  const isRoundThroughout = isRound(constant) && !outlineVaries;
  const constantPerimeter = outlineVaries ? null : outlinePerimeter(constant, lobes, rowSamples);
  for (const { key, controls } of shifts) constant[key] = controls[0];
  const shifting = shifts.filter(({ controls: [from, ...rest] }) => rest.some((at) => at !== from));

  const spacing = new Float64Array(count);
  const rows = Array.from({ length: count }, (_, i): TabulatedRow => {
    const { r, z, dr, dz } = sampleCurve(curve, i * step);
    const t = arc[i] / arcLength;
    const value = { ...constant, radius: r, z };
    const rate = { ...NO_CHANGE, radius: dr, z: dz };
    for (const { key, from, to, fromSlope, toSlope } of varying) {
      const m0 = fromSlope * arcLength;
      const m1 = toSlope * arcLength;
      value[key] = hermite(from, to, m0, m1, t);
      rate[key] = (hermiteSlope(from, to, m0, m1, t) * speed[i]) / arcLength;
    }
    for (const { key, controls } of shifting) {
      const [from, , , to] = controls;
      const [m0, m1] = [3 * (controls[1] - from), 3 * (to - controls[2])];
      value[key] = hermite(from, to, m0, m1, i * step);
      rate[key] = hermiteSlope(from, to, m0, m1, i * step);
    }

    if (isRoundThroughout) {
      value.scale = r;
      rate.scale = dr;
    } else {
      const outline =
        constantPerimeter === null
          ? perimeterWithRate(value, rate, lobes, rowSamples)
          : { perimeter: constantPerimeter, rate: 0 };
      value.scale = (2 * Math.PI * r) / outline.perimeter;
      rate.scale = (2 * Math.PI * dr - value.scale * outline.rate) / outline.perimeter;
    }
    const { mean, closest, widest } =
      isRoundThroughout && shifting.length === 0
        ? { mean: speed[i], closest: speed[i], widest: speed[i] }
        : rowSpacing(value, rate, lobes, rowSamples);
    spacing[i] = mean;
    return {
      value,
      slope: {
        radius: rate.radius / mean,
        scale: rate.scale / mean,
        x: rate.x / mean,
        y: rate.y / mean,
        z: rate.z / mean,
        aspect: rate.aspect / mean,
        squareness: rate.squareness / mean,
        lobeDepth: rate.lobeDepth / mean,
        twist: rate.twist / mean,
        fullness: rate.fullness / mean,
      },
      closestSpacing: closest / mean,
      widestSpacing: widest / mean,
    };
  });
  return { curve, join, rows, distance: cumulativeIntegral(spacing, step).map((s) => start + s) };
}

const ends = ({ distance }: SurfaceSegment) => ({
  from: distance[0],
  to: distance[distance.length - 1],
});

/** The steeper of two slopes to the same side, and their sum if they lead to opposite sides. */
const steeper = (a: number, b: number): number =>
  a * b <= 0 ? a + b : Math.sign(a) * Math.max(Math.abs(a), Math.abs(b));

/**
 * Control values of a sideways shift along every side, from its values at the nodes.
 *
 * Along a side by itself the shift keeps pace with the way from node to node, so the side is leaned
 * over as a whole. Where sides are to meet smoothly they share one rate of shift per mm outward and one per
 * mm along the axis:
 *
 * - Outward, that of the side which shifts more. Rows of a flat brim lie inside one another only as
 *   long as none shifts by more than it grows. If a brim that nearly reaches that limit shifted less
 *   at its rim, it would have to exceed it before.
 * - Along the axis, a monotone one, so that an upright wall does not swing out before it shifts.
 */
function shiftsAlong(
  curves: readonly Curve[],
  joins: readonly Join[],
  lengths: readonly number[],
  values: readonly number[],
): readonly Shift['controls'][] {
  const rates = curves.map((curve, i) => {
    const [from, to] = [curve[0], curve[curve.length - 1]];
    const [r, z] = [to.r - from.r, to.z - from.z];
    const perMm = (values[i + 1] - values[i]) / (r * r + z * z);
    return { outward: perMm * r, along: perMm * z };
  });
  const rateAfter = (i: number) => {
    const [before, after] = [rates[i], rates[i + 1]];
    return {
      outward: steeper(before.outward, after.outward),
      along: monotoneSlope(lengths[i], lengths[i + 1], before.along, after.along),
    };
  };
  return curves.map((curve, i) => {
    // What a cubic with the same ends has for handles.
    const longer = (curve.length - 1) / 3;
    const over = (from: Curve[number], to: Curve[number], rate: (typeof rates)[number]) =>
      longer * (rate.outward * (to.r - from.r) + rate.along * (to.z - from.z));
    const start = i > 0 && joins[i] !== 'corner' ? rateAfter(i - 1) : rates[i];
    const isJoined = i + 1 < curves.length && joins[i + 1] !== 'corner';
    const end = isJoined ? rateAfter(i) : rates[i];
    const [from, to] = [values[i], values[i + 1]];
    const last = curve.length - 1;
    return [
      from,
      from + over(curve[0], curve[1], start),
      to - over(curve[last - 1], curve[last], end),
      to,
    ];
  });
}

interface Sampling {
  /** Parts that a curve is divided into, at least five. */
  readonly intervals: (curve: Curve) => number;
  readonly rowSamples: number;
  /** Relative error up to which a locked fabric length counts as met. */
  readonly lengthTolerance: number;
}

/**
 * Lays out the nodes and evaluates the segments between them. There are no segments if two nodes
 * coincide.
 */
function evaluateShape(
  shape: Design['shape'],
  { intervals: intervalsOf, rowSamples, lengthTolerance }: Sampling,
): { readonly problems: readonly SurfaceProblem[]; readonly segments: readonly SurfaceSegment[] } {
  const nodes = [shape.tip, ...shape.segments.map(({ to }) => to)];
  const nodeAttributes = nodes.map(attributesOf);
  const joins = nodes.map(({ join }) => join);
  const build = (meridianLengths: readonly number[]) => {
    const laid = layOutMeridian({ shape }, meridianLengths);
    const intervals = laid.map(({ curve }) => intervalsOf(curve));
    const arcLengths = laid.map(({ curve }, i) => {
      const speed = Float64Array.from({ length: intervals[i] + 1 }, (_, j) =>
        curveSpeed(curve, j / intervals[i]),
      );
      return cumulativeIntegral(speed, 1 / intervals[i])[intervals[i]];
    });
    // Smooth joins ease what changes there, and corners do not. That goes by the join in the design:
    // nothing may jump where a drawn one is lost.
    const last = nodes.length - 1;
    const breaks = joins.flatMap((join, i) =>
      i === 0 || i === last || join === 'corner' ? [i] : [],
    );
    const knots = [0];
    for (const arcLength of arcLengths) knots.push(knots[knots.length - 1] + arcLength);
    /** Slopes of an attribute at both ends of every segment. */
    const slopesOf = (key: keyof Attributes) =>
      breaks.slice(1).flatMap((to, k) => {
        const from = breaks[k];
        const slopes = monotoneSlopes(
          knots.slice(from, to + 1),
          nodeAttributes.slice(from, to + 1).map((attributes) => attributes[key]),
        );
        return slopes.slice(1).map((slope, i) => [slopes[i], slope] as const);
      });
    const segmentSlopes = EASED.map(slopesOf);
    const shifts = SHIFTS.map((key) =>
      shiftsAlong(
        laid.map(({ curve }) => curve),
        joins,
        arcLengths,
        nodeAttributes.map((attributes) => attributes[key]),
      ),
    );

    const segments: SurfaceSegment[] = [];
    laid.forEach((side, i) => {
      const attributes = EASED.map((key, k) => ({
        key,
        from: nodeAttributes[i][key],
        to: nodeAttributes[i + 1][key],
        fromSlope: segmentSlopes[k][i][0],
        toSlope: segmentSlopes[k][i][1],
      }));
      const start = i === 0 ? 0 : ends(segments[i - 1]).to;
      const shifted = SHIFTS.map((key, k) => ({ key, controls: shifts[k][i] }));
      segments.push(
        buildSegment(side, attributes, shifted, start, shape.lobes, intervals[i], rowSamples),
      );
    });
    return { segments, laid };
  };

  const wanted = shape.segments.map(({ placement }) => placement.mm);
  const coincident = layOutMeridian({ shape }, wanted).flatMap(
    ({ curve }, segment): SurfaceProblem[] => {
      const [from, to] = [curve[0], curve[curve.length - 1]];
      return Math.hypot(to.r - from.r, to.z - from.z) < 1e-6
        ? [{ problem: 'coincident-nodes', segment }]
        : [];
    },
  );
  if (coincident.length > 0) return { problems: coincident, segments: [] };

  // Fabric length equals meridian length only on a surface of revolution. Elsewhere it depends on
  // the layout, so a locked one is reached by the secant method. That works on the squares: what a
  // sideways shift or a change of the outline takes adds to the meridian about as the other side of
  // a right triangle does, and some of it is left even where the meridian has no length.
  let previous: { arcs: readonly number[]; lengths: readonly number[] } | null = null;
  for (let round = 0; ; round++) {
    const { segments, laid } = build(wanted);
    const arcs = laid.map(({ length }) => length);
    const lengths = segments.map((segment) => ends(segment).to - ends(segment).from);
    const problems = shape.segments.flatMap(({ placement: { kind, mm } }, segment) => {
      const found = lengths[segment];
      if (kind === 'rise' || Math.abs(found - mm) < lengthTolerance * mm) return [];
      const isTooShort = laid[segment].isShortest && found > mm;
      return [{ segment, mm, found, isTooShort }];
    });
    if (round === 30 || problems.every(({ isTooShort }) => isTooShort)) {
      return {
        problems: problems.map(({ segment, mm, found, isTooShort }) =>
          isTooShort
            ? { problem: 'fabric-length-too-short', segment, mm, shortestMm: found }
            : { problem: 'fabric-length-not-met', segment, mm, reachedMm: found },
        ),
        segments,
      };
    }
    for (const { segment, mm } of problems) {
      const square = (values: readonly number[]) => values[segment] ** 2;
      const secant =
        previous === null
          ? 1
          : (square(arcs) - square(previous.arcs)) / (square(lengths) - square(previous.lengths));
      // Changes of neighbouring segments also change the length, which can spoil the secant.
      const slope = secant > 1e-3 && secant < 1e3 ? secant : 1;
      wanted[segment] = Math.sqrt(Math.max(0, square(arcs) + (mm ** 2 - square(lengths)) * slope));
    }
    previous = { arcs, lengths };
  }
}

/**
 * The least fabric length that a side can have. Near the one at which it is shortest, a little more
 * moves its nodes far apart, which can turn it where it meets a free side smoothly. It then takes
 * more again, so longer ones are tried until one is enough.
 */
function leastLength(
  shape: Design['shape'],
  sampling: Sampling,
  segment: number,
  shortestMm: number,
): number {
  let least = shortestMm;
  for (let round = 0; round < 20; round++) {
    const mm = least * 1.0005;
    const segments = shape.segments.map((one, i) =>
      i === segment ? { ...one, placement: { ...one.placement, mm } } : one,
    );
    const left = evaluateShape({ ...shape, segments }, sampling).problems.find(
      (one) => one.problem === 'fabric-length-too-short' && one.segment === segment,
    );
    if (left?.problem !== 'fabric-length-too-short') return round === 0 ? shortestMm : mm;
    least = left.shortestMm;
  }
  return least;
}

/**
 * Evaluates the shape of a design. `resolution` multiplies the density of all sampling.
 */
export function buildSurface({ shape, gauge }: Design, resolution = 1): SurfaceResult {
  const nodes = [shape.tip, ...shape.segments.map(({ to }) => to)];
  const rowSamples =
    resolution * Math.max(...nodes.map(({ section }) => samplesFor(section, shape.lobes)));
  const sampling: Sampling = {
    rowSamples,
    lengthTolerance: 1e-7,
    intervals: (curve) => {
      const size = curve.slice(1).reduce((sum, p, i) => {
        return sum + Math.hypot(p.r - curve[i].r, p.z - curve[i].z);
      }, 0);
      return Math.ceil(resolution * Math.max(32, (4 * size) / gauge.rowHeight));
    },
  };
  const { problems: misplaced, segments } = evaluateShape(shape, sampling);
  if (misplaced.length > 0) {
    return {
      ok: false,
      problems: misplaced.map((one) => {
        if (one.problem !== 'fabric-length-too-short') return one;
        const { segment, shortestMm } = one;
        return { ...one, shortestMm: leastLength(shape, sampling, segment, shortestMm) };
      }),
    };
  }

  const problems: SurfaceProblem[] = [];
  segments.forEach(({ rows, distance }, segment) => {
    const radiusMm = rows.reduce((least, { value }) => Math.min(least, value.radius), 0);
    if (radiusMm < -1e-9) problems.push({ problem: 'negative-radius', segment, radiusMm });
    if (distance.some((d, i) => i > 0 && !(d > distance[i - 1]))) {
      problems.push({ problem: 'vanishing-segment', segment });
    }
  });
  nodes.slice(1, -1).forEach((node, i) => {
    const circumference = 2 * Math.PI * nodeRadius(node) * (1 + node.fullness);
    if (circumference < gauge.stitchWidth) problems.push({ problem: 'pinched', node: i + 1 });
  });
  if (problems.length > 0) return { ok: false, problems };

  const nodeDistances = [0, ...segments.map((segment) => ends(segment).to)];
  return {
    ok: true,
    surface: {
      segments,
      nodeDistances,
      length: nodeDistances[nodeDistances.length - 1],
      lobes: shape.lobes,
      rowSamples,
      isRevolution: nodes.every(
        ({ section, offset }) =>
          isRound(section) && offset.x === shape.tip.offset.x && offset.y === shape.tip.offset.y,
      ),
    },
  };
}

/** A section of the shape between two nodes, for drawing. */
export interface SketchedSegment {
  readonly curve: Curve;
  /** How it meets the next one, which is less than the design asks where the two cannot. */
  readonly join: Join;
  /** Rows spaced evenly by the parameter of the curve, from one node to the other. */
  readonly rows: readonly RowProfile[];
  readonly fabricMm: number;
}

/**
 * Draws the shape as far as it can be, including one that `buildSurface` refuses. It takes about the
 * same small time for any design.
 */
export function sketchShape({ shape }: Pick<Design, 'shape'>): readonly SketchedSegment[] {
  let from = nodeRadius(shape.tip);
  const segments = shape.segments.map((segment) => {
    const { placement, to } = segment;
    const isPoint =
      placement.kind === 'rise' && Math.hypot(placement.mm, nodeRadius(to) - from) < 1e-3;
    from = nodeRadius(to);
    return isPoint ? { ...segment, placement: { ...placement, mm: 1e-3 } } : segment;
  });
  const evaluated = evaluateShape(
    { ...shape, segments },
    { intervals: () => 32, rowSamples: Math.max(64, 6 * shape.lobes), lengthTolerance: 1e-5 },
  );
  return evaluated.segments.map((segment) => ({
    curve: segment.curve,
    join: segment.join,
    rows: segment.rows.map(({ value }) => value),
    fabricMm: ends(segment).to - ends(segment).from,
  }));
}

function rowsAround({ segments }: Surface, distance: number) {
  let index = segments.length - 1;
  while (index > 0 && segments[index].distance[0] > distance) index--;
  return rowsIn(segments[index], distance);
}

function rowsIn({ rows, distance: distances }: SurfaceSegment, distance: number) {
  const i = Math.min(lastIndexAtOrBelow(distances, distance), rows.length - 2);
  const width = distances[i + 1] - distances[i];
  const t = Math.min(1, Math.max(0, (distance - distances[i]) / width));
  return { before: rows[i], after: rows[i + 1], width, t };
}

type RowsAround = ReturnType<typeof rowsAround>;

/** Applies the same weights to every quantity of the two rows and their slopes. */
function blend(
  { before, after }: RowsAround,
  [from, to, fromSlope, toSlope]: readonly [number, number, number, number],
): Profile {
  const { value: a, slope: da } = before;
  const { value: b, slope: db } = after;
  return {
    radius: from * a.radius + to * b.radius + fromSlope * da.radius + toSlope * db.radius,
    scale: from * a.scale + to * b.scale + fromSlope * da.scale + toSlope * db.scale,
    x: from * a.x + to * b.x + fromSlope * da.x + toSlope * db.x,
    y: from * a.y + to * b.y + fromSlope * da.y + toSlope * db.y,
    z: from * a.z + to * b.z + fromSlope * da.z + toSlope * db.z,
    aspect: from * a.aspect + to * b.aspect + fromSlope * da.aspect + toSlope * db.aspect,
    squareness:
      from * a.squareness + to * b.squareness + fromSlope * da.squareness + toSlope * db.squareness,
    lobeDepth:
      from * a.lobeDepth + to * b.lobeDepth + fromSlope * da.lobeDepth + toSlope * db.lobeDepth,
    twist: from * a.twist + to * b.twist + fromSlope * da.twist + toSlope * db.twist,
    fullness: from * a.fullness + to * b.fullness + fromSlope * da.fullness + toSlope * db.fullness,
  };
}

/** Cubic Hermite interpolation between the rows. */
function profileAt(around: RowsAround): Profile {
  const { width, t } = around;
  const to = t * t * (3 - 2 * t);
  const s = 1 - t;
  return blend(around, [1 - to, to, width * t * s * s, -width * t * t * s]);
}

function profileSlopeAt(around: RowsAround): Profile {
  const { width, t } = around;
  const to = (6 * t * (1 - t)) / width;
  return blend(around, [-to, to, (1 - t) * (1 - 3 * t), t * (3 * t - 2)]);
}

const rowOf = (around: RowsAround): Row => ({
  value: profileAt(around),
  slope: profileSlopeAt(around),
});

export const rowAt = (surface: Surface, distance: number): Row =>
  rowOf(rowsAround(surface, distance));

/** Point on the surface. `scale` resizes the row about its centre. */
export function pointAt(surface: Surface, distance: number, angle: number, scale = 1): Vec3 {
  return rowPoint(profileAt(rowsAround(surface, distance)), surface.lobes, angle, scale);
}

/** Point on a row. `scale` resizes it about its centre. */
export function rowPoint(row: RowProfile, lobes: number, angle: number, scale = 1): Vec3 {
  const outline: OutlineSample = { radius: 0, slope: 0, rate: 0 };
  sampleOutline(row, row, lobes, angle - row.twist, outline);
  const radius = scale * row.scale * outline.radius;
  return {
    x: row.x + radius * Math.cos(angle),
    y: row.y + radius * Math.sin(angle),
    z: row.z,
  };
}

/** Local geometry of the surface at a point; lengths are per radian and per mm of fabric distance. */
export interface Tangents {
  /** Along the row, by angle. */
  readonly along: Vec3;
  /** Along the meridian at constant angle, by fabric distance. */
  readonly across: Vec3;
}

export function tangentsAt(surface: Surface, distance: number, angle: number): Tangents {
  const { value, slope } = rowAt(surface, distance);
  const outline: OutlineSample = { radius: 0, slope: 0, rate: 0 };
  sampleOutline(value, slope, surface.lobes, angle - value.twist, outline);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const radius = value.scale * outline.radius;
  const turning = value.scale * outline.slope;
  const outward =
    slope.scale * outline.radius + value.scale * (outline.rate - slope.twist * outline.slope);
  return {
    along: { x: turning * cos - radius * sin, y: turning * sin + radius * cos, z: 0 },
    across: { x: slope.x + outward * cos, y: slope.y + outward * sin, z: slope.z },
  };
}

/** Millimetres of fabric, extra fullness included, per radian along the row. */
export function fabricPerRadian(surface: Surface, distance: number, angle: number): number {
  const value = profileAt(rowsAround(surface, distance));
  const fullness = 1 + value.fullness;
  if (surface.isRevolution) return value.radius * fullness;
  const outline: OutlineSample = { radius: 0, slope: 0, rate: 0 };
  sampleOutline(value, value, surface.lobes, angle - value.twist, outline);
  return value.scale * Math.hypot(outline.radius, outline.slope) * fullness;
}

/**
 * Follows a fabric column, which crosses every row at a right angle, from one fabric distance to
 * another in steps of at most `longestStep`, and returns the angle it arrives at.
 */
export function followColumn(
  surface: Surface,
  from: number,
  to: number,
  angle: number,
  longestStep: number,
): number {
  if (surface.isRevolution || from === to) return angle;
  const outline: OutlineSample = { radius: 0, slope: 0, rate: 0 };
  const drift = ({ value, slope }: Row, at: number) => {
    sampleOutline(value, slope, surface.lobes, at - value.twist, outline);
    const radius = value.scale * outline.radius;
    const turning = value.scale * outline.slope;
    const outward =
      slope.scale * outline.radius + value.scale * (outline.rate - slope.twist * outline.slope);
    const cos = Math.cos(at);
    const sin = Math.sin(at);
    const alongAcross =
      turning * (outward + slope.x * cos + slope.y * sin) +
      radius * (slope.y * cos - slope.x * sin);
    return -alongAcross / (turning * turning + radius * radius);
  };
  let position = angle;
  const { segments } = surface;
  // Columns turn at corners, and a step over one would lose its accuracy.
  for (const segment of to > from ? segments : segments.toReversed()) {
    const { from: start, to: end } = ends(segment);
    const within = (distance: number) => Math.min(end, Math.max(start, distance));
    const [first, last] = [within(from), within(to)];
    if (first === last) continue;
    // Fourth-order Runge-Kutta.
    const steps = Math.ceil(Math.abs(last - first) / longestStep);
    const step = (last - first) / steps;
    let row = rowOf(rowsIn(segment, first));
    for (let i = 0; i < steps; i++) {
      const middle = rowOf(rowsIn(segment, first + (i + 0.5) * step));
      const next = rowOf(rowsIn(segment, first + (i + 1) * step));
      const k1 = drift(row, position);
      const k2 = drift(middle, position + (step * k1) / 2);
      const k3 = drift(middle, position + (step * k2) / 2);
      const k4 = drift(next, position + step * k3);
      position += (step * (k1 + 2 * k2 + 2 * k3 + k4)) / 6;
      row = next;
    }
  }
  return position;
}
