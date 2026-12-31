import { type DesignNode, type RowProfile, rowPoint } from '@spiral-crochet/core';
import {
  drawnHandle,
  moveHandle,
  setFullness,
  setOffset,
  setSection,
  setSectionEverywhere,
} from '../shape/edits.ts';
import { nodesOf, type Shape, type Side } from '../shape/nodes.ts';
import { rowAt } from '../shape/outline.ts';
import { extentOf, isRoundOutline } from '../shape/view.ts';
import { Details } from '../ui/Details.tsx';
import { LengthField, NumberField, RangeField } from '../ui/fields.tsx';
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
  const handles = (['in', 'out'] as const).flatMap((side) => {
    const drawn = drawnHandle(shape, index, side);
    return drawn === null ? [] : [{ side, angle: drawn.angle }];
  });
  const isShifted = offset.x !== 0 || offset.y !== 0;
  return (
    <div className="more">
      <Details
        title="Extra fabric"
        summary={`${Math.round(fullness * 100)} %`}
        help={<p>Makes an edge wave or gather. It fades out towards the next ends.</p>}
      >
        <RangeField
          label="More stitches than lie flat"
          value={fullness * 100}
          suffix="%"
          min={0}
          max={300}
          slider={{ min: 0, max: 100 }}
          onPreview={(percent) => onPreview(setFullness(shape, index, percent / 100))}
          onCommit={(percent, joins) => onCommit(setFullness(shape, index, percent / 100), joins)}
          hint=""
        />
      </Details>
      <Details
        title="Outline"
        summary={isRoundOutline(section) ? 'Round' : extentText(shape, index, unit)}
        help={
          <>
            <p>The row at this point from above. The size around stays the same.</p>
            <p>Lobes stand out like petals.</p>
            <p>The object twists if the ends next to this one are turned less.</p>
          </>
        }
      >
        <OutlineFields {...{ shape, index, onPreview, onCommit, isBegun }} />
      </Details>
      <Details
        title="Sideways shift"
        summary={isShifted ? formatLength(Math.hypot(offset.x, offset.y), unit) : 'None'}
        help={<p>Moves this row off the centre line, for shapes that tilt or bend.</p>}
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
      <Details
        title="Direction of the curve"
        summary={handles.length > 0 ? `${Math.round(handles[0].angle)}°` : 'None'}
        help={
          <p>
            What the square handles of a free side do in the drawing. 0° runs along the centre line,
            90° straight outward and −90° straight inward.
          </p>
        }
      >
        {handles.map(({ side }) => (
          <HandleFields key={side} {...{ shape, index, side, onCommit }} />
        ))}
      </Details>
    </div>
  );
}

interface HandleFieldsProps extends Omit<PointDetailsProps, 'onPreview' | 'isBegun'> {
  readonly side: Side;
}

function HandleFields({ shape, index, side, onCommit }: HandleFieldsProps) {
  const [{ unit }] = usePreferences();
  const drawn = drawnHandle(shape, index, side);
  if (drawn === null) return null;
  const { from, angle, length } = drawn;
  const sign = side === 'in' ? -1 : 1;
  const set = (degrees: number, mm: number, joins?: string) => {
    const radians = (degrees * Math.PI) / 180;
    const end = {
      r: from.r + sign * mm * Math.sin(radians),
      z: from.z + sign * mm * Math.cos(radians),
    };
    onCommit(moveHandle(shape, index, side, end), joins);
  };
  const place = side === 'in' ? 'before' : 'after';
  return (
    <div className="pair room">
      <NumberField
        label={`Direction ${place}`}
        value={angle}
        suffix="°"
        min={-180}
        max={180}
        digits={1}
        onCommit={(degrees, joins) => set(degrees, length, joins)}
      />
      <LengthField
        label={`Pull ${place}`}
        mm={length}
        unit={unit}
        min={0.5}
        onCommit={(mm, joins) => set(angle, mm, joins)}
      />
    </div>
  );
}

function OutlineFields({ shape, index, onPreview, onCommit, isBegun }: PointDetailsProps) {
  const [{ unit }] = usePreferences();
  const { section } = nodesOf(shape)[index];
  const isRound = isRoundOutline(section);
  const range = (
    label: string,
    key: keyof DesignNode['section'],
    factor: number,
    rest: { min: number; max: number; suffix: string; step?: number; digits?: number } & Partial<{
      slider: { min: number; max: number };
      hint: string;
      isDisabled: boolean;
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
        hint: '',
      })}
      {range('Square', 'squareness', 100 / 0.99, {
        min: 0,
        max: 100,
        suffix: '%',
        hint: '',
      })}
      {range('Lobes', 'lobeDepth', 100, {
        min: 0,
        max: 90,
        suffix: '%',
        hint: '',
      })}
      <NumberField
        label="Number of lobes on the whole object"
        value={shape.lobes}
        suffix=""
        min={2}
        max={24}
        isDisabled={isBegun || section.lobeDepth === 0}
        hint=""
        onCommit={(value, joins) => onCommit({ ...shape, lobes: Math.round(value) }, joins)}
      />
      {range('Turned', 'twist', 1, {
        min: -720,
        max: 720,
        slider: { min: -180, max: 180 },
        suffix: '°',
        hint: '',
        isDisabled: isRound,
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
