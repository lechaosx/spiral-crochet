import { type ObjectModel, radiusOfStitch } from './model.ts';

/**
 * Bounds of the colours of the difference, in stitches more or less in a row. They are the same for
 * every object, so that a colour always means the same. Working in whole stitches alone leaves
 * differences of up to about one.
 */
export const BOUNDS = [1, 2, 4] as const;

export type Side = 'inside' | 'outside';

/** How far a stitch is off the drawn shape, or null if that is less than can be seen. */
export function offAt({ stitches }: ObjectModel, stitch: number) {
  const mm = stitches.outside[stitch];
  if (Math.abs(mm) < 0.05) return null;
  const side: Side = mm < 0 ? 'inside' : 'outside';
  return { mm: Math.abs(mm), side };
}

export const boundsInMm = ({ stitchWidth }: ObjectModel): readonly number[] =>
  BOUNDS.map((stitches) => stitches * radiusOfStitch(stitchWidth));
