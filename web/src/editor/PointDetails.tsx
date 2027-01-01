import { type DesignNode, type RowProfile, rowPoint } from '@spiral-crochet/core';
import { setFullness, setOffset, setSection, setSectionEverywhere } from '../shape/edits.ts';
import { nodesOf, type Shape } from '../shape/nodes.ts';
import { rowAt } from '../shape/outline.ts';
import { extentOf, isRoundOutline } from '../shape/view.ts';
import { Details } from '../ui/Details.tsx';
import { LengthField, RangeField } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength, type Unit } from '../units.ts';

interface PointDetailsProps {
  readonly shape: Shape;
  readonly index: number;
  readonly onPreview: (shape: Shape | null) => void;
  readonly onCommit: (shape: Shape, joins?: string) => void;
  /** Some of the object is crocheted, and what holds for all of it stays. */
  readonly isBegun: boolean;
}

/** What few objects need, for the row at a point. */
export function PointDetails(props: PointDetailsProps) {
  const { shape, index, onPreview, onCommit, isBegun } = props;
  const [{ unit }] = usePreferences();
  const { section, offset, fullness } = nodesOf(shape)[index];
  const isShifted = offset.x !== 0 || offset.y !== 0;
  return (
    <div className="more">
      <Details title="Extra fabric" summary={`${Math.round(fullness * 100)} %`}>
        <RangeField
          label="More stitches than lie flat"
          value={fullness * 100}
          suffix="%"
          min={0}
          max={300}
          slider={{ min: 0, max: 100 }}
          onPreview={(percent) => onPreview(setFullness(shape, index, percent / 100))}
          onCommit={(percent, joins) => onCommit(setFullness(shape, index, percent / 100), joins)}
        />
      </Details>
      <Details
        title="Outline"
        summary={isRoundOutline(section) ? 'Round' : extentText(shape, index, unit)}
      >
        <OutlineFields {...{ shape, index, onPreview, onCommit, isBegun }} />
      </Details>
      <Details
        title="Sideways shift"
        summary={isShifted ? formatLength(Math.hypot(offset.x, offset.y), unit) : 'None'}
      >
        <div className="pair room">
          <LengthField
            label="To the right"
            mm={offset.x}
            unit={unit}
            min={-2000}
            max={2000}
            onCommit={(x, joins) => onCommit(setOffset(shape, index, { x }), joins)}
          />
          <LengthField
            label="To the back"
            mm={offset.y}
            unit={unit}
            min={-2000}
            max={2000}
            onCommit={(y, joins) => onCommit(setOffset(shape, index, { y }), joins)}
          />
        </div>
      </Details>
    </div>
  );
}

function OutlineFields({ shape, index, onPreview, onCommit, isBegun }: PointDetailsProps) {
  const [{ unit }] = usePreferences();
  const { section } = nodesOf(shape)[index];
  const range = (
    label: string,
    key: keyof DesignNode['section'],
    factor: number,
    rest: { min: number; max: number; suffix: string; step?: number; digits?: number } & Partial<{
      slider: { min: number; max: number };
    }>,
  ) => (
    <RangeField
      {...rest}
      label={label}
      value={section[key] * factor}
      onPreview={(value) => onPreview(setSection(shape, index, { [key]: value / factor }))}
      onCommit={(value, joins) =>
        onCommit(setSection(shape, index, { [key]: value / factor }), joins)
      }
    />
  );
  return (
    <>
      <div className="outline">
        <OutlinePicture row={rowAt(shape, index)} lobes={shape.lobes} />
        <p>{extentText(shape, index, unit)}</p>
      </div>
      {range('Width to depth', 'aspect', 1, {
        min: 0.1,
        max: 10,
        slider: { min: 0.3, max: 3 },
        step: 0.05,
        digits: 2,
        suffix: ': 1',
      })}
      {range('Square', 'squareness', 100 / 0.99, {
        min: 0,
        max: 100,
        suffix: '%',
      })}
      <button
        type="button"
        disabled={isBegun}
        onClick={() => {
          const { aspect, squareness, lobeDepth } = section;
          onCommit(setSectionEverywhere(shape, { aspect, squareness, lobeDepth }));
        }}
      >
        Use this outline everywhere
      </button>
    </>
  );
}

/** How wide and how deep the row at a point is. */
function extentText(shape: Shape, index: number, unit: Unit): string {
  const row = rowAt(shape, index);
  return (['front', 'side'] as const)
    .map((seenFrom) => extentOf(row, shape, seenFrom))
    .map(({ left, right }) => formatLength(right - left, unit))
    .join(' × ');
}

function OutlinePicture({ row, lobes }: { readonly row: RowProfile; readonly lobes: number }) {
  // A row at the centre line has a shape too, though no size.
  const drawn = { ...row, x: 0, y: 0, scale: row.radius > 0 ? row.scale : 1 };
  const points = Array.from({ length: 240 }, (_, i) =>
    rowPoint(drawn, lobes, (2 * Math.PI * i) / 240),
  );
  const reach = Math.max(1e-6, ...points.map(({ x, y }) => Math.max(Math.abs(x), Math.abs(y))));
  const path = points.map(
    ({ x, y }) => `${((x / reach) * 44).toFixed(1)},${((-y / reach) * 44).toFixed(1)}`,
  );
  return (
    <svg viewBox="-50 -50 100 100" role="img">
      <title>Outline of this row</title>
      <line x1="-48" y1="0" x2="48" y2="0" />
      <line x1="0" y1="-48" x2="0" y2="48" />
      <polygon points={path.join(' ')} />
    </svg>
  );
}
