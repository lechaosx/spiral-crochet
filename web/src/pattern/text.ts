import {
  type Design,
  formatInstruction,
  type Method,
  type StitchLabel,
} from '@spiral-crochet/core';
import { isMirrorSymmetric } from '../shape/view.ts';
import { formatLength, type Unit } from '../units.ts';
import type { Line, PatternSummary } from './summary.ts';

/** What the letters and signs in a pattern mean. */
export const legendOf = ({ name, abbreviation }: StitchLabel) => [
  [abbreviation, name.trim() === '' ? 'your stitch' : name],
  ['INC', `increase: two ${abbreviation} into the same stitch`],
  ['DEC', `decrease: the next two stitches together, with one ${abbreviation}`],
  ['[…] × 3', 'what is in the brackets, three times in a row'],
];

export const METHOD_NAMES: Readonly<Record<Method, string>> = {
  spiral: 'Stitch by stitch',
  'even-rounds': 'Even rounds',
};

/** What tells one from the other at a glance, in a pattern with so many increases and decreases. */
export function summaryOf(
  method: Method,
  { increases, decreases }: { readonly increases: number; readonly decreases: number },
): string {
  if (increases + decreases === 0) return 'Nothing to increase or decrease';
  const shaping = decreases === 0 ? 'Increases' : increases === 0 ? 'Decreases' : 'INC and DEC';
  return method === 'spiral'
    ? `${shaping} go where the shape needs them`
    : `${shaping} are spread evenly around`;
}

/** The same in two words, for where a sentence has no room. */
export const METHOD_BRIEFS: Readonly<Record<Method, string>> = {
  spiral: 'where needed',
  'even-rounds': 'spread evenly',
};

/** How the pattern was made. */
export const aboutMethod: Readonly<Record<Method, string>> = {
  spiral: 'Increases and decreases are placed stitch by stitch, each where the shape needs it.',
  'even-rounds':
    'Increases and decreases are placed in even rounds: each round has the whole number of stitches that fits it, and its increases or decreases are spread evenly over it, shifted from those below.',
};

/** How to work a shape so that it does not come out as its mirror image; null if that is the same. */
export const handednessOf = (shape: Design['shape']): string | null =>
  isMirrorSymmetric(shape)
    ? null
    : 'Work with the hook in your right hand and the outside of the object towards you. Worked left-handed, it comes out as a mirror image of the drawing.';

/** Where rounds begin and end, for whoever keeps track of them with a stitch marker. */
export const aboutRounds = ({ takesOwnFirst }: PatternSummary): string =>
  [
    'A round ends when every stitch of the one below has been worked into.',
    'Move a stitch marker up into the first stitch of each, and work on without a break.',
    ...(takesOwnFirst
      ? [
          'If only one stitch is left for the DEC that ends a round, it also takes the first stitch of that same round, the one with the marker.',
        ]
      : []),
  ].join(' ');

/** Lines then only break between steps, and never between a count and what it counts. */
export const unbroken = (text: string): string =>
  text
    .replace(/(?<=\d|×|Rounds?| ) | (?=×| \()/g, '\u00a0')
    .replace(/, (?=(\d+\u00a0)?(INC|DEC)\b)/g, ',\u00a0');

export const NOT_FULL = 'not a full round';

export const roundName = ({ from, to }: NonNullable<Line['rounds']>): string =>
  from === to ? `Round ${from}` : `Rounds ${from}–${to}`;

function lineText({ instruction, rounds, around, isCutShort }: Line, stitch: StitchLabel): string {
  const text = formatInstruction(instruction, stitch.abbreviation);
  const count = around === null ? '' : `  (${around}${isCutShort ? `, ${NOT_FULL}` : ''})`;
  return `${rounds === null ? '' : `${roundName(rounds)}: `}${text}${count}`;
}

/** The whole pattern as text to take along, for a file, the clipboard or paper. */
export function patternSheet(
  { name, gauge, shape }: Design,
  pattern: PatternSummary,
  { hasRounds, unit }: { readonly hasRounds: boolean; readonly unit: Unit },
): string {
  const { method, sections, byRound, start, stitch, stitches } = pattern;
  const handedness = handednessOf(shape);
  const head = [
    name,
    '',
    start === 'chain'
      ? `A chain joined into a ring, and ${stitches} stitches in one continuous spiral. After that, don’t join or turn.`
      : `${stitches} stitches in one continuous spiral. Don't join or turn.`,
    aboutMethod[method],
    ...(handedness === null ? [] : [handedness]),
    `Stitches ${formatLength(gauge.stitchWidth, unit, 1)} wide, rows ${formatLength(gauge.rowHeight, unit, 1)} high.`,
    '',
    ...legendOf(stitch).map(([code, meaning]) => `${code} = ${meaning}`),
    ...(hasRounds
      ? ['(48) = stitches made in that round, or in each of those rounds', '', aboutRounds(pattern)]
      : ['(48) = stitches around the edge at that moment']),
  ];
  const body = (hasRounds ? byRound : sections).flatMap(({ name: part, lines }) => [
    '',
    `${part}:`,
    ...lines.map((line) => lineText(line, stitch)),
  ]);
  return `${[...head, ...body].join('\n')}\n`;
}
