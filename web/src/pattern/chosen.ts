import { type Instruction, placeOf, TILES } from '@spiral-crochet/core';
import type { ObjectModel, StitchTable } from '../object/model.ts';
import type { StartsAt } from '../shape/view.ts';
import type { Line } from './summary.ts';

/** A stitch, and the kind of instruction it was chosen by if that is not the one that makes it. */
export interface Chosen {
  readonly stitch: number;
  readonly by?: Instruction['kind'];
}

const makes = ({ kind }: Instruction) => kind === 'ring' || kind === 'work';

/** Index of the line that a chosen stitch belongs to, in either form of the pattern. */
export const lineOf = (lines: readonly Line[], { stitch, by }: Chosen): number =>
  lines.findLastIndex(({ instruction, stitches: { first } }) =>
    by === undefined
      ? makes(instruction) && first <= stitch
      : instruction.kind === by && first === stitch,
  );

export const choose = ({ instruction, stitches: { first } }: Line): Chosen =>
  makes(instruction) ? { stitch: first } : { stitch: first, by: instruction.kind };

/** The step of a line that makes a stitch, as `wordsOf` numbers them; null where that has none. */
export function stepOf(
  { instruction }: Line,
  stitch: number,
  { operation }: StitchTable,
): number | null {
  if (instruction.kind !== 'work') return null;
  const index = operation[stitch] - instruction.firstOperation;
  // Stitches that only a count found are behind the last step of the line.
  return index < instruction.operations ? placeOf(instruction.phrases, index).stepAt : null;
}

/** A step of a line, the first time that it is worked. */
export function chooseStep(line: Line, step: number, { operation }: StitchTable): Chosen {
  const { instruction, stitches } = line;
  if (instruction.kind !== 'work') return choose(line);
  return { stitch: operation.indexOf(instruction.firstOperation + step, stitches.first) };
}

/**
 * What is chosen once the pattern has changed: the stitch with the same number, or the instruction
 * of the same kind. Null if there is none.
 */
export function chosenIn(lines: readonly Line[], chosen: Chosen): Chosen | null {
  const { stitch, by } = chosen;
  if (by === undefined) {
    const { first, count } = lines[lineOf(lines, chosen)].stitches;
    return stitch < first + count ? chosen : null;
  }
  if (lineOf(lines, chosen) >= 0) return chosen;
  const line = lines.findLast(({ instruction }) => instruction.kind === by);
  return line === undefined ? null : choose(line);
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

/** The first stitch of the next or previous increase or decrease; null if there is none. */
export function nextShaping(
  { kind, operation, count }: StitchTable,
  stitch: number,
  direction: 1 | -1,
): number | null {
  for (let i = stitch + direction; i >= 0 && i < count; i += direction) {
    const isFirst = operation[i] !== operation[i - 1];
    if (kind[i] !== TILES.plain && isFirst && operation[i] !== operation[stitch]) return i;
  }
  return null;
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
