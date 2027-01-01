import { type Join, type JoinObstacle, partNames, type SideCurve } from '@spiral-crochet/core';
import { ChevronLeft, ChevronRight, Scissors, Trash2 } from 'lucide-react';
import { useDeferredValue, useEffect, useMemo, useRef } from 'react';
import { nameNode } from '../pattern/wording.ts';
import {
  addNode,
  arcOf,
  bulgeOf,
  canBeOval,
  canRemoveNode,
  hasRoomFor,
  hasRoomToTurn,
  measurePlacement,
  removePart,
  resizeEven,
  setCurve,
  setJoin,
  sizeOf,
  spaceNodes,
  turnOver,
  whyNotJoined,
} from '../shape/edits.ts';
import { nodesOf, type Placement, type Shape, sketchOf } from '../shape/nodes.ts';
import { isRoundOutline } from '../shape/view.ts';
import { Details } from '../ui/Details.tsx';
import { Choice, LengthField, NameField } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { CloseButton, useOpened } from '../ui/Sheet.tsx';
import { formatLength } from '../units.ts';
import { PointDetails } from './PointDetails.tsx';
import { Picture, SIDES, SideChoice } from './SideChoice.tsx';
import type { Topic } from './selection.ts';

export interface PanelProps {
  readonly shape: Shape;
  readonly onPreview: (shape: Shape | null) => void;
  readonly onCommit: (shape: Shape, joins?: string) => void;
  /** Parts that are crocheted, or begun, and stay as they are. */
  readonly begun: number;
  readonly onClose: () => void;
}

interface PartPanelProps extends PanelProps {
  /** The shape without a drag that is still going on, for what takes long to find out. */
  readonly settled: Shape;
  /** A shape in which what is begun stays as it is drawn. Null if it cannot. */
  readonly keepBegun: (shape: Shape) => Shape | null;
  readonly part: number;
  /** Which of the two things that belong to a part is chosen, where they can be chosen apart. */
  readonly chosen: 'side' | 'end' | null;
  readonly onTopic: (topic: Topic) => void;
  /** Leads to the point where the first part begins. */
  readonly onStart: () => void;
}

/** Why none of it can be changed. */
const Locked = () => <p className="settled">Crocheted already</p>;

/** Everything about one part, with what is rarely needed put away. */
export function PartPanel(props: PartPanelProps) {
  const { shape, part, chosen, onCommit, onTopic, onClose } = props;
  const [{ unit }] = usePreferences();
  const segment = shape.segments[part];
  const names = partNames(shape);
  const end = part + 1;
  // Undoing repeated steps together must not reach over to another part.
  const commit = (next: Shape, joins?: string) => onCommit(next, joins && `part ${part}: ${joins}`);
  const { placement } = segment;
  const isFabric = placement.kind === 'fabricLength';
  const isLocked = part < props.begun;
  const press = useOpened(onClose);
  const fields = useRef<HTMLFieldSetElement>(null);
  const before = useRef(chosen);
  useEffect(() => {
    if (chosen === before.current) return;
    before.current = chosen;
    fields.current?.querySelector('.chosen')?.scrollIntoView({ block: 'nearest' });
  }, [chosen]);
  const markOf = (what: 'side' | 'end') => (chosen === what ? 'chosen' : undefined);
  const next = names[end] ?? null;
  const curveObstacles = useCurveObstacles(props);
  const joinObstacles = useJoinObstacles(shape, end);
  const reasons = isLocked
    ? []
    : [
        reasonsForCurve(props, curveObstacles),
        next === null ? '' : reasonsForJoin(shape, end, joinObstacles),
      ].filter((text) => text !== '');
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
      {isLocked && <Locked />}
      {chosen !== null && (
        <div className="which">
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
        </div>
      )}
      <fieldset key={part} ref={fields} className="lockable" disabled={isLocked}>
        <section className="sizes-of-part">
          <h3>Size</h3>
          <div className={markOf('end')}>
            <SizeFields {...{ shape, index: end, onCommit: commit }} />
          </div>
          <div className={markOf('side')}>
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
          </div>
        </section>
        {part === 0 && (
          <section className="to-start">
            <button type="button" className="opening" onClick={props.onStart}>
              <span>Start</span>
              <span className="value">{formatLength(sizeOf(shape, 0), unit)} around</span>
              <ChevronRight aria-hidden="true" />
            </button>
          </section>
        )}
        <section>
          <h3>Shape</h3>
          <div className={markOf('side')}>
            <SideFields {...{ shape, part, obstacles: curveObstacles, onCommit: commit }} />
          </div>
          {next !== null && (
            <div className={markOf('end')}>
              <JoinField
                {...{ shape, index: end, next, obstacles: joinObstacles, onCommit: commit }}
              />
            </div>
          )}
        </section>
        <Details title="More" summary="Extra fabric, outline, split">
          <PointDetails
            {...{
              shape,
              index: end,
              onCommit: commit,
              onPreview: props.onPreview,
              isBegun: props.begun > 0,
            }}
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
            <button
              type="button"
              disabled={!canRemoveNode(shape)}
              title={canRemoveNode(shape) ? undefined : 'It is the only part'}
              onClick={() => {
                commit(removePart(shape, part));
                onTopic(null);
              }}
            >
              <Trash2 aria-hidden="true" />
              Remove
            </button>
          </div>
        </Details>
      </fieldset>
      {reasons.map((text) => (
        <p key={text} className="hint">
          {text}
        </p>
      ))}
    </section>
  );
}

/** The point where the first part begins, which that leads to. */
export function StartPanel(props: PanelProps) {
  const { shape, onCommit, onPreview, begun, onClose } = props;
  const commit = (next: Shape, joins?: string) => onCommit(next, joins && `start: ${joins}`);
  const press = useOpened(onClose);
  return (
    <section
      className="panel part-panel start-panel"
      aria-labelledby="part-title"
      tabIndex={-1}
      onKeyDown={press}
    >
      <button type="button" className="quiet back" title="Back (Esc)" onClick={onClose}>
        <ChevronLeft aria-hidden="true" />
        {partNames(shape)[0]}
      </button>
      <div className="heading">
        <h2 id="part-title">Start</h2>
      </div>
      {begun > 0 && <Locked />}
      <fieldset className="lockable" disabled={begun > 0}>
        <section className="sizes-of-part">
          <h3>Size</h3>
          <SizeFields {...{ shape, index: 0, onCommit: commit }} />
        </section>
        <Details title="More" summary="Extra fabric, outline, shift">
          <PointDetails {...{ shape, index: 0, onCommit: commit, onPreview, isBegun: begun > 0 }} />
        </Details>
      </fieldset>
    </section>
  );
}

interface SizeFieldsProps extends Pick<PanelProps, 'shape' | 'onCommit'> {
  readonly index: number;
}

/** The size of a row, around and across at once. */
function SizeFields({ shape, index, onCommit }: SizeFieldsProps) {
  const [{ unit }] = usePreferences();
  const mm = sizeOf(shape, index);
  const isRound = isRoundOutline(nodesOf(shape)[index].section);
  const resize = (next: number, joins?: string) => onCommit(resizeEven(shape, index, next), joins);
  return (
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

type Obstacles = ReturnType<typeof useCurveObstacles>;

const isOvalClosed = (shape: Shape, part: number) =>
  shape.segments[part].curve.kind !== 'oval' && !canBeOval(shape, part);
const canTurn = (shape: Shape, part: number) =>
  shape.segments[part].curve.kind === 'oval' || arcOf(shape, part)?.isOwn === true;

/** Why a side cannot run in every way, in words. */
function reasonsForCurve({ shape, part, begun }: SideFieldsProps, { kinds, turn }: Obstacles) {
  const { curve } = shape.segments[part];
  const [lastBegun] = partNames(shape).slice(begun - 1);
  const all = kinds
    .filter(({ kind }) => kind !== curve.kind)
    .map(({ kind, obstacle }) => `${SIDES[kind].label} ${BLOCKED[obstacle](lastBegun)}.`);
  if (canTurn(shape, part) && turn !== null) {
    all.push(`Bulging the other way, it ${BLOCKED[turn](lastBegun)}.`);
  }
  if (all.length > 0) return all.join(' ');
  if (arcOf(shape, part)?.isOwn === false) {
    return 'Its bend follows from the side that it runs on from.';
  }
  return isOvalClosed(shape, part) ? 'Oval needs two ends that differ in height and in size.' : '';
}

function SideFields(
  props: Pick<PanelProps, 'shape' | 'onCommit'> & { part: number; obstacles: Obstacles },
) {
  const { shape, part, onCommit } = props;
  const { kinds, turn } = props.obstacles;
  const { curve } = shape.segments[part];
  const bulges = bulgeOf(shape, part);
  const closed = kinds.map(({ kind }) => kind);
  return (
    <>
      <SideChoice
        label="Side"
        value={curve.kind}
        closed={isOvalClosed(shape, part) ? [...closed, 'oval'] : closed}
        onChange={(kind) => onCommit(setCurve(shape, part, kind))}
      />
      {canTurn(shape, part) && (
        <div className="pair">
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
              isDisabled: value !== bulges && turn !== null,
            }))}
            onChange={() => onCommit(turnOver(shape, part))}
          />
        </div>
      )}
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

/** What keeps the sides beside a point from being joined in each way. */
function useJoinObstacles(shape: Shape, index: number) {
  // Finding out takes longer than drawing, and must not hold up a drag.
  const settled = useDeferredValue(shape);
  return useMemo(() => {
    const isInner = index > 0 && index < settled.segments.length;
    const find = (wanted: Join) => (isInner ? whyNotJoined(settled, index, wanted) : null);
    return { corner: null, smooth: find('smooth'), 'extra-smooth': find('extra-smooth') };
  }, [settled, index]);
}

type JoinObstacles = ReturnType<typeof useJoinObstacles>;

/** Why two parts cannot be joined in every way, in words. */
function reasonsForJoin(shape: Shape, index: number, obstacles: JoinObstacles): string {
  const { join } = nodesOf(shape)[index];
  const unmet = sketchOf(shape)[index - 1].join === join ? null : obstacles[join];
  const reasons = (['smooth', 'extra-smooth'] as const).flatMap((other) => {
    const obstacle = obstacles[other];
    if (obstacle === null || other === join) return [];
    // Both are often in the way for the same reason, which is said once.
    if (unmet?.kind === obstacle.kind) return [];
    if (other === 'extra-smooth' && obstacles.smooth?.kind === obstacle.kind) return [];
    return [`${JOINS[other].label} cannot be: ${explainObstacle(obstacle, shape)}.`];
  });
  if (unmet !== null) {
    reasons.unshift(`${JOINS[join].label} does not hold now: ${explainObstacle(unmet, shape)}.`);
  }
  return reasons.join(' ');
}

interface JoinFieldProps extends Pick<PanelProps, 'shape' | 'onCommit'> {
  readonly index: number;
  /** The part that follows. */
  readonly next: string;
  readonly obstacles: JoinObstacles;
}

function JoinField({ shape, index, next, obstacles, onCommit }: JoinFieldProps) {
  const { join } = nodesOf(shape)[index];
  return (
    <Choice
      label={`Join to ${next}`}
      value={join}
      options={(Object.keys(JOINS) as Join[]).map((kind) => ({
        value: kind,
        label: JOINS[kind].label,
        picture: <Picture path={JOINS[kind].path} />,
        isDisabled: kind !== join && obstacles[kind] !== null,
      }))}
      onChange={(value) => onCommit(setJoin(shape, index, value))}
    />
  );
}
