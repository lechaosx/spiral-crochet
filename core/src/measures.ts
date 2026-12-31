import type { Course } from './course.ts';
import { lastIndexAtOrBelow } from './numerics.ts';
import type { Pattern } from './pattern.ts';

/**
 * Part of the increases and decreases that sit within a stitch of one in the turn below. Null for a
 * pattern without any.
 */
export function stackedShare({ operations, stitches }: Pattern): number | null {
  const shaped = operations.filter(
    ({ consumes, produces }) => consumes > 0 && produces > 0 && consumes !== produces,
  );
  if (shaped.length === 0) return null;
  const turns = shaped.map(
    ({ firstParent, consumes }) =>
      (stitches[firstParent].turn + stitches[firstParent + consumes - 1].turn) / 2,
  );
  const stacked = shaped.filter(({ live }, i) => {
    const below = turns[i] - 1;
    const before = lastIndexAtOrBelow(turns, below);
    return [turns[before], turns[before + 1]].some((turn) => Math.abs(below - turn) * live <= 1);
  });
  return stacked.length / shaped.length;
}

/** The furthest that a stitch is pushed along its row off its fabric column, in stitches. */
export const largestLean = ({ leans }: Course): number =>
  leans.reduce((largest, lean) => Math.max(largest, Math.abs(lean)), 0);
