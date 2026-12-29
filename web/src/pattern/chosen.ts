import type { Instruction } from '@spiral-crochet/core';
import type { Line, Stretch } from './summary.ts';

/** A stitch, and the kind of instruction it was chosen by if that is not the one that makes it. */
export interface Chosen {
  readonly stitch: number;
  readonly by?: Instruction['kind'];
}

const makes = ({ kind }: Instruction) => kind === 'ring' || kind === 'run';

/** Index of the line that a chosen stitch belongs to, in either form of the pattern. */
export const lineOf = (lines: readonly Line[], { stitch, by }: Chosen): number =>
  lines.findLastIndex(({ instruction, stitches: { first } }) =>
    by === undefined
      ? makes(instruction) && first <= stitch
      : instruction.kind === by && first === stitch,
  );

export const choose = ({ instruction, stitches: { first } }: Line): Chosen =>
  makes(instruction) ? { stitch: first } : { stitch: first, by: instruction.kind };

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

/** The next or previous line that shapes, seen from a stitch; null if there is none. */
export function nextShaping(
  lines: readonly Line[],
  stitch: number,
  direction: 1 | -1,
  plain: string,
): Stretch | null {
  const shaping = lines.filter(
    ({ instruction }) => instruction.kind === 'run' && instruction.code !== plain,
  );
  const found =
    direction === 1
      ? shaping.find(({ stitches }) => stitches.first > stitch)
      : shaping.findLast(({ stitches }) => stitches.first + stitches.count <= stitch);
  return found?.stitches ?? null;
}
