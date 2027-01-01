import {
  type Design,
  formatCount,
  formatInstruction,
  type Method,
  type StitchLabel,
} from '@spiral-crochet/core';
import type { ProjectContent } from '../projects/project.ts';
import { isMirrorSymmetric, sizesOf } from '../shape/view.ts';
import { formatLength, type Unit } from '../units.ts';
import type { Line, PatternSummary } from './summary.ts';

/** What the letters and signs in a pattern mean. */
const legendOf = ({ name, abbreviation }: StitchLabel) => [
  [abbreviation, name.trim() === '' || name === abbreviation ? 'your stitch' : name],
  ['INC', `increase: two ${abbreviation} into the same stitch`],
  ['DEC', `decrease: the next two stitches together, with one ${abbreviation}`],
  ['[…] × 3', 'what is in the brackets, three times in a row'],
];

export const METHOD_NAMES: Readonly<Record<Method, string>> = {
  spiral: 'Stitch by stitch',
  'even-rounds': 'Even rounds',
};

/** What tells one from the other at a glance. */
export const METHOD_BRIEFS: Readonly<Record<Method, string>> = {
  spiral: 'Each goes where the shape needs it',
  'even-rounds': 'Spread evenly over every round',
};

/** How to work a shape so that it does not come out as its mirror image; null if that is the same. */
export const handednessOf = (shape: Design['shape']): string | null =>
  isMirrorSymmetric(shape)
    ? null
    : 'Work with the hook in your right hand and the outside of the object towards you. Worked left-handed, it comes out as a mirror image of the drawing.';

/** What a decrease across the marker takes, which nobody would guess. */
export const OWN_FIRST =
  'If only one stitch is left for the DEC that ends a round, it also takes the first stitch of that same round, the one with the marker.';

/** Where rounds begin and end, for whoever keeps track of them with a stitch marker. */
const aboutRounds = ({ takesOwnFirst }: PatternSummary): string =>
  [
    'A round ends when every stitch of the one below has been worked into.',
    'Move a stitch marker up into the first stitch of each, and work on without a break.',
    ...(takesOwnFirst ? [OWN_FIRST] : []),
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
  const count =
    around === null ? '' : `  (${formatCount(around)} around${isCutShort ? `, ${NOT_FULL}` : ''})`;
  return `${rounds === null ? '' : `${roundName(rounds)}: `}${text}${count}`;
}

export const hookText = (mm: number): string => `${Number(mm.toFixed(2))} mm hook`;

/** What a gauge comes to in a piece of the size that yarn labels give it for. */
export function swatchOf({ stitchWidth, rowHeight }: Design['gauge'], unit: Unit) {
  const { mm, size } = unit === 'in' ? { mm: 101.6, size: '4 inches' } : { mm: 100, size: '10 cm' };
  const [stitches, rows] = [stitchWidth, rowHeight].map((one) => Number((mm / one).toFixed(1)));
  return { stitches, rows, size };
}

/** The stitch and the hook that it is worked with. */
export function workedBy({ design, material }: Made): string {
  const { name, abbreviation } = design.generation.stitch;
  const hook = material.hookMm === null ? '' : `, ${hookText(material.hookMm)}`;
  return `${name.trim() || abbreviation}${hook}`;
}

/** The stitch, the hook and the gauge, which have to agree for the sizes to come out. */
function aboutMaking(made: Made, unit: Unit): string {
  const { stitches, rows, size } = swatchOf(made.design.gauge, unit);
  return `${workedBy(made)}, ${stitches} stitches and ${rows} rows in ${size}`;
}

/** What a pattern is for, and what it is worked with. */
type Made = Pick<ProjectContent, 'design' | 'material'>;

/** The whole pattern as text to take along, to send or on paper. */
export function patternSheet(
  made: Made,
  pattern: PatternSummary,
  { hasRounds, unit }: { readonly hasRounds: boolean; readonly unit: Unit },
): string {
  const { name, shape } = made.design;
  const { sections, byRound, start, stitch, stitches } = pattern;
  const { height, width, depth } = sizesOf(shape);
  const [high, wide, deep] = [height, width, depth].map((mm) => formatLength(mm, unit));
  const handedness = handednessOf(shape);
  const head = [
    name,
    `${high} high, ${wide}${wide === deep ? '' : ` × ${deep}`} wide`,
    aboutMaking(made, unit),
    '',
    start === 'chain'
      ? `A chain joined into a ring, and ${formatCount(stitches)} stitches in one continuous spiral. After that, don’t join or turn.`
      : `${formatCount(stitches)} stitches in one continuous spiral. Don't join or turn.`,
    ...(handedness === null ? [] : [handedness]),
    '',
    ...legendOf(stitch).map(([code, meaning]) => `${code} = ${meaning}`),
    ...(hasRounds ? ['', aboutRounds(pattern)] : []),
  ];
  const body = (hasRounds ? byRound : sections).flatMap(({ name: part, count, lines }) => [
    '',
    `${part}, ${formatCount(count)} stitches:`,
    ...lines.map((line) => lineText(line, stitch)),
  ]);
  return `${[...head, ...body].join('\n')}\n`;
}
