import { fabricOf, sizeOf } from '../shape/edits.ts';
import type { Shape } from '../shape/nodes.ts';
import { sizesOf } from '../shape/view.ts';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength, MEASURES } from '../units.ts';

interface SizesProps {
  readonly shape: Shape;
  /** The one that is chosen, -1 for the start and null for the whole object. */
  readonly part: number | null;
  /** Opens the drawing to type the size with this key there. */
  readonly onType: (key: string) => void;
}

/** How large what is chosen is drawn. A press leads to where that is typed. */
export function Sizes({ shape, part, onType }: SizesProps) {
  const [{ unit, measure }, setPreferences] = usePreferences();
  const size = (mm: number, what: string, onPress: () => void) => (
    <button type="button" title="Change it on the drawing" onClick={onPress}>
      <b>{formatLength(mm, unit)}</b> {what}
    </button>
  );
  if (part === null) {
    const { height, width } = sizesOf(shape);
    // An outline that is not round, a shift or a side that bulges make it wider than any size.
    const widest = Array.from({ length: shape.segments.length + 1 }, (_, index) => index).find(
      (index) =>
        formatLength(sizeOf(shape, index) * MEASURES.across, unit) === formatLength(width, unit),
    );
    return (
      <div className="sizes">
        <p>
          <b>{formatLength(height, unit)}</b> high
        </p>
        {widest === undefined ? (
          <p>
            <b>{formatLength(width, unit)}</b> wide
          </p>
        ) : (
          size(width, 'wide', () => {
            setPreferences({ measure: 'across' });
            onType(`size ${widest}`);
          })
        )}
      </div>
    );
  }
  const end = part + 1;
  return (
    <div className="sizes">
      {size(sizeOf(shape, end) * MEASURES[measure], measure, () => onType(`size ${end}`))}
      {part >= 0 && size(fabricOf(shape, part), 'long', () => onType(`length ${part}`))}
    </div>
  );
}
