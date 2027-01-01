import { placeOf } from '@spiral-crochet/core';
import type { ObjectModel, StitchTable } from '../object/model.ts';
import type { StartsAt } from '../shape/view.ts';
import type { Line } from './summary.ts';

/** Index of the line that makes a stitch, in either form of the pattern. */
export const lineOf = (lines: readonly Line[], stitch: number): number =>
  lines.findLastIndex(({ stitches: { first } }) => first <= stitch);

/** The step of a line that makes a stitch, as `wordsOf` numbers them; null where that has none. */
export function stepOf(
  { instruction }: Line,
  stitch: number,
  { operation }: StitchTable,
): number | null {
  if (instruction.kind !== 'work') return null;
  return placeOf(instruction.phrases, operation[stitch] - instruction.firstOperation).stepAt;
}

/** The first stitch of a step of a line, the first time that it is worked. */
export function stitchOfStep(
  { instruction, stitches }: Line,
  step: number,
  { operation }: StitchTable,
): number {
  if (instruction.kind !== 'work') return stitches.first;
  return operation.indexOf(instruction.firstOperation + step, stitches.first);
}

/** The stitch of another pattern of the same shape that is as far around in the same round. */
export function samePlace(from: ObjectModel, to: ObjectModel, stitch: number): number {
  const spanOf = ({ rounds, stitches }: ObjectModel, round: number) => ({
    first: rounds[round],
    count: (rounds[round + 1] ?? stitches.count) - rounds[round],
  });
  const round = from.rounds.findLastIndex((first) => first <= stitch);
  const own = spanOf(from, round);
  const other = spanOf(to, Math.min(round, to.rounds.length - 1));
  return other.first + Math.floor(((stitch - own.first + 0.5) / own.count) * other.count);
}

/** The stitch once around further on, which is worked into this one, or the one below; or null. */
export function onceAround(
  { firstParent, parents, count }: StitchTable,
  stitch: number,
  direction: 1 | -1,
): number | null {
  if (direction === -1) return parents[stitch] === 0 ? null : firstParent[stitch];
  for (let i = stitch + 1; i < count; i++) {
    if (firstParent[i] <= stitch && stitch < firstParent[i] + parents[i]) return i;
  }
  return null;
}

/**
 * Where an arrow key leads from a stitch: left and right to its neighbours, up and down to those
 * above and below. Null if there is none.
 */
export function walk(
  stitches: StitchTable,
  stitch: number,
  key: string,
  startsAt: StartsAt,
): number | null {
  const down = startsAt === 'top' ? 1 : -1;
  const target =
    key === 'ArrowLeft'
      ? stitch - 1
      : key === 'ArrowRight'
        ? stitch + 1
        : key === 'ArrowDown'
          ? onceAround(stitches, stitch, down)
          : key === 'ArrowUp'
            ? onceAround(stitches, stitch, -down as 1 | -1)
            : null;
  return target !== null && target >= 0 && target < stitches.count ? target : null;
}
