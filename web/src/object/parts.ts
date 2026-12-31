import type { Stretch } from '../pattern/summary.ts';
import type { ObjectModel } from './model.ts';

/** The stitches that each part of the object is made of. */
export function stitchesOfParts(
  { stitches: { place, count } }: ObjectModel,
  parts: number,
): Stretch[] {
  const firsts = Array.from({ length: parts }, (_, part) => {
    if (part === 0) return 0;
    const first = place.findIndex((at) => at >= part);
    return first < 0 ? count : first;
  });
  return firsts.map((first, part) => ({ first, count: (firsts[part + 1] ?? count) - first }));
}

/** The part that a stitch belongs to. */
export const partOfStitch = ({ stitches }: ObjectModel, stitch: number, parts: number): number =>
  Math.min(parts - 1, Math.floor(stitches.place[stitch]));
