import type { Stretch } from '../pattern/summary.ts';
import type { ObjectModel, StitchTable } from './model.ts';

interface Placed {
  readonly stitches: Pick<StitchTable, 'place' | 'operation' | 'count'>;
}

/** The stitches that each part of the object is made of. A part begins with a whole operation. */
export function stitchesOfParts(
  { stitches: { place, operation, count } }: Placed,
  parts: number,
): Stretch[] {
  const firsts = Array.from({ length: parts }, (_, part) => {
    if (part === 0) return 0;
    const first = place.findIndex((at, i) => at >= part && operation[i] !== operation[i - 1]);
    return first < 0 ? count : first;
  });
  return firsts.map((first, part) => ({ first, count: (firsts[part + 1] ?? count) - first }));
}

/** The part that a stitch belongs to. */
export const partOfStitch = (model: ObjectModel, stitch: number, parts: number): number =>
  stitchesOfParts(model, parts).findLastIndex(({ first }) => first <= stitch);
