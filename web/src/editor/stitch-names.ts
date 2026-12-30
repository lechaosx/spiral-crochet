import type { StitchLabel } from '@spiral-crochet/core';

/** Names to pick from. The same name is another stitch in American and in British patterns. */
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

const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const findKnown = (name: string) => KNOWN_STITCHES.find((known) => isSame(known.name, name));

/** Gives a stitch another name, and the short name that goes with it unless the user chose one. */
export function renameStitch({ name: before, abbreviation }: StitchLabel, name: string) {
  const known = findKnown(name);
  if (known) return known;
  const isOfBefore = isSame(findKnown(before)?.abbreviation ?? '', abbreviation);
  return { name, abbreviation: isOfBefore ? ANY_STITCH : abbreviation };
}
