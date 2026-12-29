import {
  type Course,
  layAhead,
  layLiveEdge,
  nextLap,
  startCourse,
  workOperation,
} from './course.ts';
import type { Design } from './design.ts';
import { type Diagnostic, diagnoseShaping, diagnoseSurface } from './diagnostics.ts';
import { meridianStitches } from './meridian.ts';
import { lastIndexAtOrBelow } from './numerics.ts';
import { MINIMUM_LIVE, type Pattern, type Stitch, type WorkedOperation } from './pattern.ts';
import { planShaping } from './shaping.ts';
import { buildSpiral, distanceAt, lastRowDistance, rowStitches, type Spiral } from './spiral.ts';
import { STITCHES, type StitchType } from './stitches.ts';
import { buildSurface, pointAt, type Row, type Surface } from './surface.ts';

export type Generation =
  | {
      readonly ok: true;
      readonly surface: Surface;
      readonly pattern: Pattern;
      readonly diagnostics: readonly Diagnostic[];
    }
  | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] };

/** Larger designs are refused, so that a slip in a size cannot exhaust memory. */
const MAXIMUM_STITCHES = 500_000;

/** Earlier turns that shaping keeps clear of. */
const RIDGE_TURNS = 3;

/** How crowded a place is with shaping of the turns before: about 1 right above some, 0 far away. */
function crowdingAt(shapedTurns: readonly number[], turn: number, perTurn: number): number {
  let crowding = 0;
  for (let lag = 1; lag <= RIDGE_TURNS && shapedTurns.length > 0; lag++) {
    const above = turn - lag;
    const i = lastIndexAtOrBelow(shapedTurns, above);
    const next = shapedTurns[Math.min(i + 1, shapedTurns.length - 1)];
    const gap = Math.min(Math.abs(above - shapedTurns[i]), Math.abs(next - above)) * perTurn;
    crowding += 1 / (lag * (1 + gap * gap));
  }
  return crowding;
}

/** Works the whole spiral. */
function work(spiral: Spiral, design: Design, stitch: StitchType, ringStitches: number): Course {
  const { ridgeAvoidance } = design.generation;
  const course = startCourse(spiral, ringStitches);
  const { turns, targets, leans } = course;
  const { surface, stitchWidth } = spiral;
  // A single row is only a ring.
  if (spiral.levelTurn < 1) return course;

  const shapedTurns: number[] = [];
  const middleTurn = (consumed: number, consumes: number) =>
    (turns[consumed] + turns[consumed + consumes]) / 2;
  const rules = {
    stitch,
    // Every stitch of lean calls for one stitch less, but no more than the row can spare. The same
    // holds for adding stitches, or a narrow row would be pushed to one side only.
    goal: (consumed: number) => {
      const spare = Math.max(0, targets[consumed] - MINIMUM_LIVE);
      return targets[consumed] - Math.min(spare, Math.max(-spare, leans[consumed]));
    },
    growth: (consumed: number) => {
      const fitting = (turn: number) =>
        Math.max(MINIMUM_LIVE, rowStitches(surface, distanceAt(spiral, turn), stitchWidth));
      const change = fitting(turns[consumed] + 1) - fitting(turns[consumed]);
      return Math.abs(change) < 1e-6 ? 0 : Math.sign(change);
    },
    minimumLive: MINIMUM_LIVE,
    shapingCost: (consumed: number, consumes: number) =>
      ridgeAvoidance === 0
        ? 0
        : ridgeAvoidance *
          crowdingAt(shapedTurns, middleTurn(consumed, consumes), targets[consumed]),
  };
  /** Works into stitches up to `until`, planned so that it suits what follows up to `horizon`. */
  const workUntil = (until: number, horizon: number) => {
    if (until <= course.consumed) return;
    const live = course.produced - course.consumed;
    for (const operation of planShaping(course.consumed, live, horizon, rules)) {
      if (course.consumed >= until) break;
      if (operation !== stitch.plain) {
        shapedTurns.push(middleTurn(course.consumed, operation.consumes));
      }
      workOperation(course, operation);
    }
  };
  while (course.lap.toTurn < spiral.levelTurn) {
    // The horizon is the whole live edge, one turn ahead. Half of it is planned again, so that
    // shaping put off past the horizon does not gather anywhere.
    const { from, to } = course.lap;
    for (const until of [Math.ceil((from + to) / 2), Math.ceil(to)]) {
      layAhead(course);
      workUntil(until, course.produced);
    }
    nextLap(course);
  }
  // The taper is worked into the turn before the edge levels off, so the last stitch to work into
  // is the one that ends nearest to that point.
  const { levelTurn } = spiral;
  let last = course.consumed;
  const isCloser = (a: number, b: number) =>
    Math.abs(turns[a] - levelTurn) < Math.abs(turns[b] - levelTurn);
  while (last < course.lap.to && isCloser(last + 1, last)) last++;
  workUntil(last, last);
  layLiveEdge(course);
  return course;
}

function describeStitches(
  spiral: Spiral,
  ringStitches: number,
  operations: readonly WorkedOperation[],
  { turns, offsets }: Course,
): Stitch[] {
  const { surface } = spiral;
  const stitches: Stitch[] = [];
  // The operation that works into the stitch, when the live edge starts with it.
  let above = 0;
  const add = (operation: number | null, parents: readonly number[]) => {
    const index = stitches.length;
    const isDone = ({ firstParent, consumes }: WorkedOperation) => firstParent + consumes <= index;
    while (above < operations.length - 1 && isDone(operations[above])) above++;
    const factor = operations.length === 0 ? 1 : operations[above].live / operations[above].target;
    const turn = (turns[index] + turns[index + 1]) / 2;
    const distance = distanceAt(spiral, turn);
    const angle = 2 * Math.PI * turn;
    const intended = pointAt(surface, distance, angle);
    const { x, y, z } = pointAt(surface, distance, angle, factor);
    const offset = {
      x: (offsets[index].x + offsets[index + 1].x) / 2,
      y: (offsets[index].y + offsets[index + 1].y) / 2,
    };
    const approximated = { x: x - offset.x, y: y - offset.y, z };
    stitches.push({ operation, parents, turn, distance, intended, approximated });
  };
  for (let i = 0; i < ringStitches; i++) add(null, []);
  operations.forEach(({ consumes, produces, firstParent }, index) => {
    const parents = Array.from({ length: consumes }, (_, i) => firstParent + i);
    for (let i = 0; i < produces; i++) add(index, parents);
  });
  return stitches;
}

/** Turns a design into a pattern. */
export const generate = (design: Design): Generation => generateWith(design, 1);

/** `resolution` multiplies the density of all numerical sampling. */
export function generateWith(design: Design, resolution: number): Generation {
  const tooLarge = (stitches: number): Generation => {
    const problem = {
      problem: 'too-many-stitches',
      stitches: Math.round(stitches),
      most: MAXIMUM_STITCHES,
    } as const;
    return { ok: false, diagnostics: [{ kind: 'invalid-geometry', ...problem }] };
  };
  // The meridian alone bounds what evaluating the surface takes.
  const alongMeridian = meridianStitches(design);
  if (alongMeridian > MAXIMUM_STITCHES) return tooLarge(alongMeridian);
  const built = buildSurface(design, resolution);
  if (!built.ok) {
    return {
      ok: false,
      diagnostics: built.problems.map((problem) => ({ kind: 'invalid-geometry', ...problem })),
    };
  }
  const { surface } = built;
  const { rowHeight } = design.gauge;
  const shortestMm = design.shape.end === 'closed' ? 2 * rowHeight : rowHeight;
  if (surface.length < shortestMm - 1e-9) {
    const { length: mm } = surface;
    const problem = { problem: 'shorter-than-a-row', mm, shortestMm } as const;
    return { ok: false, diagnostics: [{ kind: 'invalid-geometry', ...problem }] };
  }
  const stitches = fabricStitches(surface, design);
  if (stitches > MAXIMUM_STITCHES) return tooLarge(stitches);

  const spiral = buildSpiral(surface, design, resolution);
  const stitchType: StitchType = STITCHES[design.generation.stitch];
  const ringFit = Math.max(MINIMUM_LIVE, rowStitches(surface, rowHeight, design.gauge.stitchWidth));
  const ringStitches = design.generation.ringStitches ?? Math.round(ringFit);
  const course = work(spiral, design, stitchType, ringStitches);
  const operations = course.operations.map((operation) => ({
    ...operation,
    target: course.targets[operation.firstParent + operation.consumes],
  }));
  const pattern: Pattern = {
    stitchType,
    end: design.shape.end,
    ringStitches,
    operations,
    stitches: describeStitches(spiral, ringStitches, operations, course),
    taperStitches: operations.at(-1)?.live ?? ringStitches,
  };
  return {
    ok: true,
    surface,
    pattern,
    diagnostics: [
      ...diagnoseSurface(surface, design, lastRowDistance(surface, design)),
      ...diagnoseShaping(pattern, course, design, ringFit),
    ],
  };
}

/** Stitches that cover the surface, with at least the fewest that can be worked in every row. */
function fabricStitches({ segments }: Surface, { gauge }: Design): number {
  let stitches = 0;
  for (const { rows, distance } of segments) {
    const inRow = ({ value }: Row) =>
      Math.max(
        MINIMUM_LIVE,
        (2 * Math.PI * value.radius * (1 + value.fullness)) / gauge.stitchWidth,
      );
    for (let i = 1; i < rows.length; i++) {
      const height = (distance[i] - distance[i - 1]) / gauge.rowHeight;
      stitches += ((inRow(rows[i - 1]) + inRow(rows[i])) / 2) * height;
    }
  }
  return stitches;
}
