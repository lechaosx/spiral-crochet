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

/** What a decrease across the end of a round takes, which nobody would guess. */
export const OWN_FIRST =
  'If only one stitch is left for the DEC that ends a round, it also takes the first stitch of that same round.';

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
  // The first stitches are the ones that it names.
  const count =
    around === null || instruction.kind === 'begin'
      ? ''
      : `  (${formatCount(around)} around${isCutShort ? `, ${NOT_FULL}` : ''})`;
  return `${rounds === null ? '' : `${roundName(rounds)}: `}${text}${count}`;
}

/** What there is once the pattern has ended, to finish it with. */
export const leftText = (stitches: number): string => `${formatCount(stitches)} stitches are left.`;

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
  return `${name.trim() || abbreviation}, ${hookText(material.hookMm)}`;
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
  const { sections, byRound, stitch, stitches, stitchesLeft, takesOwnFirst } = pattern;
  const { height, width, depth } = sizesOf(shape);
  const [high, wide, deep] = [height, width, depth].map((mm) => formatLength(mm, unit));
  const handedness = handednessOf(shape);
  const head = [
    name,
    `${high} high, ${wide}${wide === deep ? '' : ` × ${deep}`} wide`,
    aboutMaking(made, unit),
    '',
    `${formatCount(stitches)} stitches in one continuous spiral.`,
    ...(handedness === null ? [] : [handedness]),
    ...(hasRounds && takesOwnFirst ? [OWN_FIRST] : []),
  ];
  const body = (hasRounds ? byRound : sections).flatMap(({ name: part, count, lines }) => [
    '',
    `${part}, ${formatCount(count)} stitches:`,
    ...lines.map((line) => lineText(line, stitch)),
  ]);
  return `${[...head, ...body, '', leftText(stitchesLeft)].join('\n')}\n`;
}
