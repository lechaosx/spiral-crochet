import { type ObjectModel, radiusOfStitch } from './model.ts';

/**
 * Bounds of the colours of the difference, in stitches more or less in a row. They are the same for
 * every object, so that a colour always means the same. Working in whole stitches alone leaves
 * differences of up to about one, which have no colour.
 */
const BOUNDS = [1, 2, 4] as const;

export type Side = 'inside' | 'outside';

/** How far a stitch is off the drawn shape, or null if that is less than can be seen. */
export function offAt({ stitches }: ObjectModel, stitch: number) {
  const mm = stitches.outside[stitch];
  if (Math.abs(mm) < 0.05) return null;
  const side: Side = mm < 0 ? 'inside' : 'outside';
  return { mm: Math.abs(mm), side };
}

/** The least that a stitch is off the drawn shape once it has a colour. */
export const colouredFrom = ({ stitchWidth }: ObjectModel): number =>
  BOUNDS[0] * radiusOfStitch(stitchWidth);

/** Distances that have one colour. */
export interface Band {
  readonly name: `${Side}-${number}`;
  readonly side: Side;
  /** In mm; `to` is null for the last one, which has no end. */
  readonly from: number;
  readonly to: number | null;
}

/** The colours that some stitch of an object has, from the outside in. */
export function bandsOf({ stitches, stitchWidth }: ObjectModel): Band[] {
  const perStitch = radiusOfStitch(stitchWidth);
  const all = (['outside', 'inside'] as const).flatMap((side) => {
    const own = BOUNDS.map((bound, i): Band => {
      const next = BOUNDS.at(i + 1);
      return {
        ...{ name: `${side}-${i + 1}`, side, from: bound * perStitch },
        to: next === undefined ? null : next * perStitch,
      };
    });
    return side === 'outside' ? own.toReversed() : own;
  });
  return all.filter(({ side, from, to }) =>
    stitches.outside.some((mm) => {
      const off = side === 'outside' ? mm : -mm;
      return off > from && (to === null || off <= to);
    }),
  );
}
