import { type Join, type JoinObstacle, partNames, type SideCurve } from '@spiral-crochet/core';
import { Pin, Scissors, Trash2 } from 'lucide-react';
import { type ReactNode, useDeferredValue, useMemo } from 'react';
import { nameNode } from '../pattern/wording.ts';
import {
  addNode,
  arcOf,
  bulgeOf,
  canBeOval,
  canRemoveNode,
  fabricOf,
  hasRoomFor,
  hasRoomToTurn,
  measurePlacement,
  resizeEven,
  riseOf,
  setCurve,
  setFabricLength,
  setJoin,
  setOffset,
  setRise,
  sizeOf,
  turnOver,
  whyNotJoined,
} from '../shape/edits.ts';
import { nodesOf, type Placement, type Shape, sketchOf } from '../shape/nodes.ts';
import { isRoundOutline } from '../shape/view.ts';
import { Choice, LengthField, NameField, Why } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { CloseButton, useOpened } from '../ui/Sheet.tsx';
import { ExtraFabric, OutlineFields } from './OutlineFields.tsx';
import { Picture, SIDES, SideChoice } from './SideChoice.tsx';
import { isPointLocked, nameOfPoint, type Topic } from './selection.ts';

interface PanelProps {
  readonly shape: Shape;
  readonly onPreview: (shape: Shape | null) => void;
  readonly onCommit: (shape: Shape, joins?: string) => void;
  /** Parts that are crocheted, or begun, and stay as they are. */
  readonly begun: number;
  /** Removes what the panel is about. */
  readonly onRemove: () => void;
  readonly onClose: () => void;
}

interface PartPanelProps extends PanelProps {
  /** The shape without a drag that is still going on, for what takes long to find out. */
  readonly settled: Shape;
  /** A shape in which what is begun stays as it is drawn. Null if it cannot. */
  readonly keepBegun: (shape: Shape) => Shape | null;
  readonly part: number;
  readonly onTopic: (topic: Topic) => void;
}

/** Why none of it can be changed. */
const Locked = () => <p className="settled">Crocheted already</p>;

/** Everything about a part. */
export function PartPanel(props: PartPanelProps) {
  const { shape, part, onCommit, onPreview, onTopic, onRemove, onClose, begun } = props;
  const [{ unit }] = usePreferences();
  const segment = shape.segments[part];
  const names = partNames(shape);
  const end = part + 1;
  // Undoing repeated steps together must not reach over to another part.
  const commit = (next: Shape, joins?: string) => onCommit(next, joins && `part ${part}: ${joins}`);
  const { kind: kept } = segment.placement;
  const press = useOpened(onClose);
  const pin = (kind: Placement['kind'], name: string) => (
    <button
      type="button"
      className="quiet pin"
      aria-pressed={kept === kind}
      aria-label={`Keep the ${name}`}
      title={`Keep the ${name} when something else changes`}
      onClick={() => kept !== kind && commit(measurePlacement(shape, part, kind))}
    >
      <Pin aria-hidden="true" />
    </button>
  );
  return (
    <section className="panel part-panel" aria-labelledby="part-title" onKeyDown={press}>
      <h2 id="part-title" className="visually-hidden">
        {names[part]}
      </h2>
      <div className="heading">
        <NameField
          label="Name of the part"
          name={names[part]}
          key={part}
          onRename={(name) => {
            const segments = shape.segments.with(part, { ...segment, name: name.trim() || null });
            commit({ ...shape, segments });
          }}
        />
        <CloseButton onClose={onClose} />
      </div>
      {part < begun && <Locked />}
      <fieldset key={part} className="lockable" disabled={part < begun}>
        <SizeFields {...{ shape, index: end, onCommit: commit }} where="its end" />
        <div className="pair">
          <LengthField
            label="Length"
            mm={fabricOf(shape, part)}
            unit={unit}
            min={1}
            corner={pin('fabricLength', 'length')}
            onCommit={(mm, joins) => commit(setFabricLength(shape, part, mm), joins)}
          />
          <LengthField
            label="Height"
            mm={riseOf(shape, part)}
            unit={unit}
            min={-2000}
            corner={pin('rise', 'height')}
            onCommit={(mm, joins) => commit(setRise(shape, part, mm), joins)}
          />
        </div>
        <CurveFields {...props} onCommit={commit} />
        <ExtraFabric {...{ shape, index: end, onPreview, onCommit: commit }} />
        <OutlineFields
          {...{ shape, index: end, onPreview, onCommit: commit, isBegun: begun > 0 }}
          title="Outline at its end"
        />
        <div className="actions">
          <button
            type="button"
            onClick={({ currentTarget }) => {
              // A second press would split the half, or meet its fields.
              currentTarget.closest('.panel')?.animate({ pointerEvents: ['none', 'none'] }, 600);
              commit(addNode(shape, part, 0.5));
              onTopic({ kind: 'section', index: part });
            }}
          >
            <Scissors aria-hidden="true" />
            Split in two
          </button>
          <RemoveButton {...{ shape, onRemove }} />
        </div>
      </fieldset>
    </section>
  );
}

function RemoveButton({ shape, onRemove }: Pick<PanelProps, 'shape' | 'onRemove'>) {
  const isOnly = !canRemoveNode(shape);
  return (
    <>
      <button
        type="button"
        aria-disabled={isOnly || undefined}
        aria-describedby={isOnly ? 'only-part' : undefined}
        onClick={() => !isOnly && onRemove()}
      >
        <Trash2 aria-hidden="true" />
        Remove
      </button>
      {isOnly && <Why id="only-part">It is the only part.</Why>}
    </>
  );
}

interface PointPanelProps extends PanelProps {
  readonly index: number;
}

/** A point between two parts, or where the first one begins or the last one ends. */
export function PointPanel({ index, ...props }: PointPanelProps) {
  const { shape, onCommit, onPreview, begun, onRemove, onClose } = props;
  const [{ unit }] = usePreferences();
  const commit = (next: Shape, joins?: string) =>
    onCommit(next, joins && `point ${index}: ${joins}`);
  const press = useOpened(onClose);
  const isLocked = isPointLocked(index, begun);
  const { offset } = nodesOf(shape)[index];
  const shift = (label: string, key: 'x' | 'y') => (
    <LengthField
      label={label}
      mm={offset[key]}
      unit={unit}
      min={-2000}
      max={2000}
      onCommit={(mm, joins) => commit(setOffset(shape, index, { [key]: mm }), joins)}
    />
  );
  return (
    <section className="panel part-panel" aria-labelledby="part-title" onKeyDown={press}>
      <div className="heading">
        <h2 id="part-title">{nameOfPoint(shape, index)}</h2>
        <CloseButton onClose={onClose} />
      </div>
      {isLocked && <Locked />}
      <fieldset key={index} className="lockable" disabled={isLocked}>
        <SizeFields {...{ shape, index, onCommit: commit }} />
        {index > 0 && index < shape.segments.length && (
          <JoinField {...{ shape, index, onCommit: commit }} />
        )}
        {/* That of the others belongs to the part that ends there. */}
        {index === 0 && <ExtraFabric {...{ shape, index, onPreview, onCommit: commit }} />}
        <OutlineFields
          {...{ shape, index, onPreview, onCommit: commit, isBegun: begun > 0 }}
          title="Outline"
        />
        <div className="pair">
          {shift('To the right', 'x')}
          {shift('To the back', 'y')}
        </div>
        <div className="actions">
          <RemoveButton {...{ shape, onRemove }} />
        </div>
      </fieldset>
    </section>
  );
}

interface SizeFieldsProps extends Pick<PanelProps, 'shape' | 'onCommit'> {
  readonly index: number;
  /** What it is the size of, if that is not what the panel is about. */
  readonly where?: string;
}

/** The size of a row, around and across at once. */
function SizeFields({ shape, index, where, onCommit }: SizeFieldsProps) {
  const [{ unit }] = usePreferences();
  const mm = sizeOf(shape, index);
  const isRound = isRoundOutline(nodesOf(shape)[index].section);
  const resize = (next: number, joins?: string) => onCommit(resizeEven(shape, index, next), joins);
  const labelled = (label: string) => (where === undefined ? label : `${label} ${where}`);
  return (
    <div className="pair">
      <LengthField label={labelled('Around')} mm={mm} unit={unit} min={0} onCommit={resize} />
      <LengthField
        label={isRound ? labelled('Across') : 'Across, if round'}
        mm={mm / Math.PI}
        unit={unit}
        min={0}
        onCommit={(across, joins) => resize(across * Math.PI, joins)}
      />
    </div>
  );
}

type CurveFieldsProps = Pick<
  PartPanelProps,
  'shape' | 'settled' | 'part' | 'begun' | 'keepBegun' | 'onCommit'
>;

const BLOCKED: Record<'no-room' | 'begun', (begun: string) => string> = {
  'no-room': () => 'Would run into the centre line or through another side.',
  begun: (name) => `Would change ${name}, which is crocheted.`,
};

/** What keeps a side from being each kind of curve, and from bulging the other way, in words. */
function useCurveObstacles({ settled, part, begun, keepBegun }: CurveFieldsProps) {
  const shape = useDeferredValue(settled);
  return useMemo(() => {
    const reasons = new Map<SideCurve['kind'] | 'turned', string>();
    if (part < begun || part >= shape.segments.length) return reasons;
    const lastBegun = partNames(shape)[begun - 1];
    const look = (what: SideCurve['kind'] | 'turned', hasRoom: boolean, made: () => Shape) => {
      if (!hasRoom) reasons.set(what, BLOCKED['no-room'](lastBegun));
      else if (begun > 0 && keepBegun(made()) === null) {
        reasons.set(what, BLOCKED.begun(lastBegun));
      }
    };
    for (const kind of Object.keys(SIDES) as SideCurve['kind'][]) {
      if (kind === 'oval' && !canBeOval(shape, part)) {
        reasons.set(kind, 'Needs two ends that differ in height and in size.');
      } else look(kind, hasRoomFor(shape, part, kind), () => setCurve(shape, part, kind));
    }
    if (arcOf(shape, part)?.isOwn === false) {
      reasons.set('turned', 'Its bend follows from the side that it runs on from.');
    } else look('turned', hasRoomToTurn(shape, part), () => turnOver(shape, part));
    return reasons;
  }, [shape, part, begun, keepBegun]);
}

function CurveFields(props: CurveFieldsProps) {
  const { shape, part, onCommit } = props;
  const obstacles = useCurveObstacles(props);
  const { kind } = shape.segments[part].curve;
  const bulges = bulgeOf(shape, part);
  const whyNot = (wanted: SideCurve['kind'] | 'turned') =>
    wanted === kind ? null : (obstacles.get(wanted) ?? null);
  const canBulge = kind === 'oval' || arcOf(shape, part) !== null;
  return (
    <SideChoice
      label="Curve"
      value={kind}
      whyNot={whyNot}
      onChange={(next) => onCommit(setCurve(shape, part, next))}
      corner={
        canBulge && (
          <Corner>
            <Choice
              label="Bulges"
              value={bulges}
              options={(
                [
                  ['outward', 'Out'],
                  ['inward', 'In'],
                ] as const
              ).map(([value, label]) => ({
                value,
                label,
                why: value === bulges ? null : whyNot('turned'),
              }))}
              onChange={() => onCommit(turnOver(shape, part))}
            />
          </Corner>
        )
      }
    />
  );
}

/** Stands in the line of a heading, so that nothing below it moves when it comes. */
const Corner = ({ children }: { readonly children: ReactNode }) => (
  <div className="corner">{children}</div>
);

const JOINS: Record<Join, { readonly label: string; readonly path: string }> = {
  corner: { label: 'Corner', path: 'M4 18 17 4 30 18' },
  smooth: { label: 'Smooth', path: 'M4 18C8 8 12 4 17 4S28 6 30 18' },
  'extra-smooth': { label: 'Extra smooth', path: 'M4 18C9 4 25 4 30 18' },
};

/** Why the sides beside a point cannot be joined in a way. */
function explainObstacle(obstacle: JoinObstacle | { kind: 'no-room' }, shape: Shape): string {
  switch (obstacle.kind) {
    case 'not-in-line':
      return 'Two straight sides meet at an angle.';
    case 'no-free-side':
      return 'One of the two sides has to be free.';
    case 'arc-is-taken':
      return `The round side already follows the one at ${nameNode(shape, obstacle.node)}.`;
    case 'too-far-to-turn':
      return 'The round or oval side would have to bend too far.';
    case 'no-room':
      return 'A side would run into the centre line or through another.';
    case 'length-is-fixed':
      return `The fabric of ${partNames(shape)[obstacle.segment]} is too short for it.`;
  }
}

interface JoinFieldProps extends Pick<PanelProps, 'shape' | 'onCommit'> {
  readonly index: number;
}

/** How the two sides beside a point meet. */
function JoinField({ shape, index, onCommit }: JoinFieldProps) {
  // Finding out takes longer than drawing, and must not hold up a drag.
  const settled = useDeferredValue(shape);
  const obstacles = useMemo(() => {
    const isInner = index < settled.segments.length;
    const find = (wanted: Join) => (isInner ? whyNotJoined(settled, index, wanted) : null);
    return { corner: null, smooth: find('smooth'), 'extra-smooth': find('extra-smooth') };
  }, [settled, index]);
  const { join } = nodesOf(shape)[index];
  const isMet = sketchOf(shape)[index - 1].join === join;
  const whyNot = (kind: Join) => {
    const obstacle = kind === join && isMet ? null : obstacles[kind];
    if (obstacle === null) return null;
    const reason = explainObstacle(obstacle, shape);
    return kind === join ? `Does not hold now. ${reason}` : reason;
  };
  return (
    <Choice
      label="Join"
      value={join}
      options={(Object.keys(JOINS) as Join[]).map((kind) => ({
        value: kind,
        label: JOINS[kind].label,
        picture: <Picture path={JOINS[kind].path} />,
        why: whyNot(kind),
      }))}
      onChange={(value) => onCommit(setJoin(shape, index, value))}
    />
  );
}
