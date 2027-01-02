import { rowPoint } from '@spiral-crochet/core';
import { useMemo, useRef, useState } from 'react';
import { standAt } from '../object/stand.ts';
import { nameNode } from '../pattern/wording.ts';
import { setOffset, setSection } from '../shape/edits.ts';
import { nodesOf, type Shape } from '../shape/nodes.ts';
import { axisEnd, type OutlineAxis, reachOf, rowAt, stretchOutline } from '../shape/outline.ts';
import { type Bounds, roundStep, snapLength } from '../shape/view.ts';
import { usePreferences } from '../ui/preferences.ts';
import { spread } from '../ui/spread.ts';
import type { DrawingProps } from './Drawing.tsx';
import { columnsBeside, roomOnSheet } from './room.ts';
import { aroundTag, axisTag, MeasureHead } from './row-tags.tsx';
import { type SizeTag, SizeTags } from './SizeTags.tsx';
import { isPointLocked, nameOfPoint } from './selection.ts';
import {
  Grid,
  isRemoving,
  linePath,
  type OnSheet,
  type Place,
  ShowAllButton,
  useDrawingKeys,
  useSheet,
} from './sheet.tsx';

type Grip =
  | { readonly kind: 'outline'; readonly index: number }
  | { readonly kind: 'axis'; readonly axis: OutlineAxis; readonly index: number };

const CORNERS = 384;
/** An outline can be pressed from this far away, in pixels. */
const HOLD = { mouse: 10, touch: 22 };
const SNAP_PIXELS = 7;
/** Pixels from the object to the lines that say how wide and deep it is, and how far shifted */
const LINES = { size: 22, shift: 64 };

/** The rows at all points, with the front at the bottom. */
export function FromAbove(props: Omit<DrawingProps, 'startsAt'>) {
  const { shape, selection, onSelect, onPreview, onCommit, onRemove } = props;
  const { begun, typedSize, stand } = props;
  const [{ unit, measure, isSnapping }] = usePreferences();
  const [over, setOver] = useState<number | null>(null);
  /** Where the outline that is dragged took over a place of another one. */
  const [snap, setSnap] = useState<Partial<OnSheet>>({});
  const root = useRef<HTMLDivElement>(null);
  const nodes = nodesOf(shape);
  const outlines = useMemo(
    () =>
      nodesOf(shape).map((_, index) => {
        const row = rowAt(shape, index);
        return Array.from({ length: CORNERS + 1 }, (_, i) =>
          rowPoint(row, (2 * Math.PI * i) / CORNERS),
        );
      }),
    [shape],
  );
  const bounds = useMemo((): Bounds => {
    const [xs, ys] = [outlines.flat().map(({ x }) => x), outlines.flat().map(({ y }) => y)];
    return {
      left: Math.min(...xs),
      right: Math.max(...xs),
      from: Math.min(...ys),
      to: Math.max(...ys),
    };
  }, [outlines]);
  const latestShape = useRef(shape);
  const dragged = useRef<Shape | null>(null);
  const preview = (next: Shape) => {
    latestShape.current = next;
    onPreview(next);
  };
  const chosen = selection?.kind === 'point' ? selection.index : null;
  const isLocked = chosen !== null && isPointLocked(chosen, begun);

  /** What was chosen when the pointer came down. */
  const chosenBefore = useRef<number | null>(null);
  const elements = useRef<(SVGGElement | null)[]>([]);
  /** The focus goes along, as an outline can lie on another one. */
  const choose = (index: number) => {
    onSelect({ kind: 'point', index });
    elements.current[index]?.focus({ preventScroll: true });
  };
  /** What a press can mean, as outlines lie on each other, with the nearest first. */
  const near = useRef<readonly number[]>([]);
  const sheet = useSheet<Grip>(bounds, 'bottom', (size) => roomOnSheet(size).margins, {
    placeOf: (grip) => {
      if (isPointLocked(grip.index, begun)) return null;
      if (grip.kind === 'axis') {
        const { x, y } = axisEnd(shape, grip.index, grip.axis);
        return { x, z: y };
      }
      const { offset } = nodes[grip.index];
      return { x: offset.x, z: offset.y };
    },
    onPress: (grip) => {
      if (grip.kind === 'outline') choose(grip.index);
    },
    onTap: (grip) => {
      if (grip === null) return onSelect(null);
      if (grip.kind === 'axis') return;
      // One that is chosen already gives way to the next one there.
      const all = near.current;
      const next = all[(all.indexOf(grip.index) + 1) % all.length];
      if (grip.index === chosenBefore.current) choose(next);
    },
    onDrag: (grip, to, _, event) => {
      dragged.current ??= shape;
      dragTo(dragged.current, grip, to, isSnapping !== event.altKey);
    },
    onDrop: () => {
      dragged.current = null;
      setSnap({});
      onCommit(latestShape.current);
    },
    onCancel: () => {
      dragged.current = null;
      setSnap({});
      onPreview(null);
    },
  });
  const { svg, size, view, at, press } = sheet;
  const { margins, gap, tagHeight, firstLevel } = roomOnSheet(size);
  stand.current = sheet.isReady ? standAt('above', view, 'bottom') : null;

  const dragTo = (before: Shape, grip: Grip, to: OnSheet, isSnapped: boolean) => {
    const { index } = grip;
    const places = nodesOf(before);
    const { offset } = places[index];
    const step = roundStep(view.scale, unit);
    /** Lines a length up with others, and says with which one it did. */
    const take = (wanted: number, others: readonly number[], every: number) =>
      isSnapped
        ? snapLength(wanted, others, SNAP_PIXELS / view.scale, every)
        : { at: Math.round(wanted * 10) / 10, isOther: false };
    if (grip.kind === 'outline') {
      const x = take(to.x, [0, ...places.map(({ offset }) => offset.x)], step);
      const y = take(to.z, [0, ...places.map(({ offset }) => offset.y)], step);
      setSnap({ ...(x.isOther && { x: x.at }), ...(y.isOther && { z: y.at }) });
      return preview(setOffset(before, index, { x: x.at, y: y.at }));
    }
    const { axis } = grip;
    const round = reachOf(setSection(before, index, { aspect: 1 }), index, axis);
    const others = places.map((_, other) => reachOf(before, other, axis));
    const wanted = Math.hypot(to.x - offset.x, to.z - offset.y);
    const reach = take(wanted, [round, ...others.toSpliced(index, 1)], step / 2);
    const edge = axis === 'width' ? { x: offset.x + reach.at } : { z: offset.y + reach.at };
    setSnap(reach.isOther ? edge : {});
    preview(stretchOutline(before, index, axis, reach.at));
  };

  const drawn = outlines.map((outline) => outline.map(({ x, y }) => at(x, y)));
  const outlinesNear = (event: React.PointerEvent): readonly number[] => {
    const { left, top } = svg.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const pointer = { x: event.clientX - left, y: event.clientY - top };
    return drawn
      .map((line, index) => ({ index, away: distanceTo(line, pointer) }))
      .filter(({ away }) => away <= (event.pointerType === 'mouse' ? HOLD.mouse : HOLD.touch))
      .sort((a, b) => a.away - b.away)
      .map(({ index }) => index);
  };
  const hold = (event: React.PointerEvent) => {
    near.current = outlinesNear(event);
    const [nearest] = near.current;
    if (nearest === undefined) return;
    chosenBefore.current = chosen;
    const isAtChosen = chosen !== null && near.current.includes(chosen);
    press(event, { kind: 'outline', index: isAtChosen ? chosen : nearest });
  };

  const pressKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return onSelect(null);
    if (event.key === '+' || event.key === '=') return sheet.zoom(1.25);
    if (event.key === '-') return sheet.zoom(0.8);
    if (event.key === '0') return sheet.showAll();
    if (isRemoving(event)) {
      if (chosen !== null && sheet.isSeen(drawn[chosen])) onRemove();
      // What has the focus goes with it.
      if (event.target instanceof SVGElement) root.current?.focus();
      return;
    }
    const steps: Record<string, readonly [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    };
    const step = steps[event.key];
    if (step === undefined || chosen === null || isLocked) return;
    event.preventDefault();
    if (!sheet.isSeen(drawn[chosen])) sheet.showAll();
    const by = (event.shiftKey ? 10 : 1) * (unit === 'in' ? 25.4 / 16 : 1);
    const { offset } = nodes[chosen];
    onCommit(
      setOffset(shape, chosen, { x: offset.x + step[0] * by, y: offset.y + step[1] * by }),
      `shift ${chosen} by keys`,
    );
  };
  useDrawingKeys(root, pressKey, sheet.isReady ? 'above' : null, typedSize !== null);

  if (!sheet.isReady) {
    return (
      <div className="drawing">
        <svg ref={svg} aria-hidden="true" />
      </div>
    );
  }

  const [from, to] = [at(bounds.left, bounds.to), at(bounds.right, bounds.from)];
  const columns = columnsBeside(from.x, to.x, size, gap);
  // Halfway between the back and the right, where larger outlines are both further out and up.
  const anchors = nodes.map((_, index) => drawn[index][CORNERS / 8]);
  const levels = spread(
    anchors.map(({ y }) => y),
    tagHeight + 2,
    firstLevel,
    size.height - margins.bottom,
  );
  const lines = chosen === null ? [] : linesOf(shape, chosen, { from, to, at });
  const tags: readonly SizeTag[] = [
    ...nodes.map((_, index) => aroundTag({ ...props, index, y: levels[index], measure })),
    ...(chosen === null
      ? []
      : lines.flatMap(({ of, mid: { x, y } }) =>
          of === 'width' || of === 'depth'
            ? axisTag({ ...props, index: chosen, axis: of, x, y })
            : [shiftTag({ ...props, index: chosen, along: of, x, y })],
        )),
  ];

  return (
    <div className="drawing" ref={root} tabIndex={-1}>
      <svg ref={svg} {...sheet.handlers}>
        <title>Outlines from above</title>
        <Grid hasAxis={false} view={view} size={size} startsAt="bottom" />
        <g className="leads">
          {anchors.map(({ x, y }, index) => (
            <path
              key={index}
              className={index === chosen ? 'chosen' : ''}
              d={`M${x} ${y}H${columns.right - 14}L${columns.right - 3} ${levels[index]}`}
            />
          ))}
          {lines.map(({ of, path }) => (
            <path key={of} className="chosen" d={path} />
          ))}
        </g>
        {drawn.map((line, index) => {
          const isClosed = nodes[index].circumferenceMm === 0;
          const isOver = !sheet.isDragging && over === index;
          return (
            // biome-ignore lint/a11y/useSemanticElements: buttons cannot be drawn in an SVG
            <g
              key={index}
              className={`side ${index === chosen ? 'chosen' : ''} ${isOver ? 'over' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`Outline: ${nameOfPoint(shape, index)}${isPointLocked(index, begun) ? ', crocheted already' : ''}`}
              aria-pressed={index === chosen}
              data-testid={`outline-${index + 1}`}
              ref={(element) => {
                elements.current[index] = element;
              }}
              onPointerDown={hold}
              onMouseDown={(event) => event.preventDefault()}
              onPointerMove={(event) =>
                event.pointerType === 'mouse' && setOver(outlinesNear(event)[0] ?? null)
              }
              onPointerLeave={() => setOver(null)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onSelect({ kind: 'point', index });
              }}
            >
              <path className="hit" d={linePath(line)} />
              {isClosed ? (
                <circle className="line" cx={line[0].x} cy={line[0].y} r="4" />
              ) : (
                <path className="line" d={linePath(line)} />
              )}
            </g>
          );
        })}
        {/* Others can have the same outline, and lie above it. */}
        {chosen !== null && <path className="chosen-line" d={linePath(drawn[chosen])} />}
        <g className="snap">
          {snap.x !== undefined && (
            <line x1={at(snap.x, 0).x} y1={0} x2={at(snap.x, 0).x} y2={size.height} />
          )}
          {snap.z !== undefined && (
            <line x1={0} y1={at(0, snap.z).y} x2={size.width} y2={at(0, snap.z).y} />
          )}
        </g>
        {chosen !== null &&
          !isLocked &&
          nodes[chosen].circumferenceMm > 0 &&
          (['width', 'depth'] as const).map((axis) => {
            const end = axisEnd(shape, chosen, axis);
            const { offset } = nodes[chosen];
            const [middle, edge] = [at(offset.x, offset.y), at(end.x, end.y)];
            return (
              <g
                key={axis}
                className="handle"
                data-testid={`handle-${axis}`}
                onPointerDown={(event) => press(event, { kind: 'axis', axis, index: chosen })}
              >
                <line x1={middle.x} y1={middle.y} x2={edge.x} y2={edge.y} />
                <circle className="hit" cx={edge.x} cy={edge.y} r="16" />
                <rect x={edge.x - 5} y={edge.y - 5} width="10" height="10" />
              </g>
            );
          })}
      </svg>
      <MeasureHead left={columns.right} />
      <SizeTags tags={tags} unit={unit} columns={columns} height={tagHeight} openKey={typedSize} />
      {sheet.isAway && (
        <ShowAllButton
          onClick={() => {
            sheet.showAll();
            root.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/** How far a place is from a line of places. */
function distanceTo(line: readonly Place[], { x, y }: Place): number {
  return Math.min(
    ...line.slice(1).map((b, i) => {
      const a = line[i];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const along = ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1);
      const part = Math.min(1, Math.max(0, along));
      return Math.hypot(a.x + part * dx - x, a.y + part * dy - y);
    }),
  );
}

interface Around {
  /** The corners of everything that is drawn, at the upper left and the lower right. */
  readonly from: Place;
  readonly to: Place;
  readonly at: (x: number, z: number) => Place;
}

/** The lines beside the object along which the outline at a point is measured. */
function linesOf(shape: Shape, index: number, { from, to, at }: Around) {
  const { offset, circumferenceMm } = nodesOf(shape)[index];
  const [axis, middle] = [at(0, 0), at(offset.x, offset.y)];
  const [wide, deep] = (['width', 'depth'] as const).map((one) => reachOf(shape, index, one));
  const [left, right] = [offset.x - wide, offset.x + wide].map((x) => at(x, 0).x);
  const [back, front] = [offset.y + deep, offset.y - deep].map((y) => at(0, y).y);
  const across = (y: number, a: number, b: number) => ({
    mid: { x: (a + b) / 2, y },
    path: `M${a} ${y}H${b}M${a} ${y - 5}v10M${b} ${y - 5}v10`,
  });
  const down = (x: number, a: number, b: number) => ({
    mid: { x, y: (a + b) / 2 },
    path: `M${x} ${a}V${b}M${x - 5} ${a}h10M${x - 5} ${b}h10`,
  });
  return [
    ...(circumferenceMm > 0
      ? [
          { of: 'width' as const, ...across(to.y + LINES.size, left, right) },
          { of: 'depth' as const, ...down(from.x - LINES.size, back, front) },
        ]
      : []),
    ...(offset.x === 0
      ? []
      : [{ of: 'x' as const, ...across(from.y - LINES.size, axis.x, middle.x) }]),
    ...(offset.y === 0
      ? []
      : [{ of: 'y' as const, ...down(from.x - LINES.shift, axis.y, middle.y) }]),
  ];
}

/** How far the outline at a point is shifted from where the work turns around. */
function shiftTag(
  props: Pick<DrawingProps, 'shape' | 'onSelect' | 'onCommit' | 'begun'> & {
    readonly index: number;
    readonly along: 'x' | 'y';
    readonly x: number;
    readonly y: number;
  },
): SizeTag {
  const { shape, onSelect, onCommit, begun, index, along, x, y } = props;
  return {
    key: `shift ${along} ${index}`,
    label: `Shifted to the ${along === 'x' ? 'right' : 'back'} at ${nameNode(shape, index)}`,
    mm: nodesOf(shape)[index].offset[along],
    least: -2000,
    most: 2000,
    place: { x },
    y,
    isChosen: false,
    isLocked: isPointLocked(index, begun),
    onChoose: () => onSelect({ kind: 'point', index }),
    onCommit: (mm, joins) => onCommit(setOffset(shape, index, { [along]: mm }), joins),
  };
}
