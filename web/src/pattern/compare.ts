import type { Method } from '@spiral-crochet/core';
import type { ProjectContent } from '../projects/project.ts';
import { type PatternMeasures, workOut } from './summary.ts';

/** What the pattern of a design is like in each of the ways to place its increases and decreases. */
export type Comparison = Readonly<Record<Method, PatternMeasures>>;

export type Compared = Pick<ProjectContent, 'design' | 'startsAt'>;

/** Null if the design cannot be crocheted, whichever way. */
export function compare({ design, startsAt }: Compared): Comparison | null {
  const measure = (method: Method) => {
    const generation = { ...design.generation, method };
    return workOut({ design: { ...design, generation }, startsAt }).pattern?.measures ?? null;
  };
  const [spiral, evenRounds] = [measure('spiral'), measure('even-rounds')];
  return spiral && evenRounds && { spiral, 'even-rounds': evenRounds };
}
