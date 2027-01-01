import type { StitchLabel } from '@spiral-crochet/core';

/** Stitches to pick from. The same name is another stitch in American and in British patterns. */
export const KNOWN_STITCHES: readonly StitchLabel[] = [
  { name: 'single crochet (US)', abbreviation: 'SC' },
  { name: 'half double crochet (US)', abbreviation: 'HDC' },
  { name: 'double crochet (US)', abbreviation: 'DC' },
  { name: 'treble crochet (US)', abbreviation: 'TR' },
  { name: 'double crochet (UK)', abbreviation: 'DC' },
  { name: 'half treble crochet (UK)', abbreviation: 'HTR' },
  { name: 'treble crochet (UK)', abbreviation: 'TR' },
];

/** Fits every stitch whose own short name is not known. */
const ANY_STITCH = 'ST';

/** A stitch in one line, the short name first. */
export const stitchText = ({ name, abbreviation }: StitchLabel): string =>
  name === '' || name === abbreviation ? abbreviation : `${abbreviation}, ${name}`;

const isSameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The known stitch with this name. Without a country it is the American one, if there is one. */
export const knownStitch = (text: string): StitchLabel | undefined =>
  KNOWN_STITCHES.find(
    ({ name }) => isSameText(name, text) || isSameText(name.replace(/ \(.*\)$/, ''), text),
  );

/** Reads a stitch: its short name, its name, or both with a comma between them. */
export function readStitchText(text: string): StitchLabel {
  const comma = text.indexOf(',');
  if (comma >= 0) {
    const abbreviation = text.slice(0, comma).trim();
    const name = text.slice(comma + 1).trim() || abbreviation;
    return { name: knownStitch(name)?.name ?? name, abbreviation };
  }
  const word = text.trim();
  return (
    knownStitch(word) ??
    KNOWN_STITCHES.find(({ abbreviation }) => isSameText(abbreviation, word)) ?? {
      name: word,
      abbreviation: /\s/.test(word) ? ANY_STITCH : word,
    }
  );
}
