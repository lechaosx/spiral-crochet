import { type Design, formatInstruction, type StitchLabel } from '@spiral-crochet/core';
import { isMirrorSymmetric } from '../shape/view.ts';
import { formatLength, type Unit } from '../units.ts';
import type { Line, PatternSummary, RoundGroup } from './summary.ts';

/** What the letters in a pattern mean. */
export const legendOf = ({ name, abbreviation }: StitchLabel) => [
  [abbreviation, name.trim() === '' ? 'your stitch' : name],
  ['INC', `increase: two ${abbreviation} into the same stitch`],
  ['DEC', `decrease: the next two stitches together, with one ${abbreviation}`],
];

/** How to work a shape so that it does not come out as its mirror image; null if that is the same. */
export const handednessOf = (shape: Design['shape']): string | null =>
  isMirrorSymmetric(shape)
    ? null
    : 'Work with the hook in your right hand and the outside of the object towards you. Worked left-handed, it comes out as a mirror image of the drawing.';

export function lineText({ instruction, around }: Line, stitch: StitchLabel): string {
  const text = formatInstruction(instruction, stitch.abbreviation);
  return around === null ? text : `${text}  (${around} around)`;
}

export function roundName({ from, to, stitches, isLast }: RoundGroup): string {
  if (isLast) return `Round ${from}, up to the end: ${stitches} stitches`;
  return from === to
    ? `Round ${from}: ${stitches} stitches`
    : `Rounds ${from}–${to}: ${stitches} stitches each`;
}

/** The lines of a round, with what is only worked one after another on one line. */
export function roundText({ lines }: RoundGroup, stitch: StitchLabel): string[] {
  const texts: string[] = [];
  let isRun = false;
  for (const { instruction } of lines) {
    const text = formatInstruction(instruction, stitch.abbreviation);
    if (isRun && instruction.kind === 'run') texts.push(`${texts.pop()}, ${text}`);
    else texts.push(text);
    isRun = instruction.kind === 'run';
  }
  return texts;
}

/** The whole pattern as text to take along, for a file, the clipboard or paper. */
export function patternSheet(
  { name, gauge, shape }: Design,
  { lines, rounds, start, stitch, stitches }: PatternSummary,
  { hasRounds, unit }: { readonly hasRounds: boolean; readonly unit: Unit },
): string {
  const handedness = handednessOf(shape);
  const head = [
    name,
    '',
    start === 'chain'
      ? `A chain joined into a ring, and ${stitches} stitches in one continuous spiral. After that, don’t join or turn.`
      : `${stitches} stitches in one continuous spiral. Don't join or turn.`,
    ...(handedness === null ? [] : [handedness]),
    `Stitches ${formatLength(gauge.stitchWidth, unit, 1)} wide, rows ${formatLength(gauge.rowHeight, unit, 1)} high.`,
    '',
    ...legendOf(stitch).map(([code, meaning]) => `${code} = ${meaning}`),
    ...(hasRounds ? [] : ['(48 around) = stitches around the edge at that moment']),
    '',
  ];
  const body = hasRounds
    ? [
        'Rounds are only there to find your place. Move a stitch marker up into the first stitch of each. The pattern itself runs on without a break.',
        ...rounds.flatMap((group) => ['', `[${roundName(group)}]`, ...roundText(group, stitch)]),
      ]
    : lines.map((line) => lineText(line, stitch));
  return `${[...head, ...body].join('\n')}\n`;
}
