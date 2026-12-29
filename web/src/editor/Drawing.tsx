import { sampleCurve } from '@spiral-crochet/core';
import { Magnet, Maximize, Minus, Plus } from 'lucide-react';
import {
  type KeyboardEvent,
  memo,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Spot } from '../pattern/spot.ts';
import type { Finding } from '../pattern/summary.ts';
import {
  addNode,
  canRemoveNode,
  drawnHandle,
  moveHandle,
  moveNode,
  moveSection,
  removeNode,
  sizeOf,
} from '../shape/edits.ts';
import { nodesOf, positionsOf, type Shape, type Side, sketchOf } from '../shape/nodes.ts';
import {
  type Bounds,
  type Box,
  boundsOf,
  centreOf,
  extentOf,
  fitView,
  fromScreen,
  gridStep,
  isInView,
  isRoundOutline,
  isTurned,
  leastCovering,
  type SeenFrom,
  type Size,
  type Snap,
  type StartsAt,
  snapPoint,
  toScreen,
  type View,
  zoomAt,
} from '../shape/view.ts';
import { Choice } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength, formatNumber, MEASURES, UNITS } from '../units.ts';
import type { FindingEntry } from './Findings.tsx';
import { isSelected, type Selection } from './selection.ts';
import { WeightIcon } from './WeightIcon.tsx';

interface DrawingProps {
  /** The shape as it is, including a drag that is not finished. */
  readonly shape: Shape;
  readonly startsAt: StartsAt;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
  readonly onPreview: (shape: Shape | null) => void;
  readonly onCommit: (shape: Shape, joins?: string) => void;
  readonly findings: readonly FindingEntry[];
  readonly activeFinding: Finding | null;
  readonly onFinding: (finding: Finding) => void;
  /** Stitches at each point, where they are known. */
  readonly around: readonly (number | null)[] | null;
  /** Place of the chosen stitch. */
  readonly stitchAt: Spot | null;
}

type Grip =
  | { readonly kind: 'point'; readonly index: number }
  | { readonly kind: 'section'; readonly index: number }
  | { readonly kind: 'handle'; readonly index: number; readonly side: Side }
  | { readonly kind: 'background' };

interface Drag {
  readonly grip: Grip;
  readonly pointer: number;
  readonly start: { readonly x: number; readonly y: number };
  readonly shape: Shape;
  readonly view: View;
  /** From where the pointer took hold to what it holds, in mm. */
  readonly grab: { readonly x: number; readonly z: number };
  hasMoved: boolean;
}

/** Room for the buttons above the object, the scale below it and the marks beside it. */
const MARGINS = { top: 72, bottom: 40, sides: 48 };
/** The corner that the buttons take up, with room for a mark below them. */
const TOOLS = { width: 220, height: 74 };
/** The other corner, where the side to look from is chosen, also if that moves below the buttons. */
const SEEN_FROM = { width: 160, height: 184 };
/** Room that the numbers of the grid take up on the left and at the bottom. */
const GRID_NUMBERS = { width: 46, height: 24 };
/** Pixels that a pointer may wander before a press becomes a drag. */
const SLACK = 4;
const SNAP_PIXELS = 7;

/** Points can be held from this far away, but no further than halfway to the next one. */
const HOLD = { least: 8, most: 20 };

const linePath = (points: readonly { x: number; y: number }[]) =>
  points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');

export const Drawing = memo(function Drawing(props: DrawingProps) {
  const { shape, startsAt, selection, onSelect, onPreview, onCommit, findings, around } = props;
  const [{ unit, measure, isSnapping }, setPreferences] = usePreferences();
  const [seenFrom, setSeenFrom] = useState<SeenFrom>('front');
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  /** Set once the user has zoomed, moved the view or dragged. Until then the object is fitted in. */
  const [chosenView, setChosenView] = useState<View | null>(null);
  const [snap, setSnap] = useState<Snap | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());

  const sketch = sketchOf(shape);
  const nodes = nodesOf(shape);
  const positions = positionsOf(shape);
  const isRound = useMemo(() => isTurned(shape), [shape]);
  const side: SeenFrom = isRound ? 'front' : seenFrom;
  const bounds = useMemo(() => boundsOf(shape, sketch, side), [shape, sketch, side]);
  const view = chosenView ?? fitView(bounds, size, startsAt, MARGINS);
  // Several movements can come in before the next one is drawn.
  const latestView = useRef(view);
  latestView.current = view;
  const latestShape = useRef(shape);
  latestShape.current = shape;
  const showView = (next: View) => {
    latestView.current = next;
    setChosenView(next);
  };
  const preview = (next: Shape) => {
    latestShape.current = next;
    onPreview(next);
  };
  const at = (x: number, z: number) => toScreen(view, size, startsAt, x, z);
  const centreAt = (index: number) => {
    const { offset } = nodes[index];
    return side === 'front' ? offset.x : offset.y;
  };
  const placeOf = (index: number) => at(centreAt(index) + positions[index].r, positions[index].z);

  useLayoutEffect(() => {
    const element = svg.current;
    if (element === null) return;
    const measureSize = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measureSize();
    const observer = new ResizeObserver(measureSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // An edit that pushes an object out of view that was all in view brings it back. After a drag,
  // that waits until it is let go.
  const isDragging = drag.current?.hasMoved === true && drag.current.grip.kind !== 'background';
  const wasInView = useRef(true);
  const lastBounds = useRef<Bounds>(bounds);
  useEffect(() => {
    if (isDragging || size.width === 0) return;
    const isIn = isInView(bounds, view, size);
    if (!isIn && wasInView.current && lastBounds.current !== bounds) setChosenView(null);
    else wasInView.current = isIn;
    lastBounds.current = bounds;
  }, [bounds, view, size, isDragging]);

  const showAll = () => {
    wasInView.current = true;
    setChosenView(null);
  };
  const zoom = (factor: number, x = size.width / 2, y = size.height / 2) =>
    showView(zoomAt(latestView.current, size, startsAt, { x, y }, factor));

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    const element = svg.current;
    // React listens to wheels passively, which would let the page scroll or zoom along.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      zoomRef.current(Math.exp(-event.deltaY * pixels * 0.002), event.offsetX, event.offsetY);
    };
    element?.addEventListener('wheel', onWheel, { passive: false });
    return () => element?.removeEventListener('wheel', onWheel);
  }, []);

  const locate = (event: PointerEvent) => {
    const { left, top } = svg.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return { x: event.clientX - left, y: event.clientY - top };
  };

  const press = (event: PointerEvent, grip: Grip) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const start = locate(event);
    touches.current.set(event.pointerId, start);
    svg.current?.setPointerCapture(event.pointerId);
    if (drag.current !== null) {
      // A second finger turns moving the view into zooming. It does not disturb other drags.
      if (drag.current.grip.kind === 'background')
        drag.current = { ...drag.current, hasMoved: true };
      return;
    }
    const pressed = fromScreen(view, size, startsAt, start.x, start.y);
    let held = pressed;
    if (grip.kind === 'point') {
      held = { x: centreAt(grip.index) + positions[grip.index].r, z: positions[grip.index].z };
    } else if (grip.kind === 'handle') {
      const { to } = drawnHandle(shape, grip.index, grip.side);
      held = { x: centreAt(grip.index) + to.r, z: to.z };
    }
    const grab = { x: held.x - pressed.x, z: held.z - pressed.z };
    drag.current = { grip, pointer: event.pointerId, start, shape, view, grab, hasMoved: false };
    if (grip.kind === 'point' || grip.kind === 'section') onSelect(grip);
  };

  const move = (event: PointerEvent) => {
    const now = locate(event);
    const before = touches.current.get(event.pointerId);
    if (before === undefined) return;
    touches.current.set(event.pointerId, now);
    const current = drag.current;
    if (current === null) return;
    const { grip, start } = current;

    if (grip.kind === 'background' && touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      const other = a === now ? b : a;
      const spread = (p: typeof now) => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y));
      const middle = { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 };
      const factor = spread(now) / spread(before);
      const zoomed = zoomAt(latestView.current, size, startsAt, middle, factor);
      showView(panned(zoomed, (now.x - before.x) / 2, (now.y - before.y) / 2));
      return;
    }
    if (event.pointerId !== current.pointer) return;
    if (!current.hasMoved && Math.hypot(now.x - start.x, now.y - start.y) < SLACK) return;
    if (!current.hasMoved && grip.kind !== 'background') showView(current.view);
    current.hasMoved = true;

    if (grip.kind === 'background') {
      showView(panned(latestView.current, now.x - before.x, now.y - before.y));
      return;
    }
    const pointer = fromScreen(current.view, size, startsAt, now.x, now.y);
    const held = { x: pointer.x + current.grab.x, z: pointer.z + current.grab.z };
    dragTo(current, held, isSnapping !== event.altKey);
  };

  const panned = (from: View, dx: number, dy: number): View => ({
    ...from,
    x: from.x - dx / from.scale,
    z: from.z - (dy / from.scale) * (startsAt === 'top' ? 1 : -1),
  });

  const dragTo = (current: Drag, held: { x: number; z: number }, isSnapped: boolean) => {
    const { grip, shape: before } = current;
    const places = positionsOf(before);
    const tenth = (mm: number) => Math.round(mm * 10) / 10;
    const reach = SNAP_PIXELS / view.scale;
    if (grip.kind === 'point') {
      const { index } = grip;
      const wanted = { r: Math.max(0, held.x - centreAt(index)), z: held.z };
      const others = places.flatMap((place, i) => (i === index ? [] : [{ index: i, at: place }]));
      const step = UNITS[unit].mm / 10 ** UNITS[unit].digits / 2;
      const snapped = isSnapped ? snapPoint(wanted, others, reach, Math.max(0.5, step)) : null;
      setSnap(snapped);
      const to = snapped?.at ?? { r: tenth(wanted.r), z: tenth(wanted.z) };
      preview(moveNode(before, index, to));
      // Heights count from the first point, so the view follows it to keep the others in place.
      if (index === 0) showView({ ...current.view, z: current.view.z - to.z });
    } else if (grip.kind === 'section') {
      const from = fromScreen(current.view, size, startsAt, current.start.x, current.start.y);
      const by = { r: tenth(held.x - from.x), z: tenth(held.z - from.z) };
      preview(moveSection(before, grip.index, by));
      if (grip.index === 0 && before.segments.length > 1) {
        showView({ ...current.view, z: current.view.z - by.z });
      }
    } else if (grip.kind === 'handle') {
      const { index, side: handleSide } = grip;
      const from = places[index];
      let [dr, dz] = [held.x - centreAt(index) - from.r, held.z - from.z];
      if (isSnapped) {
        // Directions along the axis, square to it and halfway between are the useful ones.
        const angle = Math.atan2(dr, dz);
        const round = (Math.round(angle / (Math.PI / 4)) * Math.PI) / 4;
        const length = Math.hypot(dr, dz);
        if (Math.abs(angle - round) * length < reach) {
          [dr, dz] = [length * Math.sin(round), length * Math.cos(round)];
        }
      }
      preview(moveHandle(before, index, handleSide, { r: from.r + dr, z: from.z + dz }));
    }
  };

  const release = (event: PointerEvent) => {
    touches.current.delete(event.pointerId);
    const current = drag.current;
    if (current === null || event.pointerId !== current.pointer) return;
    drag.current = null;
    setSnap(null);
    if (current.grip.kind === 'background') {
      if (!current.hasMoved) onSelect(null);
    } else if (current.hasMoved) {
      onCommit(latestShape.current);
    }
  };

  const cancel = () => {
    const current = drag.current;
    drag.current = null;
    setSnap(null);
    onPreview(null);
    if (current?.hasMoved) showView(current.view);
  };

  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => {
    // Before anything else, so that a drag is all that these keys take back.
    const press = (event: globalThis.KeyboardEvent) => {
      const isUndo = (event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key);
      if (drag.current === null || !(isUndo || event.key === 'Escape')) return;
      event.preventDefault();
      event.stopPropagation();
      cancelRef.current();
    };
    window.addEventListener('keydown', press, { capture: true });
    return () => window.removeEventListener('keydown', press, { capture: true });
  }, []);

  const addAt = (segment: number, event: { clientX: number; clientY: number }) => {
    const { left, top } = svg.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const { rows } = sketch[segment];
    const distances = rows.map((row) => {
      const place = at(centreOf(row, side) + row.radius, row.z);
      return Math.hypot(place.x - event.clientX + left, place.y - event.clientY + top);
    });
    const nearest = distances.indexOf(Math.min(...distances));
    onCommit(addNode(shape, segment, nearest / (rows.length - 1)));
    onSelect({ kind: 'point', index: segment + 1 });
  };

  const pressKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') return onSelect(null);
    if (event.key === '+' || event.key === '=') return zoom(1.25);
    if (event.key === '-') return zoom(0.8);
    if (event.key === '0') return showAll();
    const isOnShape = event.target === root.current || svg.current?.contains(event.target as Node);
    if (selection === null || !isOnShape) return;
    const { kind, index } = selection;
    if ((event.key === 'Delete' || event.key === 'Backspace') && kind === 'point') {
      if (!canRemoveNode(shape)) return;
      event.preventDefault();
      onCommit(removeNode(shape, index));
      onSelect(null);
      root.current?.focus();
      return;
    }
    const steps: Record<string, readonly [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, startsAt === 'top' ? -1 : 1],
      ArrowDown: [0, startsAt === 'top' ? 1 : -1],
    };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const by = (event.shiftKey ? 10 : 1) * (unit === 'in' ? 25.4 / 16 : 1);
    const [r, z] = [step[0] * by, step[1] * by];
    const from = positions[index];
    onCommit(
      kind === 'point'
        ? moveNode(shape, index, { r: from.r + r, z: from.z + z })
        : moveSection(shape, index, { r, z }),
      `${kind} ${index} by keys`,
    );
  };

  const rows = useMemo(
    () => sketch.flatMap(({ rows: own }, i) => (i === 0 ? own : own.slice(1))),
    [sketch],
  );
  const extents = useMemo(
    () => rows.map((row) => ({ ...extentOf(row, shape, side), z: row.z })),
    [rows, shape, side],
  );
  const silhouette = `${linePath([
    ...extents.map(({ right, z }) => at(right, z)),
    ...extents.toReversed().map(({ left, z }) => at(left, z)),
  ])}Z`;

  const spotAt = ({ segment, at: along }: Spot) => {
    // A result can be older than the shape, which may have fewer sections by now.
    const shown = sketch[Math.min(segment, sketch.length - 1)];
    const row = shown.rows[Math.round(along * (shown.rows.length - 1))];
    const { r, z } = sampleCurve(shown.curve, along);
    return at(centreOf(row, side) + r, z);
  };
  const stretchPath = ({ from, to }: { from: Spot; to: Spot }) => {
    const [start, end] = [from.segment + from.at, to.segment + to.at];
    const count = Math.max(1, Math.ceil((end - start) * 32));
    return linePath(
      Array.from({ length: count + 1 }, (_, i) => {
        const position = start + ((end - start) * i) / count;
        const segment = Math.min(Math.floor(position), to.segment);
        return spotAt({ segment, at: position - segment });
      }),
    );
  };

  const stitchMarker = props.stitchAt && spotAt(props.stitchAt);

  const handles =
    selection === null
      ? []
      : (selection.kind === 'point'
          ? [
              { index: selection.index, side: 'in' as const },
              { index: selection.index, side: 'out' as const },
            ]
          : [
              { index: selection.index, side: 'out' as const },
              { index: selection.index + 1, side: 'in' as const },
            ]
        )
          .filter(({ index, side: s }) => (s === 'in' ? index > 0 : index < nodes.length - 1))
          .map((handle) => {
            const { from, to } = drawnHandle(shape, handle.index, handle.side);
            const centre = centreAt(handle.index);
            return { ...handle, from: at(centre + from.r, from.z), to: at(centre + to.r, to.z) };
          });

  const selected = selection?.kind === 'point' ? selection.index : null;
  const places = nodes.map((_, index) => placeOf(index));
  const marks = placeMarks(
    findings.flatMap(({ finding, weight }) =>
      finding.spots.map((spot) => ({ finding, weight, spot: spotAt(spot) })),
    ),
    [...places, ...handles.map(({ to }) => to)],
    size,
  );
  const numbers = numbered(places, selected);
  const sizeText = (index: number) => {
    const shown = isRoundOutline(nodes[index].section) ? measure : 'around';
    const how = shown === 'radius' ? 'from the centre' : shown;
    return `${formatLength(sizeOf(shape, index) * MEASURES[shown], unit)} ${how}`;
  };
  /** What the size of the selected point should not cover. */
  const taken: readonly Box[] = [
    { left: 0, right: GRID_NUMBERS.width, top: 0, bottom: size.height },
    { left: 0, right: size.width, top: size.height - GRID_NUMBERS.height, bottom: size.height },
    { left: size.width - TOOLS.width, right: size.width, top: 0, bottom: TOOLS.height - 14 },
    ...(isRound ? [] : [{ left: 0, right: SEEN_FROM.width, top: 0, bottom: SEEN_FROM.height }]),
    ...handles.map(({ to }) => boxAround(to, 9)),
    ...places.map((place) => boxAround(place, 10)),
    ...[...numbers].map((index) => boxAround({ x: places[index].x + 19, y: places[index].y }, 8)),
    ...marks.map((mark) => boxAround(mark, 12)),
    ...sketch.flatMap(({ rows: own }) =>
      own.map((row) => boxAround(at(centreOf(row, side) + row.radius, row.z), 3)),
    ),
  ];
  const holdOf = (index: number) => {
    const gaps = [places[index - 1], places[index + 1]]
      .filter((other) => other !== undefined)
      .map((other) => Math.hypot(other.x - places[index].x, other.y - places[index].y));
    return Math.min(HOLD.most, Math.max(HOLD.least, Math.min(...gaps) / 2));
  };
  if (size.width === 0) {
    return (
      <div className="drawing">
        <svg ref={svg} aria-hidden="true" />
      </div>
    );
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: keys reach it from the points inside
    <div className="drawing" ref={root} tabIndex={-1} onKeyDown={pressKey}>
      <svg
        ref={svg}
        onPointerDown={(event) => press(event, { kind: 'background' })}
        onPointerMove={move}
        onPointerUp={release}
        // The capture of the pointer brings double clicks here, whatever they are on.
        onDoubleClick={(event) => {
          if (selection?.kind === 'section') addAt(selection.index, event);
        }}
        onPointerCancel={(event) => {
          touches.current.delete(event.pointerId);
          cancel();
        }}
      >
        <title>Side of the object</title>
        <Grid view={view} size={size} startsAt={startsAt} />
        <path className="body" d={silhouette} />
        {[...findings]
          .reverse()
          .map(
            ({ finding, weight }, i) =>
              finding.stretch && (
                <path
                  key={i}
                  className={`stretch ${weight} ${finding === props.activeFinding ? 'active' : ''}`}
                  d={stretchPath(finding.stretch)}
                />
              ),
          )}
        {sketch.map((segment, index) => {
          const path = linePath(
            segment.rows.map((row) => at(centreOf(row, side) + row.radius, row.z)),
          );
          return (
            <g
              key={index}
              className={`section ${isSelected(selection, 'section', index) ? 'selected' : ''}`}
              data-testid={`section-${index + 1}`}
              onPointerDown={(event) => press(event, { kind: 'section', index })}
            >
              <path className="hit" d={path} />
              <path className="line" d={path} />
            </g>
          );
        })}
        {snap !== null && selected !== null && (
          <SnapLines snap={snap} place={placeOf(selected)} placeOf={placeOf} axis={at(0, 0).x} />
        )}
        {selected !== null && positions[selected].r > 0 && (
          <Dimension
            from={at(centreAt(selected) - positions[selected].r, positions[selected].z)}
            to={placeOf(selected)}
            size={size}
            taken={taken}
            text={[sizeText(selected), around?.[selected] ? `${around[selected]} stitches` : '']
              .filter(Boolean)
              .join(', ')}
          />
        )}
        {handles.map(({ index, side: handleSide, from, to }) => (
          <g
            key={`${index} ${handleSide}`}
            className="handle"
            data-testid={`handle-${index + 1}-${handleSide}`}
            onPointerDown={(event) => press(event, { kind: 'handle', index, side: handleSide })}
          >
            <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
            <circle className="hit" cx={to.x} cy={to.y} r="16" />
            <rect x={to.x - 5} y={to.y - 5} width="10" height="10" />
          </g>
        ))}
        {nodes.map((_, index) => {
          const { x, y } = places[index];
          const text = `${sizeText(index)}, ${formatLength(positions[index].z, unit)} from the start`;
          return (
            // biome-ignore lint/a11y/useSemanticElements: buttons cannot be drawn in an SVG
            <g
              key={index}
              className={`point ${selected === index ? 'selected' : ''} ${nodes[index].tangent.kind === 'corner' ? 'corner' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`Point ${index + 1}, ${text}`}
              aria-pressed={selected === index}
              data-testid={`point-${index + 1}`}
              onPointerDown={(event) => press(event, { kind: 'point', index })}
              onFocus={() => onSelect({ kind: 'point', index })}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onSelect({ kind: 'point', index });
              }}
            >
              <circle className="hit" cx={x} cy={y} r={holdOf(index)} />
              <circle className="ring" cx={x} cy={y} r="8" />
              {numbers.has(index) && (
                <text x={x + 14} y={y + 4}>
                  {index + 1}
                </text>
              )}
            </g>
          );
        })}
        {stitchMarker !== null && (
          <g
            className="stitch-marker"
            data-testid="stitch-marker"
            transform={`translate(${stitchMarker.x} ${stitchMarker.y})`}
          >
            <path d="M-26 0h20M0 -6l6 6-6 6-6-6z" />
          </g>
        )}
        {marks.map(({ finding, weight, spot, x, y }, i) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: the list below offers the same
          <g
            key={i}
            className={`mark ${weight}`}
            data-testid="mark"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => props.onFinding(finding)}
          >
            <line x1={spot.x} y1={spot.y} x2={x} y2={y} />
            <circle className="hit" cx={x} cy={y} r="14" />
            <g transform={`translate(${x - 10} ${y - 10})`}>
              <WeightIcon weight={weight} />
            </g>
          </g>
        ))}
      </svg>
      <div className="over-drawing">
        {!isRound && (
          <div className="seen-from">
            <Choice
              label="Seen from"
              isLabelHidden
              value={seenFrom}
              options={[
                { value: 'front', label: 'Front' },
                { value: 'side', label: 'Side' },
              ]}
              onChange={(value) => {
                setSeenFrom(value);
                setChosenView(null);
              }}
            />
            <p className="hint">Filled: what you see. Line: its size if every row were round.</p>
          </div>
        )}
        <div className="drawing-tools">
          <button type="button" className="icon" title="Zoom in" onClick={() => zoom(1.25)}>
            <Plus aria-hidden="true" />
            <span className="visually-hidden">Zoom in</span>
          </button>
          <button type="button" className="icon" title="Zoom out" onClick={() => zoom(0.8)}>
            <Minus aria-hidden="true" />
            <span className="visually-hidden">Zoom out</span>
          </button>
          <button type="button" className="icon" title="Show all of it" onClick={showAll}>
            <Maximize aria-hidden="true" />
            <span className="visually-hidden">Show all of it</span>
          </button>
          <button
            type="button"
            className="icon"
            title="Snap to other points and round sizes (hold Alt to switch while dragging)"
            aria-pressed={isSnapping}
            onClick={() => setPreferences({ isSnapping: !isSnapping })}
          >
            <Magnet aria-hidden="true" />
            <span className="visually-hidden">Snap to other points and round sizes</span>
          </button>
        </div>
      </div>
    </div>
  );
});

function Grid({ view, size, startsAt }: { view: View; size: Size; startsAt: StartsAt }) {
  const [{ unit }] = usePreferences();
  const perUnit = view.scale * UNITS[unit].mm;
  const step = gridStep(perUnit, 56) * UNITS[unit].mm;
  const corners = [
    fromScreen(view, size, startsAt, 0, 0),
    fromScreen(view, size, startsAt, size.width, size.height),
  ];
  const lines = (a: number, b: number) => {
    const first = Math.ceil(Math.min(a, b) / step);
    const last = Math.floor(Math.max(a, b) / step);
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * step);
  };
  const axis = toScreen(view, size, startsAt, 0, 0).x;
  return (
    // biome-ignore lint/a11y/noAriaHiddenOnFocusable: nothing in it takes the focus
    <g className="grid" aria-hidden="true">
      {lines(corners[0].x, corners[1].x).map((mm) => {
        const { x } = toScreen(view, size, startsAt, mm, 0);
        return (
          <g key={mm}>
            <line x1={x} y1="0" x2={x} y2={size.height} />
            <text x={x + 4} y={size.height - 6}>
              {formatNumber(Math.abs(mm), unit)}
            </text>
          </g>
        );
      })}
      {lines(corners[0].z, corners[1].z).map((mm) => {
        const { y } = toScreen(view, size, startsAt, 0, mm);
        const isOverLabels = y > size.height - 24;
        return isOverLabels ? null : (
          <g key={mm}>
            <line x1="0" y1={y} x2={size.width} y2={y} />
            <text x="6" y={y - 4}>
              {mm === 0 ? `0 ${unit}` : formatNumber(mm, unit)}
            </text>
          </g>
        );
      })}
      <line className="axis" x1={axis} y1="0" x2={axis} y2={size.height} />
    </g>
  );
}

interface Place {
  readonly x: number;
  readonly y: number;
}

/** Puts a mark beside each place, below the buttons and clear of others and of what can be dragged. */
function placeMarks<T extends { readonly spot: Place }>(
  marks: readonly T[],
  grips: readonly Place[],
  size: Size,
) {
  const isOn = (grip: Place, x: number, y: number) =>
    Math.abs(grip.x - x) < 24 && Math.abs(grip.y - y) < 24;
  const downwards = grips.toSorted((a, b) => a.y - b.y);
  const placed: (T & Place)[] = [];
  for (const mark of marks.toSorted((a, b) => a.spot.y - b.spot.y)) {
    const x = Math.max(14, Math.min(size.width - 14, mark.spot.x + 38));
    const isBelowTools = x > size.width - TOOLS.width;
    let y = Math.max(isBelowTools ? TOOLS.height : 14, mark.spot.y - 14);
    for (const other of placed) {
      if (Math.abs(other.x - x) < 24 && y < other.y + 24) y = other.y + 24;
    }
    for (const grip of downwards) if (isOn(grip, x, y)) y = grip.y + 24;
    placed.push({ ...mark, x, y });
  }
  // Where they reach past the bottom, they move back up together.
  const kept: typeof placed = [];
  for (const mark of placed.toReversed()) {
    let y = Math.min(mark.y, size.height - GRID_NUMBERS.height - 14);
    for (const other of kept) {
      if (Math.abs(other.x - mark.x) < 24 && y > other.y - 24) y = Math.min(y, other.y - 24);
    }
    for (const grip of downwards.toReversed()) {
      if (y < mark.y && isOn(grip, mark.x, y)) y = grip.y - 24;
    }
    kept.push({ ...mark, y });
  }
  return kept.toReversed();
}

/** The points with room for their number. The selected one comes first. */
function numbered(places: readonly Place[], selected: number | null): ReadonlySet<number> {
  const shown = new Set<number>();
  const order = places.map((_, i) => i).sort((a, b) => +(b === selected) - +(a === selected));
  for (const index of order) {
    const x = places[index].x + 18;
    const { y } = places[index];
    const isFree = places.every(
      (other, i) =>
        i === index ||
        ((Math.abs(other.x - x) > 13 || Math.abs(other.y - y) > 13) &&
          (!shown.has(i) || Math.abs(other.x + 18 - x) > 12 || Math.abs(other.y - y) > 12)),
    );
    if (isFree || index === selected) shown.add(index);
  }
  return shown;
}

const boxAround = ({ x, y }: Place, reach: number): Box => ({
  left: x - reach,
  right: x + reach,
  top: y - reach,
  bottom: y + reach,
});

/** Pixels that a character takes on average, and the height of a line. */
const CHARACTER = 6.4;
const LINE = 18;

interface DimensionProps {
  readonly from: Place;
  readonly to: Place;
  readonly text: string;
  readonly size: Size;
  readonly taken: readonly Box[];
}

/** The size of a point as a line across the object, with its text where there is room for it. */
function Dimension({ from, to, text, size, taken }: DimensionProps) {
  const width = text.length * CHARACTER;
  const middle = (from.x + to.x) / 2;
  const within = (value: number, most: number) => Math.max(0, Math.min(most, value));
  const box = (x: number, y: number): Box => {
    const left = within(x, size.width - width);
    const top = within(y - LINE / 2, size.height - LINE);
    return { left, right: left + width, top, bottom: top + LINE };
  };
  const levels = [-14, 14, -30, 30, -46, 46, -62, 62].map((by) => from.y + by);
  const isInside = to.x - from.x > width + 30;
  const candidates = [
    ...(isInside ? [box(middle - width / 2, from.y - 14)] : []),
    ...(from.x - 10 - width >= 0 ? [box(from.x - 10 - width, from.y)] : []),
    ...levels.flatMap((y) =>
      [from.x - 10 - width, middle - width / 2, GRID_NUMBERS.width].map((left) => box(left, y)),
    ),
    box(to.x + 32, from.y),
    ...levels.map((y) => box(to.x + 14, y)),
  ];
  const { left, top } = leastCovering(candidates, taken);
  return (
    // biome-ignore lint/a11y/noAriaHiddenOnFocusable: nothing in it takes the focus
    <g className="dimension" aria-hidden="true">
      <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
      <line x1={from.x} y1={from.y - 5} x2={from.x} y2={from.y + 5} />
      <text x={left + width / 2} y={top + LINE - 5}>
        {text}
      </text>
    </g>
  );
}

interface SnapLinesProps {
  readonly snap: Snap;
  readonly place: Place;
  readonly placeOf: (index: number) => Place;
  readonly axis: number;
}

function SnapLines({ snap: { sizeOf: same, heightOf }, place, placeOf, axis }: SnapLinesProps) {
  const other = typeof same === 'number' ? placeOf(same) : null;
  const level = heightOf === null ? null : placeOf(heightOf);
  return (
    <g className="snap">
      {other && <line x1={place.x} y1={place.y} x2={other.x} y2={other.y} />}
      {level && <line x1={place.x} y1={place.y} x2={level.x} y2={level.y} />}
      {same === 'axis' && <line x1={axis} y1={place.y - 40} x2={axis} y2={place.y + 40} />}
    </g>
  );
}
