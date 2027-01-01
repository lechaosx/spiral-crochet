import type { DesignNode } from '@spiral-crochet/core';
import { setFullness, setSection, setSectionEverywhere } from '../shape/edits.ts';
import { nodesOf, type Shape } from '../shape/nodes.ts';
import { RangeField } from '../ui/fields.tsx';

interface RowProps {
  readonly shape: Shape;
  /** The point whose row it is about. */
  readonly index: number;
  readonly onPreview: (shape: Shape | null) => void;
  readonly onCommit: (shape: Shape, joins?: string) => void;
}

/** How many more stitches there are than would lie flat. */
export function ExtraFabric({ shape, index, onPreview, onCommit }: RowProps) {
  const withPercent = (percent: number) => setFullness(shape, index, percent / 100);
  return (
    <div className="in-line">
      <RangeField
        label="Extra fabric"
        value={nodesOf(shape)[index].fullness * 100}
        suffix="%"
        min={0}
        max={300}
        slider={{ min: 0, max: 100 }}
        onPreview={(percent) => onPreview(withPercent(percent))}
        onCommit={(percent, joins) => onCommit(withPercent(percent), joins)}
      />
    </div>
  );
}

interface OutlineFieldsProps extends RowProps {
  readonly title: string;
  /** Some of the object is crocheted, and what holds for all of it stays. */
  readonly isBegun: boolean;
}

/** What form a row has, seen from above. */
export function OutlineFields(props: OutlineFieldsProps) {
  const { shape, index, onPreview, onCommit, isBegun, title } = props;
  const nodes = nodesOf(shape);
  const { section } = nodes[index];
  const isEverywhere = nodes.every(
    ({ section: { aspect, squareness } }) =>
      aspect === section.aspect && squareness === section.squareness,
  );
  const range = (
    key: keyof DesignNode['section'],
    factor: number,
    field: Omit<Parameters<typeof RangeField>[0], 'value' | 'onPreview' | 'onCommit'>,
  ) => {
    const withValue = (value: number) => setSection(shape, index, { [key]: value / factor });
    return (
      <RangeField
        {...field}
        value={section[key] * factor}
        onPreview={(value) => onPreview(withValue(value))}
        onCommit={(value, joins) => onCommit(withValue(value), joins)}
      />
    );
  };
  return (
    <section className="outline in-line">
      <h3>{title}</h3>
      {!isEverywhere && !isBegun && (
        <div className="corner">
          <button
            type="button"
            className="quiet"
            onClick={() => onCommit(setSectionEverywhere(shape, section))}
          >
            Use everywhere
          </button>
        </div>
      )}
      {range('aspect', 1, {
        label: 'Width to depth',
        min: 0.1,
        max: 10,
        slider: { min: 0.3, max: 3 },
        step: 0.05,
        digits: 2,
        suffix: ': 1',
      })}
      {range('squareness', 100 / 0.99, { label: 'Square', min: 0, max: 100, suffix: '%' })}
    </section>
  );
}
