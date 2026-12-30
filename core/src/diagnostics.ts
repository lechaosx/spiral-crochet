import type { Course } from './course.ts';
import type { Design } from './design.ts';
import { BEND_ALONG_COLUMN, findContacts } from './layers.ts';
import { MINIMUM_LIVE, type Pattern } from './pattern.ts';
import { distanceAt } from './spiral.ts';
import { OPERATIONS, type Operation } from './stitches.ts';
import { rowAt, type Surface, type SurfaceProblem, tangentsAt, type Vec3 } from './surface.ts';

/** Part of the fabric, by fabric distance from the tip in mm, and where the effect is strongest. */
export interface Region {
  readonly from: number;
  readonly to: number;
  readonly peak: number;
}

export type Diagnostic =
  /** No pattern can be generated. */
  | ({ readonly kind: 'invalid-geometry' } & (
      | SurfaceProblem
      | { readonly problem: 'shorter-than-a-row'; readonly mm: number; readonly shortestMm: number }
      | {
          readonly problem: 'too-many-stitches';
          readonly stitches: number;
          readonly most: number;
        }
    ))
  /** The surface changes size faster than the operations can follow. */
  | {
      /**
       * The stitch count is off although it could have been met: matching it would have put shaping
       * in the wrong place around the row, or too close to that of the turns before.
       */
      readonly kind: 'count-given-up';
      readonly region: Region;
      readonly operations: { readonly from: number; readonly to: number };
      readonly live: number;
      readonly fitting: number;
      /** What the difference amounts to in the radius of the row. */
      readonly radiusMm: number;
    }
  | {
      readonly kind: 'shaping-too-fast';
      readonly region: Region;
      readonly operations: { readonly from: number; readonly to: number };
      readonly direction: 'increase' | 'decrease';
      /**
       * Stitches that fit one row on over those that fit here, where the surface asks for the most.
       * Shaping can fall behind before this passes `possibleRatio`, because a row that has already
       * shrunk leaves fewer stitches to decrease in.
       */
      readonly requiredRatio: number;
      /** New stitches per stitch worked into, with the strongest operation. */
      readonly possibleRatio: number;
      /** Largest difference between the live stitches and those the surface asks for. */
      readonly stitches: number;
      /** What that difference amounts to in the radius of the row. */
      readonly radiusMm: number;
    }
  /**
   * Shaping cannot be placed where the shape needs it, so the fabric stays straighter than drawn or
   * its outline rounder.
   */
  | {
      readonly kind: 'misplaced-shaping';
      readonly region: Region;
      /** How far stitches are pushed off their fabric columns, in stitches. */
      readonly stitches: number;
      /** How far that moves the centre of a row. */
      readonly offCentreMm: number;
    }
  /** The work to go on from is not a sequence of operations that can be made. */
  | {
      readonly kind: 'invalid-work';
      /** The first step that cannot be; null if it is not a matter of a step. */
      readonly step: number | null;
    }
  /** A node is so close to where a piece was planned again that its size cannot be met. */
  | {
      readonly kind: 'size-missed';
      readonly node: number;
      /** How much longer than drawn the edge is when it passes the node. */
      readonly circumferenceMm: number;
    }
  /** What the rest of a piece cannot make up for by its end. */
  | {
      readonly kind: 'left-over';
      /** How much longer than drawn the piece ends up. */
      readonly lengthMm: number;
      /** Live stitches at the end beyond those that fit. */
      readonly stitches: number;
    }
  /** The shape starts with an opening, which the magic ring pulls closed. */
  | {
      readonly kind: 'open-start';
      readonly node: 0;
      /** Stitches that fit around the first row. */
      readonly stitches: number;
      /** Stitches up to which the ring closes flat. */
      readonly flatStitches: number;
    }
  /** A row too short to be worked in a spiral. */
  | {
      readonly kind: 'too-narrow';
      readonly region: Region;
      readonly stitches: number;
      readonly minimum: number;
    }
  /** Fullness makes rows grow faster than flat fabric can, so the edge waves. */
  | {
      readonly kind: 'ruffle';
      readonly region: Region;
      readonly stitchesPerTurn: number;
      readonly flatStitchesPerTurn: number;
    }
  /** Rows would have to be closer together or further apart on one side than on another. */
  | {
      readonly kind: 'row-stretch';
      readonly region: Region;
      /** Row spacing over the row height, at its smallest and largest around the row. */
      readonly closest: number;
      readonly widest: number;
      readonly tolerance: number;
    }
  /** A smooth bend with a smaller radius than the fabric is thick. */
  | {
      readonly kind: 'tight-curvature';
      readonly region: Region;
      readonly direction: 'along-row' | 'along-column';
      readonly radiusMm: number;
      readonly thicknessMm: number;
    }
  /** An edge at a node, which fabric with a thickness can only round off. */
  | {
      readonly kind: 'crease';
      readonly node: number;
      readonly distance: number;
      readonly degrees: number;
    }
  /** Two layers of fabric are drawn with less room between them than they take. */
  | {
      readonly kind: 'layers-touch';
      /** Where each of them is closest to the other. */
      readonly distances: readonly [number, number];
      /** Between the middles of the two layers there. */
      readonly gapMm: number;
      readonly thicknessMm: number;
    }
  | { readonly kind: 'self-intersection'; readonly distances: readonly [number, number] };

/**
 * Relative deviation of row spacing from the row height that fabric is assumed to absorb. A working
 * assumption, not a measurement.
 */
export const ROW_STRETCH_TOLERANCE = 0.15;

/** Deviation of the stitch count, in stitches, up to which it is a matter of placing whole stitches. */
const NOTABLE_DEVIATION = 1.5;

/**
 * Lean of the columns, in stitches, and offset of a row, in stitch widths, beyond which misplaced
 * shaping is reported. Whole stitches leave somewhat less than this on shapes that can be made.
 */
const LEAN_LIMIT = 5;
const OFFSET_LIMIT = 2;

/**
 * Splits samples into runs with a positive `excess` and locates the largest one in each. Gaps
 * shorter than `bridge`, in mm, do not end a run.
 */
function findRegions<T extends { readonly distance: number }>(
  samples: readonly T[],
  excess: (sample: T) => number,
  bridge = 0,
): { region: Region; peak: T }[] {
  const found: { region: Region; peak: T }[] = [];
  let open: { from: number; to: number; peak: T } | null = null;
  const close = () => {
    if (open === null) return;
    const { from, to, peak } = open;
    found.push({ region: { from, to, peak: peak.distance }, peak });
    open = null;
  };
  for (const sample of samples) {
    if (!(excess(sample) > 0)) {
      if (open !== null && sample.distance - open.to >= bridge) close();
    } else if (open === null) {
      open = { from: sample.distance, to: sample.distance, peak: sample };
    } else {
      open.to = sample.distance;
      if (excess(sample) > excess(open.peak)) open.peak = sample;
    }
  }
  close();
  return found;
}

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const combine = (a: Vec3, b: Vec3, factor: number): Vec3 => ({
  x: a.x + factor * b.x,
  y: a.y + factor * b.y,
  z: a.z + factor * b.z,
});

function normalAt(surface: Surface, distance: number, angle: number): Vec3 {
  const { along: a, across: b } = tangentsAt(surface, distance, angle);
  const n = { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
  const size = Math.sqrt(dot(n, n));
  return { x: n.x / size, y: n.y / size, z: n.z / size };
}

/** Normal curvatures along the row and along the column, from the turning of the normal. */
function curvaturesAt(surface: Surface, distance: number, angle: number, step: number) {
  const { along, across } = tangentsAt(surface, distance, angle);
  const drift = -dot(along, across) / dot(along, along);
  const column = combine(across, along, drift);
  const angleStep = step / Math.sqrt(dot(along, along));
  const turning = (byDistance: number, byAngle: number, direction: Vec3) => {
    const ahead = normalAt(surface, distance + byDistance, angle + byAngle);
    const behind = normalAt(surface, distance - byDistance, angle - byAngle);
    return Math.abs(dot(combine(ahead, behind, -1), direction)) / 2;
  };
  return {
    row: turning(0, angleStep, along) / (angleStep * dot(along, along)),
    column: turning(step, step * drift, column) / (step * dot(column, column)),
  };
}

interface RowSample {
  readonly distance: number;
  readonly fullness: number;
  readonly circumference: number;
  /** Growth of the circumference per unit of fabric distance, without and with fullness. */
  readonly surfaceGrowth: number;
  readonly fabricGrowth: number;
  readonly closest: number;
  readonly widest: number;
}

function tabulateRows(surface: Surface, first: number, last: number): RowSample[] {
  return surface.segments.flatMap(({ rows, distance }) =>
    rows
      .map(({ value, slope, closestSpacing, widestSpacing }, i): RowSample => {
        const surfaceGrowth = 2 * Math.PI * slope.radius;
        return {
          distance: distance[i],
          fullness: value.fullness,
          circumference: 2 * Math.PI * value.radius,
          surfaceGrowth,
          fabricGrowth:
            surfaceGrowth * (1 + value.fullness) + 2 * Math.PI * value.radius * slope.fullness,
          closest: closestSpacing,
          widest: widestSpacing,
        };
      })
      .filter((row) => row.distance >= first - 1e-9 && row.distance <= last + 1e-9),
  );
}

function diagnoseCurvature(
  surface: Surface,
  { gauge }: Design,
  first: number,
  last: number,
): Diagnostic[] {
  const step = gauge.rowHeight / 500;
  const angles = surface.isRevolution ? 1 : 48;
  const samples = surface.segments.flatMap(({ distance }) => {
    const from = Math.max(first, distance[0]) + 2 * step;
    const to = Math.min(last, distance[distance.length - 1]) - 2 * step;
    if (to <= from) return [];
    const count = Math.max(8, Math.ceil((2 * (to - from)) / gauge.rowHeight));
    return Array.from({ length: count + 1 }, (_, i) => {
      const at = from + ((to - from) * i) / count;
      let row = 0;
      let column = 0;
      for (let k = 0; k < angles; k++) {
        const found = curvaturesAt(surface, at, (2 * Math.PI * k) / angles, step);
        row = Math.max(row, found.row);
        column = Math.max(column, found.column);
      }
      return { distance: at, row, column };
    });
  });
  const limit = 1 / gauge.thickness;
  return (['row', 'column'] as const).flatMap((direction) =>
    findRegions(samples, (sample) => sample[direction] - limit).map(
      ({ region, peak }): Diagnostic => ({
        kind: 'tight-curvature',
        region,
        direction: `along-${direction}`,
        radiusMm: 1 / peak[direction],
        thicknessMm: gauge.thickness,
      }),
    ),
  );
}

function diagnoseCreases({ segments, nodeDistances }: Surface): Diagnostic[] {
  return segments.slice(1).flatMap((after, i): Diagnostic[] => {
    const from = segments[i].rows[segments[i].rows.length - 1].slope;
    const to = after.rows[0].slope;
    const sine = from.radius * to.z - from.z * to.radius;
    const cosine = from.radius * to.radius + from.z * to.z;
    const degrees = (Math.abs(Math.atan2(sine, cosine)) * 180) / Math.PI;
    return degrees > 1
      ? [{ kind: 'crease', node: i + 1, distance: nodeDistances[i + 1], degrees }]
      : [];
  });
}

type Crossing = Extract<Diagnostic, { kind: 'self-intersection' }>;

/** Crossings of the meridian with itself, on a polyline through at most a few hundred points. */
function meridianCrossings({ segments }: Surface): Crossing[] {
  const rows = segments.flatMap(({ rows, distance }, segment) =>
    rows
      .map(({ value }, i) => ({ distance: distance[i], r: value.radius, z: value.z }))
      .slice(segment === 0 ? 0 : 1),
  );
  const stride = Math.ceil(rows.length / 400);
  const points = rows.filter((_, i) => i % stride === 0 || i === rows.length - 1);
  type Point = (typeof points)[number];
  const side = (a: Point, b: Point, p: Point) =>
    (b.r - a.r) * (p.z - a.z) - (b.z - a.z) * (p.r - a.r);
  /** Distance at which the piece from `a` to `b` crosses the line through `c` and `d`. */
  const crossing = (a: Point, b: Point, c: Point, d: Point): number | null => {
    const [from, to] = [side(c, d, a), side(c, d, b)];
    // An end on the line counts for one side, so that a crossing through a vertex is found once.
    if (from > 0 === to > 0) return null;
    return a.distance + ((b.distance - a.distance) * from) / (from - to);
  };
  const found: Crossing[] = [];
  const folds: (readonly [Point, Point])[] = [];
  /** Whether all points are on the line through `a` and `b`, but for rounding. */
  const areAlong = ([a, b]: readonly [Point, Point], others: readonly Point[]) => {
    const tolerance = 1e-6 * Math.hypot(b.r - a.r, b.z - a.z);
    return others.every((point) => Math.abs(side(a, b, point)) < tolerance);
  };
  const areApart = (a: number, b: number, c: number, d: number) =>
    Math.max(a, b) < Math.min(c, d) || Math.max(c, d) < Math.min(a, b);
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i];
    const b = points[i + 1];
    for (let j = i + 2; j + 1 < points.length; j++) {
      const c = points[j];
      const d = points[j + 1];
      if (areApart(a.z, b.z, c.z, d.z) || areApart(a.r, b.r, c.r, d.r)) continue;
      const first = crossing(a, b, c, d);
      const second = crossing(c, d, a, b);
      if (first === null || second === null) continue;
      if (areAlong([a, b], points.slice(i + 2, j + 1))) {
        // Where the side runs back along a line, rounding makes it cross itself again and again.
        if (folds.some((fold) => areAlong(fold, [a, b]))) continue;
        folds.push([a, b]);
      }
      found.push({ kind: 'self-intersection', distances: [first, second] });
    }
  }
  return found;
}

/**
 * Layers that touch or cross. The meridian shows exactly where a surface of revolution crosses
 * itself. On other shapes it ignores the outline and sideways shifts, and only counts for loops too
 * small to be told from a bend.
 */
function diagnoseLayers(surface: Surface, { gauge: { thickness } }: Design): Diagnostic[] {
  const contacts = findContacts(surface, thickness);
  const crossings = meridianCrossings(surface).filter(
    ({ distances: [from, to] }) =>
      surface.isRevolution || to - from <= BEND_ALONG_COLUMN * thickness,
  );
  const isAt = (distance: number, { from, to }: { from: number; to: number }) =>
    distance >= from - 2 * thickness && distance <= to + 2 * thickness;
  const others = contacts.filter(
    ({ ranges }) =>
      !crossings.some(({ distances }) => distances.every((at, side) => isAt(at, ranges[side]))),
  );
  return [
    ...crossings,
    ...others.map(
      ({ distances, gapMm }): Diagnostic =>
        gapMm === 0
          ? { kind: 'self-intersection', distances }
          : { kind: 'layers-touch', distances, gapMm, thicknessMm: thickness },
    ),
  ];
}

/**
 * A ring closes flat while its edge is no longer than a circle one row in radius. Fullness is left
 * out, since its stitches wave around the ring instead of holding it open.
 */
function diagnoseStart(surface: Surface, { gauge }: Design): Diagnostic[] {
  const { stitchWidth, rowHeight } = gauge;
  const around = (distance: number) =>
    (2 * Math.PI * rowAt(surface, distance).value.radius) / stitchWidth;
  const stitches = around(rowHeight);
  const flatStitches = (2 * Math.PI * rowHeight) / stitchWidth;
  // What the fewest stitches fit around is closed.
  const isDrawnOpen = Math.round(around(0)) > MINIMUM_LIVE;
  return isDrawnOpen && stitches > flatStitches + NOTABLE_DEVIATION
    ? [{ kind: 'open-start', node: 0, stitches, flatStitches }]
    : [];
}

/** Checks the intended surface up to the last row. */
export function diagnoseSurface(surface: Surface, design: Design, last: number): Diagnostic[] {
  const { stitchWidth, rowHeight } = design.gauge;
  const rows = tabulateRows(surface, rowHeight, last);
  const perTurn = rowHeight / stitchWidth;
  const stitches = (row: RowSample) => (row.circumference * (1 + row.fullness)) / stitchWidth;
  // Rows of a surface without fullness grow as fast as the surface needs, however fast that is.
  const flatGrowth = (row: RowSample) => Math.max(2 * Math.PI, row.surfaceGrowth);
  const stretch = (row: RowSample) => Math.max(1 - row.closest, row.widest - 1);

  return [
    ...diagnoseStart(surface, design),
    // Less than half a stitch short still rounds to the minimum.
    ...findRegions(rows, (row) => MINIMUM_LIVE - 0.5 - stitches(row)).map(
      ({ region, peak }): Diagnostic => ({
        kind: 'too-narrow',
        region,
        stitches: stitches(peak),
        minimum: MINIMUM_LIVE,
      }),
    ),
    ...findRegions(rows, (row) => row.fabricGrowth - flatGrowth(row) * (1 + 1e-6)).map(
      ({ region, peak }): Diagnostic => ({
        kind: 'ruffle',
        region,
        stitchesPerTurn: peak.fabricGrowth * perTurn,
        flatStitchesPerTurn: flatGrowth(peak) * perTurn,
      }),
    ),
    ...findRegions(rows, (row) => stretch(row) - ROW_STRETCH_TOLERANCE).map(
      ({ region, peak }): Diagnostic => ({
        kind: 'row-stretch',
        region,
        closest: peak.closest,
        widest: peak.widest,
        tolerance: ROW_STRETCH_TOLERANCE,
      }),
    ),
    ...diagnoseCurvature(surface, design, rowHeight, last),
    ...diagnoseCreases(surface),
    ...diagnoseLayers(surface, design),
  ];
}

function diagnosePlacement({ spiral, turns, leans, offsets }: Course): Diagnostic[] {
  const { stitchWidth } = spiral;
  const laps: { distance: number; stitches: number; offCentreMm: number }[] = [];
  leans.forEach((lean, i) => {
    const row = Math.floor(turns[i]);
    laps[row] ??= { distance: distanceAt(spiral, row + 0.5), stitches: 0, offCentreMm: 0 };
    laps[row].stitches = Math.max(laps[row].stitches, Math.abs(lean));
    laps[row].offCentreMm = Math.max(laps[row].offCentreMm, Math.hypot(offsets[i].x, offsets[i].y));
  });
  return findRegions(
    laps,
    ({ stitches, offCentreMm }) =>
      Math.max(stitches / LEAN_LIMIT, offCentreMm / (OFFSET_LIMIT * stitchWidth)) - 1,
    1.5 * spiral.rowHeight,
  ).map(({ region, peak: { stitches, offCentreMm } }) => ({
    kind: 'misplaced-shaping',
    region,
    stitches,
    offCentreMm,
  }));
}

/** Checks how well the operations from the given one on follow the surface. */
export function diagnoseShaping(
  { operations }: Pattern,
  course: Course,
  design: Design,
  first = 0,
): Diagnostic[] {
  const { spiral, turns, fitted, targets } = course;
  const found: Diagnostic[] = diagnosePlacement(course);
  // An entry that corrects the count works into no stitch or adds none.
  const isWork = ({ consumes, produces }: Operation) => consumes > 0 && produces > 0;
  const judged = operations.map((operation, index) => ({ ...operation, index })).slice(first);
  const states = judged.filter(isWork).map(({ firstParent, consumes, live, target, index }) => {
    const boundary = firstParent + consumes;
    const oneRowOn = (parent: number) => fitted[parent] + targets[parent];
    return {
      operation: index,
      live,
      distance: distanceAt(spiral, turns[boundary] + 0.5),
      missing: target - live,
      // What each of the stitches there has to become. It exceeds the ratio of the surface where
      // stitches were already missing or in excess.
      due: 1 + (targets[boundary] - targets[firstParent]) / consumes,
      // Where columns run together, following them numerically can make them cross slightly.
      ratio: Math.max(
        0,
        (oneRowOn(boundary) - oneRowOn(firstParent)) / (fitted[boundary] - fitted[firstParent]),
      ),
    };
  });
  const possible = OPERATIONS.map((o) => o.produces / o.consumes);
  const [strongestDecrease, strongestIncrease] = [Math.min(...possible), Math.max(...possible)];
  // The same corner comes up again a row later.
  const regions = findRegions(
    states,
    ({ missing }) => Math.abs(missing) - NOTABLE_DEVIATION,
    1.5 * design.gauge.rowHeight,
  );
  for (const { region, peak } of regions) {
    const inside = states.filter((s) => s.distance >= region.from && s.distance <= region.to);
    const isIncrease = peak.missing > 0;
    const extreme = (values: readonly number[]) =>
      isIncrease ? Math.max(...values) : Math.min(...values);
    const possibleRatio = isIncrease ? strongestIncrease : strongestDecrease;
    const due = extreme(inside.map((state) => state.due));
    const { fullness } = rowAt(spiral.surface, region.peak).value;
    const radiusMm =
      (Math.abs(peak.missing) * design.gauge.stitchWidth) / (2 * Math.PI * (1 + fullness));
    const at = {
      region,
      operations: { from: inside[0].operation, to: inside[inside.length - 1].operation },
      radiusMm,
    };
    if (isIncrease ? due > possibleRatio : due < possibleRatio) {
      found.push({
        kind: 'shaping-too-fast',
        ...at,
        direction: isIncrease ? 'increase' : 'decrease',
        requiredRatio: extreme(inside.map(({ ratio }) => ratio)),
        possibleRatio,
        stitches: Math.abs(peak.missing),
      });
    } else {
      found.push({
        kind: 'count-given-up',
        ...at,
        live: peak.live,
        fitting: peak.live + peak.missing,
      });
    }
  }
  return found;
}
