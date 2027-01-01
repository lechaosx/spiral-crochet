import { nameNode } from '../pattern/wording.ts';
import { resizeEven, sizeOf } from '../shape/edits.ts';
import { type OutlineAxis, reachOf, stretchesOf, stretchOutline } from '../shape/outline.ts';
import { usePreferences } from '../ui/preferences.ts';
import { MEASURES, type Measure } from '../units.ts';
import type { DrawingProps } from './Drawing.tsx';
import type { SizeTag } from './SizeTags.tsx';
import { isPointLocked, isSelected } from './selection.ts';

/** The row at a point, whose sizes stand on a drawing. */
interface RowTagProps
  extends Pick<DrawingProps, 'shape' | 'selection' | 'onSelect' | 'onCommit' | 'begun'> {
  readonly index: number;
  readonly y: number;
}

/** What the sizes of a row have in common. */
const tagOf = ({ shape, selection, onSelect, begun, index, y }: RowTagProps) => ({
  y,
  isChosen: isSelected(selection, 'point', index),
  isLocked: isPointLocked(index, begun),
  onChoose: () => onSelect({ kind: 'point', index }),
  where: `at ${nameNode(shape, index)}`,
});

/** How large it is around, or across if it were round. */
export function aroundTag(props: RowTagProps & { readonly measure: Measure }): SizeTag {
  const { shape, onCommit, index, measure } = props;
  const { where, ...tag } = tagOf(props);
  return {
    ...tag,
    key: `size ${index}`,
    label: `${measure === 'around' ? 'Around' : 'Across'} ${where}`,
    mm: sizeOf(shape, index) * MEASURES[measure],
    least: 0,
    place: 'right',
    onCommit: (mm, joins) => onCommit(resizeEven(shape, index, mm / MEASURES[measure]), joins),
  };
}

/** How wide or how deep it is, which changes its form and leaves it as long around. */
export function axisTag(
  props: RowTagProps & { readonly axis: OutlineAxis; readonly x: number },
): readonly SizeTag[] {
  const { shape, onCommit, index, axis, x } = props;
  // What is closed has no form to change.
  if (sizeOf(shape, index) === 0) return [];
  const { where, ...tag } = tagOf(props);
  const { least, most } = stretchesOf(shape, index, axis);
  return [
    {
      ...tag,
      key: `${axis} ${index}`,
      label: `${axis === 'width' ? 'Width' : 'Depth'} ${where}`,
      mm: 2 * reachOf(shape, index, axis),
      // The line that it stands on shows what it belongs to.
      isChosen: false,
      least: 2 * least,
      most: 2 * most,
      place: { x },
      onCommit: (mm, joins) => onCommit(stretchOutline(shape, index, axis, mm / 2), joins),
    },
  ];
}

/** Says what the sizes of the rows are, and changes that with a press. */
export function MeasureHead({ left }: { readonly left: number }) {
  const [{ unit, measure }, setPreferences] = usePreferences();
  const other = measure === 'around' ? 'across' : 'around';
  return (
    <button
      type="button"
      className="tag-head in-right"
      style={{ left }}
      title={`Show sizes ${other}`}
      onClick={() => setPreferences({ measure: other })}
    >
      {unit} {measure}
    </button>
  );
}
