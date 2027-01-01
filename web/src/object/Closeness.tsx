import { formatLength, type Unit } from '../units.ts';
import { colouredFrom, offAt } from './difference.ts';
import type { ObjectModel } from './model.ts';

interface ClosenessProps {
  readonly object: ObjectModel;
  readonly unit: Unit;
  /** Marks the stitch that is furthest off. Null where the object is not in view. */
  readonly onShow: (() => void) | null;
}

/** How close the stitches come to the drawing. */
export function Closeness({ object, unit, onShow }: ClosenessProps) {
  const furthest = offAt(object, object.furthest);
  // Differences are too small for centimetres.
  const said = (mm: number) => formatLength(mm, unit === 'in' ? 'in' : 'mm', 1);
  return (
    <p className="closeness">
      {object.closeShare === 1
        ? 'Every stitch is'
        : `${Math.floor(object.closeShare * 100)} % of the stitches are`}{' '}
      within {said(colouredFrom(object))} of your drawing, less than one stitch in a round.
      {furthest !== null && (
        <>
          {' '}
          The furthest is {said(furthest.mm)} {furthest.side} it.{' '}
          {onShow && (
            <button type="button" className="link" onClick={onShow}>
              Show it
            </button>
          )}
        </>
      )}
    </p>
  );
}
