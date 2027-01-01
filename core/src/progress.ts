import type { Generation } from './generate.ts';
import type { RoundCount } from './measuring.ts';
import { interpolate } from './numerics.ts';
import type { Pattern, Start, WorkedOperation } from './pattern.ts';
import type { Path } from './spiral.ts';

/** The same operation several times. */
export interface WorkedStep {
  readonly code: string;
  readonly times: number;
}

/** A pattern, or what has been worked of it. Plain data, to be saved with the design it is for. */
export interface Worked {
  readonly start: Start;
  readonly ringStitches: number;
  readonly steps: readonly WorkedStep[];
  /**
   * The way of the working edge along the shape, up to where it is. It holds as long as the part of
   * the shape that this covers is not edited.
   */
  readonly path: Path;
}

type Generated = Extract<Generation, { ok: true }>;

/** Turn of the boundary in front of a stitch, or behind the last one. */
export function boundaryTurn({ stitches }: Pattern, boundary: number): number {
  if (boundary === 0) return 0;
  const before = stitches[boundary - 1].turn;
  if (boundary < stitches.length) return (before + stitches[boundary].turn) / 2;
  return boundary === 1 ? 1 : before + (before - stitches[boundary - 2].turn) / 2;
}

/** The live edge after the given number of operations, by its first stitch and the one behind it. */
export function edgeAfter({ operations, ringStitches }: Pattern, count: number) {
  if (count === 0) return { consumed: 0, produced: ringStitches };
  const { firstParent, consumes, firstChild, produces } = operations[count - 1];
  return { consumed: firstParent + consumes, produced: firstChild + produces };
}

function stepsOf(operations: readonly WorkedOperation[]): WorkedStep[] {
  const steps: WorkedStep[] = [];
  for (const { code } of operations) {
    const run = steps.at(-1);
    if (run?.code === code) steps[steps.length - 1] = { code, times: run.times + 1 };
    else steps.push({ code, times: 1 });
  }
  return steps;
}

/** Records a whole pattern, for `restore`. */
export const recorded = ({ pattern, path }: Generated): Worked => ({
  start: pattern.start,
  ringStitches: pattern.ringStitches,
  steps: stepsOf(pattern.operations),
  path,
});

/** Records that the first `operations` of a pattern are worked. */
export function workedSoFar({ pattern, path }: Generated, operations: number): Worked {
  const steps = stepsOf(pattern.operations.slice(0, operations));
  const { produced } = edgeAfter(pattern, operations);
  const reached = boundaryTurn(pattern, produced);
  const turns = [...path.turns.filter((turn) => turn < reached - 1e-9), reached];
  const distances = turns.map((turn) => interpolate(path.turns, path.distances, turn));
  const { start, ringStitches } = pattern;
  return { start, ringStitches, steps, path: { turns, distances } };
}

/**
 * Rounds completed once the live edge starts at a turn, by the height of the fabric below the edge.
 * The last turn tapers off, so it adds half a round.
 */
export function roundsAt({ path }: Generated, turn: number): number {
  const level = path.turns[path.turns.length - 1];
  return turn + 1 - Math.max(0, turn + 1 - level) ** 2 / 2;
}

/** Live stitches after each round of a pattern, and after the last of the given operations. */
export function roundCounts(
  generation: Generated,
  operations = generation.pattern.operations.length,
): RoundCount[] {
  const { pattern } = generation;
  const counts: RoundCount[] = [];
  for (let count = 0; count <= operations; count++) {
    const { consumed, produced } = edgeAfter(pattern, count);
    const turn = boundaryTurn(pattern, consumed);
    const isNewRound = Math.floor(turn + 1e-9) >= counts.length;
    if (!isNewRound && count < operations) continue;
    const round = roundsAt(generation, turn);
    const last = counts[counts.length - 1];
    if (last !== undefined && round <= last.round + 1e-9) counts.pop();
    counts.push({ round, stitches: produced - consumed });
  }
  return counts;
}
