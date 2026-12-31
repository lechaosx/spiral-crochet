import {
  type Join,
  type JoinObstacle,
  LARGEST_BEND,
  partNames,
  type SideCurve,
} from '@spiral-crochet/core';
import { Lock, Scissors, Trash2 } from 'lucide-react';
import { useDeferredValue, useMemo } from 'react';
import type { PatternSummary } from '../pattern/summary.ts';
import { nameNode } from '../pattern/wording.ts';
import type { KnownSize } from '../projects/material.ts';
import {
  addNode,
  arcOf,
  bulgeOf,
  canBeOval,
  canRemoveNode,
  fabricOf,
  hasRoomFor,
  hasRoomToTurn,
  isEven,
  letGo,
  makeEven,
  measurePlacement,
  removePart,
  reshaped,
  resizeEven,
  riseOf,
  SMALLEST_BEND,
  setCurve,
  setJoin,
  sizeOf,
  spaceNodes,
  turnOver,
  whyNotJoined,
} from '../shape/edits.ts';
import { nodesOf, type Placement, type Shape, sketchOf } from '../shape/nodes.ts';
import { rowAt } from '../shape/outline.ts';
import { extentOf, isRoundOutline } from '../shape/view.ts';
import { Choice, LengthField, NameField, NumberField } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength } from '../units.ts';
import { PointDetails } from './PointDetails.tsx';
import { Picture, SIDES, SideChoice } from './SideChoice.tsx';
import type { Topic } from './selection.ts';

export interface PanelProps {
  readonly shape: Shape;
  readonly onPreview: (shape: Shape | null) => void;
  readonly onCommit: (shape: Shape, joins?: string) => void;
  /** Stitches at each point, where they are known. */
  readonly around: PatternSummary['around'] | null;
  readonly isBusy: boolean;
  /** Parts that are crocheted, or begun, and stay as they are. */
  readonly begun: number;
}

interface PartPanelProps extends PanelProps {
  /** The shape without a drag that is still going on, for what takes long to find out. */
  readonly settled: Shape;
  /** A shape in which what is begun stays as it is drawn. Null if it cannot. */
  readonly keepBegun: (shape: Shape) => Shape | null;
  readonly part: number;
  /** Which of the two things that belong to a part is chosen in the drawing. */
  readonly chosen: 'side' | 'end';
  readonly stitchWidth: KnownSize;
  readonly rowHeight: number;
  readonly onTopic: (topic: Topic) => void;
}

const LOCKED =
  'It is crocheted, or begun, and stays as it is. The parts after it can still change.';

/** Everything about one part. All of it stays in its place whatever the part is like. */
export function PartPanel(props: PartPanelProps) {
  const { shape, part, chosen, onCommit, onTopic, around, isBusy } = props;
  const [{ unit }] = usePreferences();
  const segment = shape.segments[part];
  const names = partNames(shape);
  const end = part + 1;
  // Undoing repeated steps together must not reach over to another part.
  const commit = (next: Shape, joins?: string) => onCommit(next, joins && `part ${part}: ${joins}`);
  const { placement } = segment;
  const fabricMm = fabricOf(shape, part);
  const isFabric = placement.kind === 'fabricLength';
  const times = (fabricMm / props.rowHeight).toFixed(1);
  const canBeEven = sizeOf(shape, part) > 0;
  const isLast = part === names.length - 1;
  const isLocked = part < props.begun;
  return (
    <>
      <h2 className="visually-hidden">{names[part]}</h2>
      <div className="heading">
        <NameField
          label="Name of the part"
          name={names[part]}
          onRename={(name) => {
            const segments = shape.segments.with(part, { ...segment, name: name.trim() || null });
            commit({ ...shape, segments });
          }}
        />
        <button
          type="button"
          className="icon quiet"
          disabled={!canRemoveNode(shape) || isLocked}
          title={
            isLocked
              ? 'It is crocheted already'
              : canRemoveNode(shape)
                ? isLast || part === 0
                  ? 'Remove'
                  : `${names[end]} will begin where ${names[part]} does`
                : 'It is the only part'
          }
          onClick={() => {
            commit(removePart(shape, part));
            onTopic(null);
          }}
        >
          {isLocked ? <Lock aria-hidden="true" /> : <Trash2 aria-hidden="true" />}
          <span className="visually-hidden">Remove</span>
        </button>
      </div>
      <Choice
        label="What is chosen of it"
        isLabelHidden
        value={chosen}
        options={[
          { value: 'side', label: 'Its side' },
          { value: 'end', label: 'Point at its end' },
        ]}
        onChange={(value) =>
          onTopic(
            value === 'side' ? { kind: 'section', index: part } : { kind: 'point', index: end },
          )
        }
      />
      <fieldset className="lockable" disabled={isLocked}>
        <section className={chosen === 'end' ? 'chosen' : undefined}>
          <h3>At its end</h3>
          <SizeFields {...{ shape, index: end, around, isBusy, onCommit: commit }} />
          <label className="check even">
            <input
              type="checkbox"
              disabled={!canBeEven}
              checked={isEven(shape, part)}
              onChange={(event) =>
                commit(event.target.checked ? makeEven(shape, part) : letGo(shape, part))
              }
            />
            <span>
              As wide as where it begins
              {!canBeEven && <small> (it begins closed)</small>}
            </span>
          </label>
        </section>
        <section className={chosen === 'side' ? 'chosen' : undefined}>
          <h3>Length</h3>
          <div className="pair">
            <LengthField
              label={isFabric ? 'Along the fabric' : 'In height'}
              mm={placement.mm}
              unit={unit}
              min={isFabric ? 1 : -2000}
              onCommit={(mm, joins) => commit(spaceNodes(shape, part, mm), joins)}
            />
            <Choice<Placement['kind']>
              label="Measured"
              value={placement.kind}
              options={[
                { value: 'fabricLength', label: 'Fabric' },
                { value: 'rise', label: 'Height' },
              ]}
              onChange={(kind) => commit(measurePlacement(shape, part, kind))}
            />
          </div>
          <p className="below">
            {isFabric
              ? `${formatLength(riseOf(shape, part), unit)} high`
              : `${formatLength(fabricMm, unit)} of fabric`}
            , {times} times around
          </p>
        </section>
        <WhatComesOut {...props} />
        <section className={chosen === 'side' ? 'chosen' : undefined}>
          <SideFields {...props} onCommit={commit} />
        </section>
        <section className={chosen === 'end' ? 'chosen' : undefined}>
          <JoinField shape={shape} index={end} next={names[end] ?? null} onCommit={commit} />
        </section>
        <button
          type="button"
          onClick={() => {
            commit(addNode(shape, part, 0.5));
            onTopic({ kind: 'section', index: part });
          }}
        >
          <Scissors aria-hidden="true" />
          Split in two
        </button>
        <PointDetails
          {...{
            shape,
            index: end,
            onCommit: commit,
            onPreview: props.onPreview,
            isBegun: props.begun > 0,
          }}
        />
      </fieldset>
    </>
  );
}

/** The row with which the work begins. */
export function StartPanel(props: PanelProps & { readonly start: PatternSummary['start'] | null }) {
  const { shape, onCommit, onPreview, around, isBusy, start, begun } = props;
  const commit = (next: Shape, joins?: string) => onCommit(next, joins && `start: ${joins}`);
  return (
    <>
      <h2>Start</h2>
      <fieldset className="lockable" disabled={begun > 0}>
        <section>
          <h3>Where the work begins</h3>
          <SizeFields {...{ shape, index: 0, around, isBusy, onCommit: commit }} />
          <p className="below lines-3">
            {begun > 0
              ? LOCKED
              : start === 'chain'
                ? 'It is wide enough for a chain, joined into a ring. That leaves it open.'
                : 'It is narrow enough for a magic ring, which pulls closed. A wider start begins with a chain and stays open.'}
          </p>
        </section>
        <PointDetails {...{ shape, index: 0, onCommit: commit, onPreview, isBegun: begun > 0 }} />
      </fieldset>
    </>
  );
}

interface SizeFieldsProps extends Omit<PanelProps, 'onPreview' | 'begun'> {
  readonly index: number;
}

/** The size of a row, around and across at once, and the stitches that follow from it. */
function SizeFields({ shape, index, around, isBusy, onCommit }: SizeFieldsProps) {
  const [{ unit }] = usePreferences();
  const mm = sizeOf(shape, index);
  const isRound = isRoundOutline(nodesOf(shape)[index].section);
  const row = rowAt(shape, index);
  const [front, side] = [extentOf(row, shape, 'front'), extentOf(row, shape, 'side')];
  const count = around?.[index];
  const resize = (next: number, joins?: string) => onCommit(resizeEven(shape, index, next), joins);
  return (
    <>
      <div className="pair">
        <LengthField label="Around" mm={mm} unit={unit} min={0} onCommit={resize} />
        <LengthField
          label={isRound ? 'Across' : 'Across, if it were round'}
          mm={mm / Math.PI}
          unit={unit}
          min={0}
          onCommit={(across, joins) => resize(across * Math.PI, joins)}
        />
      </div>
      <p className={`below counted ${isBusy ? 'busy' : ''}`}>
        {count ? `${count.toLocaleString('en')} stitches around` : 'No stitches yet'}
        {!isRound &&
          `, ${formatLength(front.right - front.left, unit)} × ${formatLength(side.right - side.left, unit)}`}
      </p>
    </>
  );
}

/** The size that was asked for beside the one that whole stitches come to. */
function WhatComesOut({ shape, part, around, isBusy, stitchWidth, begun }: PartPanelProps) {
  const [{ unit }] = usePreferences();
  const count = around?.[part + 1] ?? null;
  const stitched = count === null ? null : count * stitchWidth.mm;
  const { uncertainty } = stitchWidth;
  const share = uncertainty === null ? null : Math.round(100 * uncertainty);
  return (
    <section className="comes-out" aria-label="What comes out">
      <h3>What comes out, around its end</h3>
      <dl className="table">
        <dt>
          <i className="drawn" />
          Drawn
        </dt>
        <dd>{formatLength(sizeOf(shape, part + 1), unit)}</dd>
        <dt>
          <i className="stitched" />
          Stitched
        </dt>
        <dd className={isBusy ? 'busy' : ''}>
          {stitched === null ? '–' : formatLength(stitched, unit)}
        </dd>
      </dl>
      <p className="hint">
        {part < begun
          ? LOCKED
          : share === null
            ? 'By the gauge that you set. Every piece turns out a little different, easily by a few per cent.'
            : `Your stitches can easily be ${share} % wider or narrower than this gauge, which was not measured on your work.`}
      </p>
    </section>
  );
}

type SideFieldsProps = Pick<
  PartPanelProps,
  'shape' | 'settled' | 'part' | 'begun' | 'keepBegun' | 'onCommit'
>;

const BLOCKED: Record<'no-room' | 'begun', (begun: string) => string> = {
  'no-room': () => 'would run into the centre line or through another side',
  begun: (name) => `would change ${name}, which is crocheted`,
};

/** What keeps a side from being each kind of curve, and from bulging the other way. */
function useCurveObstacles({ settled, part, begun, keepBegun }: SideFieldsProps) {
  const shape = useDeferredValue(settled);
  return useMemo(() => {
    if (part < begun || part >= shape.segments.length) return { kinds: [], turn: null };
    const obstacleOf = (hasRoom: boolean, made: () => Shape) =>
      hasRoom ? (begun > 0 && keepBegun(made()) === null ? 'begun' : null) : 'no-room';
    const kinds = (Object.keys(SIDES) as SideCurve['kind'][]).flatMap((kind) => {
      if (kind === 'oval' && !canBeOval(shape, part)) return [];
      const made = () => setCurve(shape, part, kind);
      const obstacle = obstacleOf(hasRoomFor(shape, part, kind), made);
      return obstacle === null ? [] : [{ kind, obstacle } as const];
    });
    const turn = obstacleOf(hasRoomToTurn(shape, part), () => turnOver(shape, part));
    return { kinds, turn } as const;
  }, [shape, part, begun, keepBegun]);
}

function SideFields(props: SideFieldsProps) {
  const { shape, part, begun, onCommit } = props;
  const { curve } = shape.segments[part];
  const bulges = bulgeOf(shape, part);
  const arc = arcOf(shape, part);
  const isOwn = arc?.isOwn === true;
  const isOvalClosed = curve.kind !== 'oval' && !canBeOval(shape, part);
  const canTurn = curve.kind === 'oval' || isOwn;
  const canBulge = (to: 'outward' | 'inward') => to === bulges || turn === null;
  const { kinds, turn } = useCurveObstacles(props);
  const about = () => {
    const [lastBegun] = partNames(shape).slice(begun - 1);
    const reasons = kinds
      .filter(({ kind }) => kind !== curve.kind)
      .map(({ kind, obstacle }) => `${SIDES[kind].label} ${BLOCKED[obstacle](lastBegun)}.`);
    if (canTurn && turn !== null) {
      reasons.push(`Bulging the other way, it ${BLOCKED[turn](lastBegun)}.`);
    }
    if (reasons.length > 0) return reasons.join(' ');
    if (curve.kind === 'free') return 'Pull its square handles to bend it.';
    if (arc !== null && !isOwn) return 'Its bend follows from the side that it runs on from.';
    if (isOvalClosed) return 'Oval needs two ends that differ in height and in size.';
    return '';
  };
  return (
    <>
      <SideChoice
        label="Side"
        value={curve.kind}
        closed={[...kinds.map(({ kind }) => kind), ...(isOvalClosed ? (['oval'] as const) : [])]}
        onChange={(kind) => onCommit(setCurve(shape, part, kind))}
        hint={about()}
      />
      <div className="pair room">
        <Choice
          label="Bulges"
          value={canTurn ? bulges : null}
          options={[
            { value: 'outward', label: 'Out', isDisabled: !canTurn || !canBulge('outward') },
            { value: 'inward', label: 'In', isDisabled: !canTurn || !canBulge('inward') },
          ]}
          onChange={() => onCommit(turnOver(shape, part))}
        />
        <NumberField
          label="Bend at each end"
          value={arc === null ? null : Math.abs(arc.bend)}
          suffix="°"
          min={SMALLEST_BEND}
          max={LARGEST_BEND}
          isDisabled={!isOwn}
          onCommit={(degrees, joins) =>
            onCommit(
              reshaped(shape, part, {
                kind: 'round',
                bend: bulges === 'inward' ? -degrees : degrees,
              }),
              joins,
            )
          }
        />
      </div>
    </>
  );
}

const JOINS: Record<Join, { readonly label: string; readonly path: string }> = {
  corner: { label: 'Corner', path: 'M4 18 17 4 30 18' },
  smooth: { label: 'Smooth', path: 'M4 18C8 8 12 4 17 4S28 6 30 18' },
  'extra-smooth': { label: 'Extra smooth', path: 'M4 18C9 4 25 4 30 18' },
};

/** Why the sides beside a point cannot be joined in a way. */
function explainObstacle(obstacle: JoinObstacle | { kind: 'no-room' }, shape: Shape): string {
  switch (obstacle.kind) {
    case 'not-in-line':
      return 'two straight sides meet at an angle';
    case 'no-free-side':
      return 'one of the two sides has to be free';
    case 'arc-is-taken':
      return `the round side already follows the one at ${nameNode(shape, obstacle.node)}`;
    case 'too-far-to-turn':
      return 'the round or oval side would have to bend too far';
    case 'no-room':
      return 'a side would run into the centre line or through another';
    case 'length-is-fixed':
      return `the fabric of ${partNames(shape)[obstacle.segment]} is too short for it`;
  }
}

interface JoinFieldProps extends Pick<PanelProps, 'shape' | 'onCommit'> {
  readonly index: number;
  /** The part that follows, if there is one. */
  readonly next: string | null;
}

function JoinField({ shape, index, next, onCommit }: JoinFieldProps) {
  const join = next === null ? null : nodesOf(shape)[index].join;
  // Finding out takes longer than drawing, and must not hold up a drag.
  const settled = useDeferredValue(shape);
  const obstacles = useMemo(() => {
    const isInner = index > 0 && index < settled.segments.length;
    const find = (wanted: Join) => (isInner ? whyNotJoined(settled, index, wanted) : null);
    return { smooth: find('smooth'), 'extra-smooth': find('extra-smooth') };
  }, [settled, index]);
  const drawn = next === null ? null : sketchOf(shape)[index - 1].join;

  const hint = () => {
    if (next === null) return 'Nothing follows this part.';
    const unmet = join !== null && join !== 'corner' && drawn !== join ? obstacles[join] : null;
    const reasons = (['smooth', 'extra-smooth'] as const).flatMap((other) => {
      const obstacle = obstacles[other];
      if (obstacle === null || other === join) return [];
      // Both are often in the way for the same reason, which is said once.
      if (unmet?.kind === obstacle.kind) return [];
      if (other === 'extra-smooth' && obstacles.smooth?.kind === obstacle.kind) return [];
      return [`${JOINS[other].label} cannot be: ${explainObstacle(obstacle, shape)}.`];
    });
    if (unmet === null || drawn === null) return reasons.join(' ');
    return [
      `${JOINS[join ?? 'smooth'].label} does not hold now: ${explainObstacle(unmet, shape)}. It returns by itself once it can.`,
      ...reasons,
    ].join(' ');
  };
  return (
    <Choice
      label={next === null ? 'Join to the next part' : `Join to ${next}`}
      value={join}
      options={(Object.keys(JOINS) as Join[]).map((kind) => ({
        value: kind,
        label: JOINS[kind].label,
        picture: <Picture path={JOINS[kind].path} />,
        isDisabled:
          next === null || (kind !== 'corner' && kind !== join && obstacles[kind] !== null),
      }))}
      onChange={(value) => onCommit(setJoin(shape, index, value))}
      hint={hint()}
      lines={4}
    />
  );
}
