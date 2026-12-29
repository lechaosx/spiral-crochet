import { type DesignNode, type RowProfile, rowPoint } from '@spiral-crochet/core';
import { ChevronLeft, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import {
  addNode,
  canRemoveNode,
  measurePlacement,
  moveHandle,
  removeNode,
  resizeNode,
  setForm,
  setFullness,
  setJoint,
  setOffset,
  setSection,
  setSectionEverywhere,
  sizeOf,
  spaceNodes,
} from '../shape/edits.ts';
import {
  handleOf,
  nodesOf,
  normalAngle,
  type Placement,
  type Shape,
  type Side,
  sketchOf,
} from '../shape/nodes.ts';
import {
  canBeOval,
  formOf,
  LARGEST_BEND,
  type SectionForm,
  SMALLEST_BEND,
} from '../shape/sections.ts';
import { extentOf, isRoundOutline } from '../shape/view.ts';
import { Details } from '../ui/Details.tsx';
import { Choice, LengthField, NumberField, RangeField, Select } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength, MEASURES } from '../units.ts';
import { isSelected, type Selection } from './selection.ts';

export interface InspectorProps {
  readonly shape: Shape;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
  readonly onPreview: (shape: Shape | null) => void;
  readonly onCommit: (shape: Shape, joins?: string) => void;
  readonly around: readonly (number | null)[] | null;
}

export function Inspector(props: InspectorProps) {
  const { shape, selection, onSelect } = props;
  if (selection === null) return <Overview {...props} />;
  const { kind, index } = selection;
  const points = nodesOf(shape).length;
  const count = kind === 'point' ? points : points - 1;
  const turn = (by: number) => onSelect({ kind, index: index + by });
  return (
    <section className="inspector" aria-labelledby="inspector-title">
      <div className="inspector-head">
        <h2 id="inspector-title">
          {kind === 'point' ? `Point ${index + 1}` : `Between points ${index + 1} and ${index + 2}`}
        </h2>
        <button
          type="button"
          className="icon"
          disabled={index === 0}
          onClick={() => turn(-1)}
          title="Previous"
        >
          <ChevronLeft aria-hidden="true" />
          <span className="visually-hidden">Previous {kind}</span>
        </button>
        <button
          type="button"
          className="icon"
          disabled={index === count - 1}
          onClick={() => turn(1)}
          title="Next"
        >
          <ChevronRight aria-hidden="true" />
          <span className="visually-hidden">Next {kind}</span>
        </button>
        <button type="button" className="icon" onClick={() => onSelect(null)} title="All points">
          <X aria-hidden="true" />
          <span className="visually-hidden">Close, show all points</span>
        </button>
      </div>
      {kind === 'point' ? (
        <PointFields key={index} {...props} index={index} />
      ) : (
        <SectionFields key={index} {...props} index={index} />
      )}
    </section>
  );
}

/** All sizes at a glance, and a way to every point and section without the drawing. */
function Overview({ shape, selection, onSelect, around }: InspectorProps) {
  const [{ unit, measure }] = usePreferences();
  const sketch = sketchOf(shape);
  return (
    <section className="inspector" aria-labelledby="inspector-title">
      <h2 id="inspector-title">Points</h2>
      <p className="hint">
        Drag a point or a line on the drawing. Choose one to type exact sizes, or to add and remove
        points.
      </p>
      <ol className="overview">
        {nodesOf(shape).map((_, index) => (
          <li key={index}>
            {index > 0 && (
              <button
                type="button"
                className="between"
                aria-pressed={isSelected(selection, 'section', index - 1)}
                onClick={() => onSelect({ kind: 'section', index: index - 1 })}
              >
                <span>{describeForm(formOf(shape, index - 1))}</span>
                <span>{formatLength(sketch[index - 1].fabricMm, unit)} of fabric</span>
              </button>
            )}
            <button
              type="button"
              aria-pressed={isSelected(selection, 'point', index)}
              onClick={() => onSelect({ kind: 'point', index })}
            >
              <span className="number-badge">{index + 1}</span>
              <span>
                {formatLength(sizeOf(shape, index) * MEASURES[measure], unit)}{' '}
                {measure === 'radius' ? 'from the centre' : measure}
              </span>
              <span className="result">{stitchesAt(around, index)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

const stitchesAt = (around: InspectorProps['around'], index: number): string => {
  const count = around?.[index];
  return count ? `${count} stitches` : '';
};

function describeForm(form: SectionForm): string {
  if (form.kind === 'straight') return 'Straight';
  if (form.kind === 'free') return 'Free curve';
  return form.kind === 'round' || form.isCircle ? 'Arc' : 'Oval';
}

type FieldsProps = InspectorProps & { readonly index: number };

/** Undoing repeated steps together must not reach over to another point. */
const joinsFor = (kind: Selection['kind'], index: number, joins?: string) =>
  joins && `${kind} ${index}: ${joins}`;

function PointFields({ shape, index, onCommit, onPreview, onSelect, around }: FieldsProps) {
  const [{ unit, measure }, setPreferences] = usePreferences();
  const nodes = nodesOf(shape);
  const node = nodes[index];
  const last = nodes.length - 1;
  const { section, offset, fullness, tangent } = node;
  const commit = (next: Shape, joins?: string) => onCommit(next, joinsFor('point', index, joins));
  const isRound = isRoundOutline(section);
  const count = around?.[index];
  const size = sizeOf(shape, index);
  const sizeHint = [
    count && `Comes to ${count} stitches${index === 0 ? ' in the magic ring' : ' around'}.`,
    !isRound &&
      measure !== 'around' &&
      `Taken as if it were round, ${formatLength(size, unit)} around.`,
  ].filter(Boolean);
  return (
    <>
      <LengthField
        label="Size"
        mm={size * MEASURES[measure]}
        unit={unit}
        min={0}
        onCommit={(mm, joins) => commit(resizeNode(shape, index, mm / MEASURES[measure]), joins)}
        hint={sizeHint.join(' ')}
      >
        <Select
          label="Size is given"
          value={measure}
          options={[
            ['across', 'across'],
            ['around', 'around'],
            ['radius', 'from the centre'],
          ]}
          onChange={(value) => setPreferences({ measure: value })}
        />
      </LengthField>
      {index > 0 && (
        <DistanceField
          shape={shape}
          segment={index - 1}
          label={`Distance from point ${index}`}
          onCommit={commit}
        />
      )}
      {index > 0 && index < last && (
        <Choice
          label="The line passes through"
          value={tangent.kind === 'corner' ? 'corner' : 'smooth'}
          options={[
            { value: 'smooth', label: 'Smoothly' },
            { value: 'corner', label: 'With a corner' },
          ]}
          onChange={(joint) => commit(setJoint(shape, index, joint))}
        />
      )}
      <div className="details-group">
        <Details
          title="Direction of the curve"
          summary={
            tangent.kind === 'tangent' && index > 0 && index < last
              ? `${Math.round(tangent.angle)}°`
              : ''
          }
        >
          <p className="hint">
            What the small square handles do on the drawing. 0° runs along the centre line, 90°
            straight outward and −90° straight inward.
          </p>
          {index > 0 && <HandleFields {...{ shape, index, onCommit: commit }} side="in" />}
          {index < last && <HandleFields {...{ shape, index, onCommit: commit }} side="out" />}
        </Details>
        <Details title="Outline" summary={isRound ? 'Round' : 'Not round'}>
          <OutlineFields {...{ shape, index, onPreview }} onCommit={commit} />
        </Details>
        <Details
          title="Sideways shift"
          summary={
            offset.x === 0 && offset.y === 0
              ? 'None'
              : `${formatLength(Math.hypot(offset.x, offset.y), unit)}`
          }
        >
          <p className="hint">Moves this row off the centre line, for shapes that tilt or bend.</p>
          <LengthField
            label="To the right"
            mm={offset.x}
            unit={unit}
            min={-2000}
            max={2000}
            onCommit={(x, joins) => commit(setOffset(shape, index, { x }), joins)}
          />
          <LengthField
            label="To the back"
            mm={offset.y}
            unit={unit}
            min={-2000}
            max={2000}
            onCommit={(y, joins) => commit(setOffset(shape, index, { y }), joins)}
            hint="To the right as seen from the side."
          />
        </Details>
        <Details title="Extra fabric" summary={`${Math.round(fullness * 100)} %`}>
          <RangeField
            label="More stitches than lie flat"
            value={fullness * 100}
            suffix="%"
            min={0}
            max={300}
            slider={{ min: 0, max: 100 }}
            onPreview={(percent) => onPreview(setFullness(shape, index, percent / 100))}
            onCommit={(percent, joins) => commit(setFullness(shape, index, percent / 100), joins)}
            hint="Makes an edge wave or gather. It fades out towards the points next to this one."
          />
        </Details>
      </div>
      <button
        type="button"
        disabled={!canRemoveNode(shape)}
        onClick={() => {
          commit(removeNode(shape, index));
          onSelect(null);
        }}
      >
        <Trash2 aria-hidden="true" />
        Remove this point
      </button>
    </>
  );
}

function SectionFields({ shape, index, onCommit, onPreview, onSelect }: FieldsProps) {
  const form = formOf(shape, index);
  const commit = (next: Shape, joins?: string) => onCommit(next, joinsFor('section', index, joins));
  const shown = form.kind === 'oval' && form.isCircle ? 'round' : form.kind;
  const bulges =
    form.kind === 'round'
      ? form.bend > 0
        ? 'outward'
        : 'inward'
      : form.kind === 'oval' && form.bulges;
  const isOvalPossible = canBeOval(shape, index);
  const isInward = bulges === 'inward';
  const forms = {
    straight: { kind: 'straight' },
    round: { kind: 'round', bend: isInward ? -30 : 30 },
    oval: { kind: 'oval', bulges: isInward ? 'inward' : 'outward', isCircle: false },
  } as const satisfies Record<string, SectionForm>;
  return (
    <>
      <Choice<keyof typeof forms>
        label="Line"
        value={shown === 'free' ? null : shown}
        options={[
          { value: 'straight', label: 'Straight' },
          { value: 'round', label: 'Arc' },
          { value: 'oval', label: 'Oval', isDisabled: !isOvalPossible },
        ]}
        onChange={(kind) => commit(setForm(shape, index, forms[kind]))}
        hint={
          form.kind === 'free'
            ? 'It is a free curve now. Drag its two square handles to bend it.'
            : 'Drag one of its two square handles to make it a free curve.'
        }
      />
      {bulges && (
        <Choice
          label="Bulges"
          value={bulges}
          options={[
            { value: 'outward', label: 'Outward' },
            { value: 'inward', label: 'Inward' },
          ]}
          onChange={(value) => {
            const next: SectionForm =
              form.kind === 'round'
                ? { kind: 'round', bend: Math.abs(form.bend) * (value === 'outward' ? 1 : -1) }
                : { kind: 'oval', bulges: value, isCircle: false };
            commit(setForm(shape, index, next));
          }}
        />
      )}
      {form.kind === 'round' && (
        <RangeField
          label="Bend at each end"
          value={Math.abs(form.bend)}
          suffix="°"
          min={SMALLEST_BEND}
          max={LARGEST_BEND}
          onPreview={(degrees) =>
            onPreview(setForm(shape, index, { ...form, bend: Math.sign(form.bend) * degrees }))
          }
          onCommit={(degrees, joins) =>
            commit(setForm(shape, index, { ...form, bend: Math.sign(form.bend) * degrees }), joins)
          }
        />
      )}
      <DistanceField shape={shape} segment={index} label="Distance" onCommit={commit} />
      <button
        type="button"
        onClick={() => {
          commit(addNode(shape, index, 0.5));
          onSelect({ kind: 'point', index: index + 1 });
        }}
      >
        <Plus aria-hidden="true" />
        Add a point in the middle
      </button>
    </>
  );
}

interface DistanceFieldProps {
  readonly shape: Shape;
  readonly segment: number;
  readonly label: string;
  readonly onCommit: (shape: Shape, joins?: string) => void;
}

function DistanceField({ shape, segment, label, onCommit }: DistanceFieldProps) {
  const [{ unit }] = usePreferences();
  const { placement } = shape.segments[segment];
  const { curve, fabricMm } = sketchOf(shape)[segment];
  const rise = curve[3].z - curve[0].z;
  const isFabric = placement.kind === 'fabricLength';
  return (
    <LengthField
      label={label}
      mm={placement.mm}
      unit={unit}
      min={isFabric ? 1 : -2000}
      onCommit={(mm, joins) => onCommit(spaceNodes(shape, segment, mm), joins)}
      hint={
        isFabric
          ? `The length of fabric stays when sizes change. That is ${formatLength(rise, unit)} in height now.`
          : `The height stays when sizes change. That takes ${formatLength(fabricMm, unit)} of fabric now.`
      }
    >
      <Select<Placement['kind']>
        label={`${label} is measured`}
        value={placement.kind}
        options={[
          ['rise', 'in height'],
          ['fabricLength', 'along the fabric'],
        ]}
        onChange={(kind) => onCommit(measurePlacement(shape, segment, kind))}
      />
    </LengthField>
  );
}

interface HandleFieldsProps {
  readonly shape: Shape;
  readonly index: number;
  readonly side: Side;
  readonly onCommit: (shape: Shape, joins?: string) => void;
}

function HandleFields({ shape, index, side, onCommit }: HandleFieldsProps) {
  const [{ unit }] = usePreferences();
  const { curve } = sketchOf(shape)[side === 'in' ? index - 1 : index];
  const [from, to, sign] = side === 'in' ? [curve[3], curve[2], -1] : [curve[0], curve[1], 1];
  const [dr, dz] = [sign * (to.r - from.r), sign * (to.z - from.z)];
  const angle = normalAngle(
    handleOf(nodesOf(shape)[index], side)?.angle ?? (Math.atan2(dr, dz) * 180) / Math.PI,
  );
  const length = Math.hypot(dr, dz);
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
    <div className="pair">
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

interface OutlineFieldsProps {
  readonly shape: Shape;
  readonly index: number;
  readonly onPreview: (shape: Shape) => void;
  readonly onCommit: (shape: Shape, joins?: string) => void;
}

function OutlineFields({ shape, index, onPreview, onCommit }: OutlineFieldsProps) {
  const [{ unit }] = usePreferences();
  const { section } = nodesOf(shape)[index];
  const sketch = sketchOf(shape);
  const row =
    index === 0 ? sketch[0].rows[0] : (sketch[index - 1].rows.at(-1) ?? sketch[0].rows[0]);
  const [front, side] = [extentOf(row, shape, 'front'), extentOf(row, shape, 'side')];
  const isRound = isRoundOutline(section);
  const range = (
    label: string,
    key: keyof DesignNode['section'],
    factor: number,
    rest: { min: number; max: number; suffix: string; step?: number; digits?: number } & Partial<{
      slider: { min: number; max: number };
      hint: string;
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
        <OutlinePicture row={row} lobes={shape.lobes} />
        <p className="hint">
          Seen from the start of the work. {formatLength(front.right - front.left, unit)} wide and{' '}
          {formatLength(side.right - side.left, unit)} deep. The size around stays the same.
        </p>
      </div>
      {range('Width to depth', 'aspect', 1, {
        min: 0.1,
        max: 10,
        slider: { min: 0.3, max: 3 },
        step: 0.05,
        digits: 2,
        suffix: ': 1',
      })}
      {range('Square', 'squareness', 100 / 0.99, { min: 0, max: 100, suffix: '%' })}
      {range('Lobes', 'lobeDepth', 100, {
        min: 0,
        max: 90,
        suffix: '%',
        hint: 'How far they stand out, like petals.',
      })}
      {section.lobeDepth > 0 && (
        <NumberField
          label="Number of lobes on the whole object"
          value={shape.lobes}
          suffix=""
          min={2}
          max={24}
          onCommit={(value, joins) => onCommit({ ...shape, lobes: Math.round(value) }, joins)}
        />
      )}
      {!isRound &&
        range('Turned', 'twist', 1, {
          min: -720,
          max: 720,
          slider: { min: -180, max: 180 },
          suffix: '°',
          hint: 'The object twists if the points next to this one are turned less.',
        })}
      <button
        type="button"
        onClick={() => {
          const { aspect, squareness, lobeDepth } = section;
          onCommit(setSectionEverywhere(shape, { aspect, squareness, lobeDepth }));
        }}
      >
        Use this outline at every point
      </button>
    </>
  );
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
      <title>Outline at this point</title>
      <line x1="-48" y1="0" x2="48" y2="0" />
      <line x1="0" y1="-48" x2="0" y2="48" />
      <polygon points={path.join(' ')} />
    </svg>
  );
}
