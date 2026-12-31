import { type Course, layLiveEdge, startCourse, workLap, workOperation } from './course.ts';
import type { Design } from './design.ts';
import { type Diagnostic, diagnoseShaping, diagnoseSurface } from './diagnostics.ts';
import type { Estimate, LearnedGauge } from './gauge.ts';
import { describePattern, type Generation, generate, workOn } from './generate.ts';
import { largestLean } from './measures.ts';
import { interpolate } from './numerics.ts';
import { MINIMUM_LIVE, type Start, type WorkedOperation } from './pattern.ts';
import { RECOUNT, type Worked } from './progress.ts';
import { buildSpiral, fittingAt, lastRowDistance, type Path, type Spiral } from './spiral.ts';
import { OPERATIONS, type Operation } from './stitches.ts';
import { buildSurface, rowAt, type Surface } from './surface.ts';

type Generated = Extract<Generation, { ok: true }>;

/**
 * What working out a deviation may add to the slope of the fabric: the change of its radius over the
 * length of fabric that it takes. A choice, not a measurement.
 */
const GENTLE_SLOPE = 0.2;

/** Most turns to wait for the shape to grow or shrink to the live stitches by itself. */
const LONGEST_WAIT = 10;

/** The largest part by which anything is made shorter or longer than drawn to make up for a length. */
const MOST_STRETCH = 0.25;

type Refused = Extract<Generation, { ok: false }>;

const refuse = (step: number | null): Refused => ({
  ok: false,
  diagnostics: [{ kind: 'invalid-work', step }],
});

/** The operations that were worked, unless something in the record is impossible. */
export function operationsOf({ ringStitches, steps, path: { turns, distances } }: Worked) {
  const isPathSound =
    turns.length > 0 &&
    turns.length === distances.length &&
    turns.every((turn, i) => i === 0 || turn > turns[i - 1]);
  if (!isPathSound || !(ringStitches >= MINIMUM_LIVE)) return refuse(null);
  const operations: Operation[] = [];
  let live = ringStitches;
  for (const [index, step] of steps.entries()) {
    if ('liveStitches' in step) {
      const change = step.liveStitches - live;
      const [consumes, produces] = [Math.max(0, -change), Math.max(0, change)];
      operations.push({ code: RECOUNT, consumes, produces });
      live = step.liveStitches;
    } else {
      const operation = OPERATIONS.find(({ code }) => code === step.code);
      if (operation === undefined) return refuse(index);
      for (let i = 0; i < step.times; i++) {
        operations.push(operation);
        live += operation.produces - operation.consumes;
        if (live < MINIMUM_LIVE) break;
      }
    }
    if (!(live >= MINIMUM_LIVE)) return refuse(index);
  }
  return { ok: true, operations } as const;
}

/**
 * The way of the working edge along the shape: as it was up to where it is, and from there on row by
 * row. If the finished rows are longer or shorter than the shape up to there, the rest makes up for
 * it, spread over all of it and mostly where the shape hardly changes from row to row.
 */
function resumePath(surface: Surface, design: Design, { path }: Worked): Path {
  const { rowHeight } = design.gauge;
  const last = lastRowDistance(surface, design);
  const isDone = path.distances.findIndex((distance) => distance > last - 1e-6);
  const kept = isDone < 0 ? path.turns.length : isDone + 1;
  const turns = path.turns.slice(0, kept);
  const distances = path.distances.slice(0, kept);
  if (isDone >= 0) return { turns, distances };

  const reached = distances[distances.length - 1];
  const edges = [
    reached,
    ...surface.nodeDistances.filter((d) => d > reached + 1e-6 && d < last),
    last,
  ];
  const finished = rowHeight * (turns[turns.length - 1] + 0.5);
  const isTooLong = finished > reached;
  const steps = edges.slice(1).flatMap((to, i) => {
    const count = Math.ceil((4 * (to - edges[i])) / rowHeight);
    const size = (to - edges[i]) / count;
    return Array.from({ length: count }, (_, k) => {
      const { value, slope } = rowAt(surface, edges[i] + (k + 0.5) * size);
      const turning = Math.abs(slope.twist) + Math.abs(slope.aspect) + Math.abs(slope.lobeDepth);
      const change =
        Math.abs(slope.radius) +
        Math.hypot(slope.x, slope.y) +
        value.radius * (turning + Math.abs(slope.squareness) + Math.abs(slope.fullness));
      const tolerance = Math.min(1, GENTLE_SLOPE / change);
      // Shorter fabric is steeper, and flat fabric cannot get any steeper.
      const steepest = (1 - Math.abs(slope.radius)) / MOST_STRETCH;
      return { size, give: isTooLong ? Math.max(0, Math.min(tolerance, steepest)) : tolerance };
    });
  });
  const give = steps.reduce((sum, step) => sum + step.size * step.give, 0);
  const share = give === 0 ? 0 : (reached - finished) / give;
  const stretch = Math.max(-MOST_STRETCH, Math.min(MOST_STRETCH, share));
  for (const step of steps) {
    turns.push(turns[turns.length - 1] + (step.size * (1 + stretch * step.give)) / rowHeight);
    distances.push(distances[distances.length - 1] + step.size);
  }
  return { turns, distances };
}

/**
 * The turns in which a surplus of live stitches goes: few, but gently, and without shaping against
 * the shape if that grows or shrinks to the live count soon.
 */
function blendTurnsFor(spiral: Spiral, from: number, surplus: number): number {
  if (surplus === 0) return 0;
  const { stitchWidth, rowHeight } = spiral;
  const gentle = (Math.abs(surplus) * stitchWidth) / (2 * Math.PI * rowHeight * GENTLE_SLOPE);
  const shortest = Math.max(1, gentle);
  const fitting = fittingAt(spiral, from);
  for (let turns = shortest; turns <= LONGEST_WAIT; turns += 0.25) {
    const grown = (fittingAt(spiral, from + turns) - fitting) * Math.sign(surplus);
    if (grown >= Math.abs(surplus)) return turns;
  }
  return shortest;
}

function replay(course: Course, operations: readonly Operation[]): void {
  let next = 0;
  while (next < operations.length || course.consumed >= course.lap.to) {
    workLap(course, (until) => {
      while (course.consumed < until && next < operations.length) {
        workOperation(course, operations[next++]);
      }
    });
  }
}

/** What is reported: more than whole stitches and rows account for. */
const NOTABLE_STITCHES = 1.5;
const NOTABLE_ROWS = 0.5;

/** Nodes that the live edge has not left behind and whose size is off when it passes them. */
function missedSizes(
  { path, surface, stitchWidth }: Spiral,
  { turns }: Course,
  ahead: readonly WorkedOperation[],
): Diagnostic[] {
  if (ahead.length === 0) return [];
  const start = turns[ahead[0].firstParent];
  return surface.nodeDistances.flatMap((distance, node): Diagnostic[] => {
    if (distance > path.distances[path.distances.length - 1] + 1e-6) return [];
    const turn = interpolate(path.distances, path.turns, distance);
    // The middle of the edge is at the node half a turn after its start.
    const passing = ahead.find((one) => turns[one.firstParent + one.consumes] >= turn - 0.5);
    if (turn <= start || passing === undefined) return [];
    const off = passing.live - passing.target;
    return Math.abs(off) > NOTABLE_STITCHES
      ? [{ kind: 'size-missed', node, circumferenceMm: off * stitchWidth }]
      : [];
  });
}

/**
 * Plans the rest of a piece from its live edge, for the gauge of the design. What is worked stays as
 * it is, and is where on the shape it was when it was worked.
 */
export function replan(design: Design, worked: Worked): Generation {
  const { start: startedWith, ringStitches } = worked;
  const done = operationsOf(worked);
  if (!done.ok) return done;
  const { operations } = done;

  // If the design would have been worked the same way from the start, nothing needs to be made up for.
  const fresh = generate(design);
  if (!fresh.ok) return fresh;
  const isSame =
    startedWith === fresh.pattern.start &&
    ringStitches === fresh.pattern.ringStitches &&
    operations.length <= fresh.pattern.operations.length &&
    operations.every(({ code }, i) => fresh.pattern.operations[i].code === code);
  if (isSame) return fresh;

  const { surface } = fresh;
  const path = resumePath(surface, design, worked);
  const spiral = buildSpiral(surface, design, path);
  const course = startCourse(spiral, ringStitches);
  replay(course, operations);
  const { start, surplus, blendTurns } = blendFrom(course, operations.length);
  workOn(course, design, (turn) =>
    turn < start + blendTurns ? surplus * (1 - Math.max(0, turn - start) / blendTurns) : 0,
  );
  return describePlan(course, design, startedWith, operations.length);
}

/** The surplus of live stitches after the given number of operations, and how it is worked out. */
function blendFrom({ spiral, ringStitches, operations, turns, targets }: Course, worked: number) {
  const last = operations[worked - 1];
  const consumed = last === undefined ? 0 : last.firstParent + last.consumes;
  const start = turns[consumed];
  const surplus = (last?.live ?? ringStitches) - targets[consumed];
  return { start, surplus, blendTurns: blendTurnsFor(spiral, start, surplus) };
}

/** Describes a finished course that was planned again after the given number of operations. */
function describePlan(
  course: Course,
  design: Design,
  startedWith: Start,
  worked: number,
): Generated {
  const { spiral, ringStitches, turns, targets } = course;
  const { surface, path, rowHeight } = spiral;
  const { start, blendTurns } = blendFrom(course, worked);
  const pattern = describePattern(course, design, startedWith);
  const settled = pattern.operations.findIndex(
    ({ firstParent }, i) => i >= worked && turns[firstParent] >= start + blendTurns,
  );
  const last = lastRowDistance(surface, design);
  const diagnostics = [
    ...diagnoseSurface(surface, design, last),
    ...diagnoseShaping(pattern, course, design, settled < 0 ? pattern.operations.length : settled),
    ...missedSizes(spiral, course, pattern.operations.slice(worked)),
  ];
  const lengthMm = rowHeight * (spiral.levelTurn + 0.5) - last;
  const { live, target } = pattern.operations.at(-1) ?? { live: ringStitches, target: targets[0] };
  const stitches = settled < 0 ? live - target : 0;
  if (Math.abs(lengthMm) > NOTABLE_ROWS * rowHeight || Math.abs(stitches) > NOTABLE_STITCHES) {
    diagnostics.push({ kind: 'left-over', lengthMm, stitches });
  }
  return { ok: true, surface, path, pattern, lean: largestLean(course), diagnostics };
}

/**
 * The pattern that `recorded` took down, for the design it was made for. Its operations are those of
 * the record, whatever `generate` or `replan` would make of the design. `from` is the number of
 * operations that were worked when the rest was planned again, and null if it was planned as one.
 */
export function restore(design: Design, record: Worked, from: number | null): Generation {
  const done = operationsOf(record);
  if (!done.ok) return done;
  const built = buildSurface(design);
  if (!built.ok) return refuse(null);
  const { surface } = built;
  const { start, ringStitches, path } = record;
  const course = startCourse(buildSpiral(surface, design, path), ringStitches);
  replay(course, done.operations);
  layLiveEdge(course);
  if (from !== null) return describePlan(course, design, start, from);
  const pattern = describePattern(course, design, start);
  const diagnostics = [
    ...diagnoseSurface(surface, design, lastRowDistance(surface, design)),
    ...diagnoseShaping(pattern, course, design),
  ];
  return { ok: true, surface, path, pattern, lean: largestLean(course), diagnostics };
}

/** A size that a pattern gives with the gauge it was made for, and with the learned one. */
export interface PlannedSize {
  readonly plannedMm: number;
  readonly expected: Estimate;
}

export interface PlanReview {
  readonly isWorthReplanning: boolean;
  /** Of the largest round that is still to be worked, in the middle of the fabric. */
  readonly circumference: PlannedSize;
  /** From the tip along the fabric to the last round. */
  readonly length: PlannedSize;
}

/** Standard deviations by which a size has to be off before a pattern is changed for it. */
const SURELY_OFF = 2;

/**
 * Whether a pattern should be planned again after its first `operations` because of what was learned
 * about the gauge of the piece. That takes a size that is off by more than a stitch or a row, and by
 * more than the measurements leave open: otherwise the new pattern would follow their errors. A
 * number of live stitches that is not that of the pattern always takes a new one.
 */
export function reviewPlan(
  { gauge }: Design,
  { pattern, path }: Generated,
  operations: number,
  { stitchWidth, rowHeight }: LearnedGauge,
): PlanReview {
  const sizeOf = (count: number, planned: number, { mm, sd }: Estimate): PlannedSize => ({
    plannedMm: count * planned,
    expected: { mm: count * mm, sd: count * sd },
  });
  const most = Math.max(0, ...pattern.operations.slice(operations).map(({ live }) => live));
  const rounds = path.turns[path.turns.length - 1] + 0.5;
  const circumference = sizeOf(most, gauge.stitchWidth, stitchWidth);
  const length = sizeOf(rounds, gauge.rowHeight, rowHeight);
  const isOff = ({ plannedMm, expected: { mm, sd } }: PlannedSize, unit: number) =>
    Math.abs(mm - plannedMm) > Math.max(unit, SURELY_OFF * sd);
  const isWorthReplanning =
    operations < pattern.operations.length &&
    (isOff(circumference, gauge.stitchWidth) || isOff(length, gauge.rowHeight));
  return { isWorthReplanning, circumference, length };
}
