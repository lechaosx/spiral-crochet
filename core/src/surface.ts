import type { Design, DesignNode } from './design.ts';
import {
  type Curve,
  curveSpeed,
  layOutMeridian,
  type MeridianProblem,
  nodeRadius,
  sampleCurve,
} from './meridian.ts';
import {
  cumulativeIntegral,
  hermite,
  hermiteSlope,
  lastIndexAtOrBelow,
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

/** A row of the surface: its profile, and the derivatives of that by fabric distance. */
export interface Row {
  readonly value: Readonly<Profile>;
  readonly slope: Readonly<Profile>;
}

export interface TabulatedRow extends Row {
  /** Closest and widest spacing to the neighbouring rows around the row, relative to the average. */
  readonly closestSpacing: number;
  readonly widestSpacing: number;
}

interface SurfaceSegment {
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
  | MeridianProblem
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

const ATTRIBUTE_KEYS = [
  'aspect',
  'squareness',
  'lobeDepth',
  'twist',
  'x',
  'y',
  'fullness',
] as const satisfies readonly (keyof Attributes)[];

function perimeterWithRate(outline: Outline, rates: Outline, lobes: number, samples: number) {
  const perimeter = outlinePerimeter(outline, lobes, samples);
  const fastest = Math.max(
    Math.abs(rates.aspect),
    Math.abs(rates.squareness),
    Math.abs(rates.lobeDepth),
  );
  if (fastest === 0) return { perimeter, rate: 0 };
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
  readonly key: keyof Attributes;
  readonly from: number;
  readonly to: number;
  readonly fromSlope: number;
  readonly toSlope: number;
}

function buildSegment(
  curve: Curve,
  attributes: readonly KnotAttribute[],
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
  const isStraight = !varying.some(({ key }) => key === 'x' || key === 'y');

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
      isRoundThroughout && isStraight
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
  return { rows, distance: cumulativeIntegral(spacing, step).map((s) => start + s) };
}

const ends = ({ distance }: SurfaceSegment) => ({
  from: distance[0],
  to: distance[distance.length - 1],
});

/**
 * Evaluates the shape of a design. `resolution` multiplies the density of all sampling.
 */
export function buildSurface(design: Design, resolution = 1): SurfaceResult {
  const { shape, gauge } = design;
  const nodes = [shape.tip, ...shape.segments.map(({ to }) => to)];
  const nodeAttributes = nodes.map(attributesOf);
  const rowSamples =
    resolution * Math.max(...nodes.map(({ section }) => samplesFor(section, shape.lobes)));

  const build = (meridianLengths: readonly number[]) => {
    const { curves, problems } = layOutMeridian(design, meridianLengths);
    if (problems.length > 0) return { problems, segments: [] };
    const intervals = curves.map((curve) => {
      const size = curve.slice(1).reduce((sum, p, i) => {
        return sum + Math.hypot(p.r - curve[i].r, p.z - curve[i].z);
      }, 0);
      return Math.ceil(resolution * Math.max(32, (4 * size) / gauge.rowHeight));
    });
    const arcLengths = curves.map((curve, i) => {
      const speed = Float64Array.from({ length: intervals[i] + 1 }, (_, j) =>
        curveSpeed(curve, j / intervals[i]),
      );
      return cumulativeIntegral(speed, 1 / intervals[i])[intervals[i]];
    });
    const knots = [0];
    for (const arcLength of arcLengths) knots.push(knots[knots.length - 1] + arcLength);
    const knotSlopes = ATTRIBUTE_KEYS.map((key) =>
      monotoneSlopes(
        knots,
        nodeAttributes.map((attributes) => attributes[key]),
      ),
    );

    const segments: SurfaceSegment[] = [];
    curves.forEach((curve, i) => {
      const attributes = ATTRIBUTE_KEYS.map((key, k) => ({
        key,
        from: nodeAttributes[i][key],
        to: nodeAttributes[i + 1][key],
        fromSlope: knotSlopes[k][i],
        toSlope: knotSlopes[k][i + 1],
      }));
      const start = i === 0 ? 0 : ends(segments[i - 1]).to;
      segments.push(buildSegment(curve, attributes, start, shape.lobes, intervals[i], rowSamples));
    });
    return { problems, segments };
  };

  // Fabric length equals meridian length only on a surface of revolution. Elsewhere their ratio
  // depends on the layout, so a locked fabric length is reached by the secant method.
  let wanted = shape.segments.map(({ placement }) => placement.mm);
  let built = build(wanted);
  let previous: { wanted: readonly number[]; lengths: readonly number[] } | null = null;
  let unmet: SurfaceProblem[] = [];
  for (let round = 0; round < 30 && built.problems.length === 0; round++) {
    const lengths = built.segments.map((segment) => ends(segment).to - ends(segment).from);
    unmet = shape.segments.flatMap(({ placement }, segment) =>
      placement.kind === 'rise' || Math.abs(lengths[segment] - placement.mm) < 1e-7 * placement.mm
        ? []
        : [
            {
              problem: 'fabric-length-not-met',
              segment,
              mm: placement.mm,
              reachedMm: lengths[segment],
            },
          ],
    );
    if (unmet.length === 0) break;
    const next = shape.segments.map(({ placement }, i) => {
      const ratio = wanted[i] / lengths[i];
      const secant =
        previous === null
          ? ratio
          : (wanted[i] - previous.wanted[i]) / (lengths[i] - previous.lengths[i]);
      // Changes of neighbouring segments also change the length, which can spoil the secant.
      const slope = secant > ratio / 2 && secant < ratio * 2 ? secant : ratio;
      return wanted[i] + (placement.mm - lengths[i]) * slope;
    });
    previous = { wanted, lengths };
    wanted = next;
    built = build(wanted);
  }
  if (built.problems.length > 0) return { ok: false, problems: built.problems };
  if (unmet.length > 0) return { ok: false, problems: unmet };

  const problems: SurfaceProblem[] = [];
  built.segments.forEach(({ rows, distance }, segment) => {
    const radiusMm = rows.reduce((least, { value }) => Math.min(least, value.radius), 0);
    if (radiusMm < -1e-9) problems.push({ problem: 'negative-radius', segment, radiusMm });
    if (distance.some((d, i) => i > 0 && !(d > distance[i - 1]))) {
      problems.push({ problem: 'vanishing-segment', segment });
    }
  });
  nodes.slice(1, -1).forEach((node, i) => {
    const circumference = 2 * Math.PI * nodeRadius(node, gauge) * (1 + node.fullness);
    if (circumference < gauge.stitchWidth) problems.push({ problem: 'pinched', node: i + 1 });
  });
  if (problems.length > 0) return { ok: false, problems };

  const nodeDistances = [0, ...built.segments.map((segment) => ends(segment).to)];
  return {
    ok: true,
    surface: {
      segments: built.segments,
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

function rowsAround({ segments }: Surface, distance: number) {
  let index = segments.length - 1;
  while (index > 0 && segments[index].distance[0] > distance) index--;
  const { rows, distance: distances } = segments[index];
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

export function rowAt(surface: Surface, distance: number): Row {
  const around = rowsAround(surface, distance);
  return {
    value: profileAt(around),
    slope: profileSlopeAt(around),
  };
}

/** Point on the surface. `scale` resizes the row about its centre. */
export function pointAt(surface: Surface, distance: number, angle: number, scale = 1): Vec3 {
  const value = profileAt(rowsAround(surface, distance));
  const outline: OutlineSample = { radius: 0, slope: 0, rate: 0 };
  sampleOutline(value, value, surface.lobes, angle - value.twist, outline);
  const radius = scale * value.scale * outline.radius;
  return {
    x: value.x + radius * Math.cos(angle),
    y: value.y + radius * Math.sin(angle),
    z: value.z,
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
  // Fourth-order Runge-Kutta.
  const steps = Math.ceil(Math.abs(to - from) / longestStep);
  const step = (to - from) / steps;
  let position = angle;
  let row = rowAt(surface, from);
  for (let i = 0; i < steps; i++) {
    const middle = rowAt(surface, from + (i + 0.5) * step);
    const next = rowAt(surface, from + (i + 1) * step);
    const k1 = drift(row, position);
    const k2 = drift(middle, position + (step * k1) / 2);
    const k3 = drift(middle, position + (step * k2) / 2);
    const k4 = drift(next, position + step * k3);
    position += (step * (k1 + 2 * k2 + 2 * k3 + k4)) / 6;
    row = next;
  }
  return position;
}
