import type { Operation, StitchType } from './stitches.ts';

export interface ShapingRules {
  readonly stitch: StitchType;
  /** Live stitches to aim for once a given number has been consumed. */
  readonly goal: (consumed: number) => number;
  /** Whether the shape itself takes more stitches one row on (1), fewer (-1) or as many (0). */
  readonly growth: (consumed: number) => number;
  /** Fewest live stitches an operation may leave. */
  readonly minimumLive: number;
  /** What it costs to shape in the next `consumes` stitches, in squared stitches of misfit. */
  readonly shapingCost: (consumed: number, consumes: number) => number;
}

/**
 * Cost of a pair of an increase and a decrease that the growth of the shape does not ask for, as
 * a mean square over the whole live edge. Between the two there is one stitch more than in the rest
 * of the row, which pushes stitches up to half a stitch either way off an even row. A pair has to
 * put more than that right.
 */
const PAIR_COST = 0.5 ** 2;

/** Counts considered on either side of the goal, in stitches. */
const REACH = 2;
const COUNTS = 2 * REACH + 1;

/**
 * Finds the operations that consume the live edge from `consumed` up to `until` with the least
 * cost: the square of the misfit, summed over every stitch consumed, plus the costs of shaping.
 */
export function planShaping(
  consumed: number,
  live: number,
  until: number,
  { stitch, goal, growth, minimumLive, shapingCost }: ShapingRules,
): Operation[] {
  const steps = until - consumed;
  const operations = [stitch.plain, ...stitch.shaping];
  const goals = Array.from({ length: steps + 1 }, (_, i) => goal(consumed + i));

  // Lowest count considered at each step. It follows the goal no faster than operations can, so
  // that some sequence always stays within the counts considered.
  const lowest = [live - REACH];
  let fell = false;
  for (let i = 1; i <= steps; i++) {
    const before = lowest[i - 1];
    const wanted = Math.max(minimumLive, Math.round(goals[i])) - REACH;
    const next = Math.max(fell ? before : before - 1, Math.min(before + 1, wanted));
    fell = next < before;
    lowest.push(next);
  }

  const costs = new Float64Array((steps + 1) * COUNTS).fill(Number.POSITIVE_INFINITY);
  const cameBy = new Int8Array((steps + 1) * COUNTS);
  costs[REACH] = 0;

  const square = (value: number) => value * value;
  for (let step = 0; step < steps; step++) {
    const growing = growth(consumed + step);
    const placing = operations.map(({ consumes, produces }) => {
      const change = Math.sign(produces - consumes);
      if (change === 0) return 0;
      const unasked = (1 - change * growing) / 2;
      return unasked * PAIR_COST * live + shapingCost(consumed + step, consumes);
    });
    for (let state = 0; state < COUNTS; state++) {
      const cost = costs[step * COUNTS + state];
      if (cost === Number.POSITIVE_INFINITY) continue;
      const before = lowest[step] + state;
      for (let k = 0; k < operations.length; k++) {
        const { consumes, produces } = operations[k];
        const next = step + consumes;
        const after = before + produces - consumes;
        if (next > steps || after < minimumLive) continue;
        if (after < lowest[next] || after >= lowest[next] + COUNTS) continue;
        const misfit = square(after - goals[next]);
        // Stitches worked together share the misfit before and after them.
        const shared = ((consumes - 1) * (square(before - goals[step]) + misfit)) / 2;
        const total = cost + misfit + shared + placing[k];
        const target = next * COUNTS + after - lowest[next];
        if (total < costs[target]) {
          costs[target] = total;
          cameBy[target] = k;
        }
      }
    }
  }

  const atEnd = costs.subarray(steps * COUNTS);
  let count = lowest[steps] + atEnd.indexOf(Math.min(...atEnd));
  const plan: Operation[] = [];
  for (let step = steps; step > 0; ) {
    const operation = operations[cameBy[step * COUNTS + count - lowest[step]]];
    plan.push(operation);
    step -= operation.consumes;
    count -= operation.produces - operation.consumes;
  }
  return plan.reverse();
}
