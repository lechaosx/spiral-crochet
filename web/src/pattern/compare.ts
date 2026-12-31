import type { Method } from '@spiral-crochet/core';
import type { Asked } from './rest.ts';
import { type PatternMeasures, workOut } from './summary.ts';

/**
 * What the pattern of a design is like in each of the ways to place its increases and decreases. What
 * is crocheted already is the same in both.
 */
export type Comparison = Readonly<Record<Method, PatternMeasures>>;

/** Null if the design cannot be crocheted, whichever way. */
export function compare({ design, ...others }: Asked): Comparison | null {
  const measure = (method: Method) => {
    const generation = { ...design.generation, method };
    return workOut({ design: { ...design, generation }, ...others }).pattern?.measures ?? null;
  };
  const [spiral, evenRounds] = [measure('spiral'), measure('even-rounds')];
  return spiral && evenRounds && { spiral, 'even-rounds': evenRounds };
}
