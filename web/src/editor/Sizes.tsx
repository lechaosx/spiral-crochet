import type { ReactNode, Ref } from 'react';
import { fabricOf, sizeOf } from '../shape/edits.ts';
import type { Shape } from '../shape/nodes.ts';
import { sizesOf } from '../shape/view.ts';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength, MEASURES } from '../units.ts';

interface SizesProps {
  readonly shape: Shape;
  /** The one that is chosen, or null for the whole object. */
  readonly part: number | null;
  /** Opens the drawing to type the size with this key there. */
  readonly onType: (key: string) => void;
  /** It is told where the object is seen. */
  readonly ref: Ref<HTMLDivElement>;
}

/** How large what is chosen is drawn, beside it on the object. A press leads to where that is typed. */
export function Sizes({ shape, part, onType, ref }: SizesProps) {
  const [{ unit, measure }, setPreferences] = usePreferences();
  const size = (kind: string, text: ReactNode, onPress: (() => void) | null) => (
    <div className={`size ${kind}`}>
      {onPress === null ? (
        <p>{text}</p>
      ) : (
        <button type="button" onClick={onPress}>
          {text}
        </button>
      )}
    </div>
  );
  /** The line beside it shows what it is the size of. */
  const shown = (text: string, what: string) => (
    <>
      {text} <span className="visually-hidden">{what}</span>
    </>
  );
  const named = (text: string, what: string) => (
    <>
      {text} <small>{what}</small>
    </>
  );
  const sizes = () => {
    if (part !== null) {
      const end = part + 1;
      const around = formatLength(sizeOf(shape, end) * MEASURES[measure], unit);
      return (
        <>
          {size('at-end', named(around, measure), () => onType(`size ${end}`))}
          <svg className="outlines" aria-hidden="true">
            <path className="along-line" />
          </svg>
          {size('along', named(formatLength(fabricOf(shape, part), unit), 'long'), () =>
            onType(`length ${part}`),
          )}
        </>
      );
    }
    const { height, width, depth } = sizesOf(shape);
    const [wide, deep] = [formatLength(width, unit), formatLength(depth, unit)];
    // An outline that is not round, a shift or a side that bulges make it wider than any size.
    const widest = Array.from({ length: shape.segments.length + 1 }, (_, index) => index).find(
      (index) => formatLength(sizeOf(shape, index) * MEASURES.across, unit) === wide,
    );
    return (
      <>
        {size('high', shown(formatLength(height, unit), 'high'), null)}
        {size(
          'wide',
          shown(wide === deep ? wide : `${wide} × ${deep}`, 'wide'),
          widest === undefined
            ? null
            : () => {
                setPreferences({ measure: 'across' });
                onType(`size ${widest}`);
              },
        )}
      </>
    );
  };
  return (
    <div ref={ref} className="sizes" hidden>
      {sizes()}
    </div>
  );
}
