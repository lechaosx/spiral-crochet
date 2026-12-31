import {
  type Course,
  lastToWorkInto,
  layAhead,
  layLiveEdge,
  startCourse,
  workLap,
  workOperation,
} from './course.ts';
import type { Design } from './design.ts';
import { type Diagnostic, diagnoseShaping, diagnoseSurface } from './diagnostics.ts';
import { largestLean } from './measures.ts';
import { meridianStitches } from './meridian.ts';
import { lastIndexAtOrBelow } from './numerics.ts';
import {
  MINIMUM_LIVE,
  type Pattern,
  type Start,
  type Stitch,
  type WorkedOperation,
} from './pattern.ts';
import { workEvenRounds } from './rounds.ts';
import { planShaping } from './shaping.ts';
import {
  buildSpiral,
  distanceAt,
  evenPath,
  lastRowDistance,
  type Path,
  rowStitches,
  type Spiral,
} from './spiral.ts';
import { PLAIN } from './stitches.ts';
import { buildSurface, pointAt, type Row, rowAt, type Surface } from './surface.ts';

export type Generation =
  | {
      readonly ok: true;
      readonly surface: Surface;
      /** Where on the shape the working edge is, by the turns that `Stitch.turn` counts. */
      readonly path: Path;
      readonly pattern: Pattern;
      /**
       * The furthest that shaping pushes a stitch along its row, away from where the drawn shape has
       * it, in stitches. None on surfaces of revolution.
       */
      readonly lean: number;
      readonly diagnostics: readonly Diagnostic[];
    }
  | { readonly ok: false; readonly diagnostics: readonly Diagnostic[] };

/** Larger designs are refused, so that a slip in a size cannot exhaust memory. */
export const MAXIMUM_STITCHES = 500_000;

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

/**
 * Works a course on to the end, in the way of the design. `surplus` is the number of live stitches
 * wanted at a turn beyond those that fit there.
 */
export function workOn(
  course: Course,
  design: Design,
  surplus: (turn: number) => number = () => 0,
): void {
  // A single row is only a ring.
  if (course.spiral.levelTurn < 1) return;
  if (design.generation.method === 'even-rounds') workEvenRounds(course, surplus);
  else workStitchByStitch(course, design, surplus);
  layLiveEdge(course);
}

function workStitchByStitch(
  course: Course,
  { generation: { ridgeAvoidance } }: Design,
  surplus: (turn: number) => number,
): void {
  const { spiral, turns, targets, leans } = course;
  const { surface, stitchWidth } = spiral;
  const middleTurn = (consumed: number, consumes: number) =>
    (turns[consumed] + turns[consumed + consumes]) / 2;
  layAhead(course);
  const shapedTurns = course.operations
    .filter(({ consumes, produces }) => consumes !== produces)
    .map(({ firstParent, consumes }) => middleTurn(firstParent, consumes));
  const rules = {
    // Every stitch of lean calls for one stitch less, but no more than the row can spare. The same
    // holds for adding stitches, or a narrow row would be pushed to one side only.
    goal: (consumed: number) => {
      const wanted = targets[consumed] + surplus(turns[consumed]);
      const spare = Math.max(0, wanted - MINIMUM_LIVE);
      return wanted - Math.min(spare, Math.max(-spare, leans[consumed]));
    },
    growth: (consumed: number) => {
      const fitting = (turn: number) =>
        Math.max(MINIMUM_LIVE, rowStitches(surface, distanceAt(spiral, turn), stitchWidth)) +
        surplus(turn);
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
      if (operation !== PLAIN) {
        shapedTurns.push(middleTurn(course.consumed, operation.consumes));
      }
      workOperation(course, operation);
    }
  };
  while (course.lap.toTurn < spiral.levelTurn) {
    // The horizon is the whole live edge, one turn ahead. Half of it is planned again, so that
    // shaping put off past the horizon does not gather anywhere.
    workLap(course, (until) => workUntil(until, course.produced));
  }
  const last = lastToWorkInto(course);
  workUntil(last, last);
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
    const { live, target } = operations[above] ?? { live: ringStitches, target: ringStitches };
    const turn = (turns[index] + turns[index + 1]) / 2;
    const distance = distanceAt(spiral, turn);
    const angle = 2 * Math.PI * turn;
    const intended = pointAt(surface, distance, angle);
    const { x, y, z } = pointAt(surface, distance, angle, live / target);
    const offset = {
      x: (offsets[index].x + offsets[index + 1].x) / 2,
      y: (offsets[index].y + offsets[index + 1].y) / 2,
    };
    const approximated = { x: x - offset.x, y: y - offset.y, z };
    stitches.push({ operation, parents, turn, distance, intended, approximated, live, target });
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
  const { rowHeight, stitchWidth } = design.gauge;
  const shortestMm = design.shape.end === 'closed' ? 2 * rowHeight : rowHeight;
  if (surface.length < shortestMm - 1e-9) {
    const { length: mm } = surface;
    const problem = { problem: 'shorter-than-a-row', mm, shortestMm } as const;
    return { ok: false, diagnostics: [{ kind: 'invalid-geometry', ...problem }] };
  }
  const stitches = fabricStitches(surface, design);
  if (stitches > MAXIMUM_STITCHES) return tooLarge(stitches);

  const path = evenPath(surface, design);
  const start = startOf(surface, design);
  // The stitches of a magic ring are as many as fit around their top. Between a chain and the top of
  // the first round the count cannot change, so it suits the size halfway up.
  const fitting = rowStitches(surface, start === 'chain' ? rowHeight / 2 : rowHeight, stitchWidth);
  const course = startCourse(
    buildSpiral(surface, design, path, resolution),
    Math.max(MINIMUM_LIVE, Math.round(fitting)),
  );
  workOn(course, design);
  const pattern = describePattern(course, design, start);
  return {
    ok: true,
    surface,
    path,
    pattern,
    lean: largestLean(course),
    diagnostics: [
      ...diagnoseSurface(surface, design, lastRowDistance(surface, design)),
      ...diagnoseShaping(pattern, course, design),
    ],
  };
}

/**
 * An opening up to one row in radius is worked as a magic ring: the stitches of one that is pulled
 * closed lie flat around the centre and reach that far. A wider one would be lost, so it is left open
 * by a chain. That is also when a flat shape can go on from a chain: with fewer chains, doubling
 * every stitch of the first round would not be enough for the second.
 */
function startOf(surface: Surface, { gauge }: Design): Start {
  const isWide = rowAt(surface, 0).value.radius > gauge.rowHeight;
  return isWide && Math.round(rowStitches(surface, 0, gauge.stitchWidth)) >= MINIMUM_LIVE
    ? 'chain'
    : 'magic-ring';
}

export function describePattern(course: Course, { shape }: Design, start: Start): Pattern {
  const ringStitches = course.ringStitches;
  const operations = course.operations.map((operation) => ({
    ...operation,
    target: course.targets[operation.firstParent + operation.consumes],
  }));
  return {
    start,
    end: shape.end,
    ringStitches,
    operations,
    stitches: describeStitches(course.spiral, ringStitches, operations, course),
    taperStitches: operations.at(-1)?.live ?? ringStitches,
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
