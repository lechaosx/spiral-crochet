import type { Pattern, Stitch } from '../src/pattern.ts';
import { replay, type Step } from '../validation/replay.ts';

const NOWHERE = { x: 0, y: 0, z: 0 };

/** A pattern of the given operations on a magic ring. It has no shape, so its places say nothing. */
export function handMade(ringStitches: number, steps: readonly Step[]): Pattern {
  const { parents, consumed, live } = replay(ringStitches, steps);
  let produced = ringStitches;
  const operations = steps.map((step, i) => {
    const firstParent = consumed[i - 1] ?? 0;
    const firstChild = produced;
    const consumes = consumed[i] - firstParent;
    produced = consumed[i] + live[i];
    const code = typeof step === 'string' ? step : 'RECOUNT';
    const produces = produced - firstChild;
    return { code, consumes, produces, firstParent, firstChild, live: live[i], target: live[i] };
  });
  const stitches = parents.map((own, i): Stitch => {
    const operation = operations.findIndex(
      ({ firstChild, produces }) => firstChild <= i && i < firstChild + produces,
    );
    const place = { distance: 0, turn: 0, intended: NOWHERE, approximated: NOWHERE };
    return {
      operation: operation < 0 ? null : operation,
      parents: own,
      live: 0,
      target: 0,
      ...place,
    };
  });
  return {
    start: 'magic-ring',
    end: 'open',
    ringStitches,
    operations,
    stitches,
    taperStitches: 0,
  };
}

/** The operations of a text such as "4 PLAIN INC 2 DEC". */
export const steps = (text: string): string[] =>
  text.split(' ').flatMap((word, i, words) => {
    if (/^\d+$/.test(word)) return [];
    return Array<string>(Number(words[i - 1]) || 1).fill(word);
  });
