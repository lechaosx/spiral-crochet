import { type Join, partNames, type RowProfile, sampleCurve } from '@spiral-crochet/core';
import { type RefObject, useMemo, useRef, useState } from 'react';
import { type Stand, standAt } from '../object/stand.ts';
import type { Spot } from '../pattern/spot.ts';
import type { Finding } from '../pattern/summary.ts';
import {
  addNode,
  canRemoveNode,
  drawnHandle,
  fabricOf,
  moveHandle,
  moveNode,
  moveSection,
  removeNode,
  setFabricLength,
  sizeOf,
} from '../shape/edits.ts';
import { nodesOf, positionsOf, type Shape, type Side, sketchOf } from '../shape/nodes.ts';
import { reachOf } from '../shape/outline.ts';
import {
  boundsOf,
  centreOf,
  extentOf,
  isRoundOutline,
  isTurned,
  roundStep,
  type SeenFrom,
  type Snap,
  type StartsAt,
  snapPoint,
} from '../shape/view.ts';
import { usePreferences } from '../ui/preferences.ts';
import { spread } from '../ui/spread.ts';
import { formatLength, radiusPer } from '../units.ts';
import type { FindingEntry } from './Findings.tsx';
import { columnsBeside, roomOnSheet } from './room.ts';
import { aroundTag, axisTag, MeasureHead } from './row-tags.tsx';
import { type SizeTag, SizeTags, TAG_WIDTH } from './SizeTags.tsx';
import { isPointLocked, isSelected, nameOfPoint, type Selection } from './selection.ts';
import { Grid, linePath, type Place, ShowAllButton, useDrawingKeys, useSheet } from './sheet.tsx';
import { WeightIcon } from './WeightIcon.tsx';

export interface DrawingProps {
  /** The shape as it is, including a drag that is not finished. */
  readonly shape: Shape;
  readonly startsAt: StartsAt;
  readonly selection: Selection | null;
  readonly onSelect: (selection: Selection | null) => void;
  readonly onPreview: (shape: Shape | null) => void;
  readonly onCommit: (shape: Shape, joins?: string) => void;
  /** Parts that are crocheted, or begun, and stay as they are. */
  readonly begun: number;
  /** The size that is typed from the beginning, by its key. */
  readonly typedSize: string | null;
  /** Is told how the sheet shows the object. */
  readonly stand: RefObject<Stand | null>;
}

interface SideDrawingProps extends DrawingProps {
  readonly seenFrom: SeenFrom;
  readonly findings: readonly FindingEntry[];
  readonly activeFinding: Finding | null;
  readonly onFinding: (finding: Finding) => void;
}

type Grip =
  | { readonly kind: 'point'; readonly index: number }
  | { readonly kind: 'section'; readonly index: number }
  | { readonly kind: 'handle'; readonly index: number; readonly side: Side };

const SNAP_PIXELS = 7;
/** Points can be held from this far away, but no further than halfway to the next one. */
const HOLD = { least: 12, most: 22 };
/** Things this close to a press can each be meant by it. */
const UNCLEAR = { mouse: 5, finger: 22 };
/** Pixels from a side to what adds a point to it */
const ADDING_AWAY = 32;

/** The object from the side, as large as it will be, to change its shape by hand. */
export function Drawing(props: SideDrawingProps) {
  const { shape, startsAt, selection, onSelect, onPreview, onCommit, seenFrom } = props;
  const { findings, activeFinding, begun, typedSize, stand } = props;
  const [{ unit, measure, isSnapping }] = usePreferences();
  const [snap, setSnap] = useState<Snap | null>(null);
  /** Where the pointer was last on a chosen side, from 0 to 1 along it. A point can be added there. */
  const [adding, setAdding] = useState({ segment: 0, at: 0.5 });
  /** What a press would take where the pointer is. */
  const [over, setOver] = useState<Grip | null>(null);
  const root = useRef<HTMLDivElement>(null);
  /** The first click can have led here, and chosen what is to be drawn. */
  const isSecondClick = useRef(false);
  /** What was chosen when the pointer came down. */
  const chosenBefore = useRef<Selection | null>(null);

  const sketch = sketchOf(shape);
  const nodes = nodesOf(shape);
  const names = partNames(shape);
  const positions = positionsOf(shape);
  const isRound = useMemo(() => isTurned(shape), [shape]);
  const side: SeenFrom = isRound ? 'front' : seenFrom;
  const bounds = useMemo(() => boundsOf(shape, sketch, side), [shape, sketch, side]);
  const latestShape = useRef(shape);
  latestShape.current = shape;
  const preview = (next: Shape) => {
    latestShape.current = next;
    onPreview(next);
  };
  const centreAt = (index: number) => {
    const { offset } = nodes[index];
    return side === 'front' ? offset.x : offset.y;
  };

  /** Where the pointer began to drag a shape, which every step starts from again. */
  const dragged = useRef<Shape | null>(null);
  const pointElements = useRef<(SVGGElement | null)[]>([]);
  const sideElements = useRef<(SVGGElement | null)[]>([]);
  const sheet = useSheet<Grip>(bounds, startsAt, (size) => roomOnSheet(size).margins, {
    placeOf: (grip) => {
      // A side is dragged by both of its ends.
      if (grip.kind !== 'handle' && isPointLocked(grip.index, begun)) return null;
      if (grip.kind === 'point') {
        const { r, z } = positions[grip.index];
        return { x: centreAt(grip.index) + r, z };
      }
      if (grip.kind === 'handle') {
        const end = drawnHandle(shape, grip.index, grip.side)?.to;
        return end ? { x: centreAt(grip.index) + end.r, z: end.z } : null;
      }
      // A side that is not chosen yet lets the sheet be moved, so that nothing is bent by accident.
      return isSelected(chosenBefore.current, 'section', grip.index) ? { x: 0, z: 0 } : null;
    },
    onPress: (grip) => {
      if (grip.kind !== 'handle') onSelect(grip);
    },
    onTap: (grip) => {
      if (grip === null) {
        if (!isSecondClick.current) onSelect(null);
        return;
      }
      const meant = beneath.current ?? pressed.current;
      if (meant !== null && meant.kind !== 'handle' && meant !== grip) {
        pressed.current = meant;
        onSelect(meant);
      }
    },
    onDrag: (grip, to, start, event) => {
      dragged.current ??= shape;
      dragTo(dragged.current, grip, to, start, isSnapping !== event.altKey);
    },
    onDrop: () => {
      dragged.current = null;
      setSnap(null);
      onCommit(latestShape.current);
    },
    onCancel: () => {
      dragged.current = null;
      setSnap(null);
      onPreview(null);
    },
  });
  const { svg, size, view, at, press } = sheet;
  const { margins, gap, tagHeight, firstLevel } = roomOnSheet(size);
  // What is the same from all sides is drawn from the front.
  const aside = centreOf(shape.tip.offset, seenFrom) - centreOf(shape.tip.offset, side);
  stand.current = sheet.isReady
    ? standAt(seenFrom, { ...view, x: view.x + aside }, startsAt)
    : null;
  const placeOf = (index: number) => at(centreAt(index) + positions[index].r, positions[index].z);
  const pressed = useRef<Grip | null>(null);
  /** What else can be meant by a press, where what is next to it is chosen already. */
  const beneath = useRef<Selection | null>(null);
  const hold = (event: React.PointerEvent, grips: readonly [Grip, ...Grip[]]) => {
    const [grip] = grips;
    chosenBefore.current = selection;
    pressed.current = grip;
    const isAgain = grip.kind !== 'handle' && isSelected(selection, grip.kind, grip.index);
    const other = grips.find((one, i) => i > 0 && one.kind !== 'handle');
    beneath.current = isAgain && !isSecondClick.current ? ((other as Selection) ?? null) : null;
    press(event, draggedAt(event, grip));
  };

  /** The focus chooses as well, and the room to hold one point can lie over another. */
  const focusPressed = (event: React.MouseEvent) => {
    event.preventDefault();
    const grip = pressed.current;
    if (grip === null || grip.kind === 'handle') return;
    const elements = grip.kind === 'point' ? pointElements : sideElements;
    elements.current[grip.index]?.focus({ preventScroll: true });
  };

  /** Lights up what a press would take, before it. A finger is only there once it presses. */
  const lightUp = (event: React.PointerEvent, grip: Grip) => {
    if (event.pointerType !== 'mouse' || sheet.isDragging) return;
    if (over?.kind !== grip.kind || over.index !== grip.index) setOver(grip);
  };
  const isOver = (kind: Grip['kind'], index: number) =>
    !sheet.isDragging && over?.kind === kind && over.index === index;

  const dragTo = (
    before: Shape,
    grip: Grip,
    to: { x: number; z: number },
    start: { x: number; z: number },
    isSnapped: boolean,
  ) => {
    const places = positionsOf(before);
    const tenth = (mm: number) => Math.round(mm * 10) / 10;
    const reach = SNAP_PIXELS / view.scale;
    if (grip.kind === 'point') {
      const { index } = grip;
      const wanted = { r: Math.max(0, to.x - centreAt(index)), z: to.z };
      // What follows moves along, so it is nothing to line up with.
      const others = places.flatMap((place, i) =>
        i === index || (i > index && index > 0) ? [] : [{ index: i, at: place }],
      );
      const perMm = radiusPer(measure);
      const steps = {
        r: perMm * roundStep(perMm * view.scale, unit),
        z: roundStep(view.scale, unit),
      };
      const snapped = isSnapped ? snapPoint(wanted, others, reach, steps, places[index]) : null;
      setSnap(snapped);
      const next = snapped?.at ?? { r: tenth(wanted.r), z: tenth(wanted.z) };
      preview(moveNode(before, index, next));
      // Heights count from the first point, so the sheet follows it to keep the others in place.
      if (index === 0) sheet.follow({ x: 0, z: next.z });
    } else if (grip.kind === 'section') {
      const by = { r: tenth(to.x - start.x), z: tenth(to.z - start.z) };
      preview(moveSection(before, grip.index, by));
      if (grip.index === 0 && before.segments.length > 1) sheet.follow({ x: 0, z: by.z });
    } else {
      const { index } = grip;
      const from = places[index];
      let [dr, dz] = [to.x - centreAt(index) - from.r, to.z - from.z];
      if (isSnapped) {
        // Directions along the axis, square to it and halfway between are the useful ones.
        const angle = Math.atan2(dr, dz);
        const round = (Math.round(angle / (Math.PI / 4)) * Math.PI) / 4;
        const length = Math.hypot(dr, dz);
        if (Math.abs(angle - round) * length < reach) {
          [dr, dz] = [length * Math.sin(round), length * Math.cos(round)];
        }
      }
      preview(moveHandle(before, index, grip.side, { r: from.r + dr, z: from.z + dz }));
    }
  };

  const onSide = (row: RowProfile) => at(centreOf(row, side) + row.radius, row.z);
  const nearestOn = (segment: number, event: { clientX: number; clientY: number }): number => {
    const { left, top } = svg.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const { rows } = sketch[segment];
    const distances = rows.map((row) => {
      const place = onSide(row);
      return Math.hypot(place.x - event.clientX + left, place.y - event.clientY + top);
    });
    return distances.indexOf(Math.min(...distances)) / (rows.length - 1);
  };

  /** A place on a side, and one next to it inside the object. */
  const besideSide = (segment: number, share: number) => {
    const { rows } = sketch[segment];
    const row = Math.round(share * (rows.length - 1));
    const [before, from, after] = [
      Math.max(0, row - 1),
      row,
      Math.min(rows.length - 1, row + 1),
    ].map((i) => onSide(rows[i]));
    const [dx, dy] = [after.x - before.x, after.y - before.y];
    const by = ((startsAt === 'top' ? -1 : 1) * ADDING_AWAY) / Math.hypot(dx, dy);
    return { at: share, from, to: { x: from.x + by * dy, y: from.y - by * dx } };
  };

  const pressKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return onSelect(null);
    if (event.key === '+' || event.key === '=') return sheet.zoom(1.25);
    if (event.key === '-') return sheet.zoom(0.8);
    if (event.key === '0') return sheet.showAll();
    if (selection === null) return;
    const { kind, index } = selection;
    if (isPointLocked(index, begun)) return;
    const isSeen = sheet.isSeen(
      kind === 'point' ? [placeOf(index)] : sketch[index].rows.map(onSide),
    );
    if ((event.key === 'Delete' || event.key === 'Backspace') && kind === 'point') {
      const isOnShape = event.target === root.current || event.target instanceof SVGElement;
      if (!isOnShape || !isSeen || !canRemoveNode(shape)) return;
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
    if (!isSeen) sheet.showAll();
    const by = (event.shiftKey ? 10 : 1) * (unit === 'in' ? 25.4 / 16 : 1);
    const [r, z] = [step[0] * by, step[1] * by];
    const from = positions[index];
    onCommit(
      kind === 'point'
        ? moveNode(shape, index, { r: Math.max(0, from.r + r), z: from.z + z })
        : moveSection(shape, index, { r, z }),
      `${kind} ${index} by keys`,
    );
  };

  useDrawingKeys(root, pressKey, sheet.isReady ? seenFrom : null, typedSize !== null);

  const chooseByKey = (event: React.KeyboardEvent, chosen: Selection) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    onSelect(chosen);
  };

  const silhouetteOf = (drawn: Shape, from = 0, to?: number) => {
    const extents = sketchOf(drawn)
      .slice(from, to)
      .flatMap(({ rows: own }, i) => (i === 0 ? own : own.slice(1)))
      .map((row) => ({ ...extentOf(row, drawn, side), z: row.z }));
    return `${linePath([
      ...extents.map(({ right, z }) => at(right, z)),
      ...extents.toReversed().map(({ left, z }) => at(left, z)),
    ])}Z`;
  };
  const spotAt = ({ segment, at: along }: Spot, isLeft = false) => {
    // A result can be older than the shape, which may have fewer sections by now.
    const shown = sketch[Math.min(segment, sketch.length - 1)];
    const row = shown.rows[Math.round(along * (shown.rows.length - 1))];
    const { r, z } = sampleCurve(shown.curve, along);
    return at(centreOf(row, side) + (isLeft ? -r : r), z);
  };
  /** The row at a point, from one edge of the object to the other. */
  const rowAcross = (index: number) => {
    const { rows } = sketch[Math.max(0, index - 1)];
    const row = rows[index === 0 ? 0 : rows.length - 1];
    const { left, right } = extentOf(row, shape, side);
    return linePath([at(left, row.z), at(right, row.z)]);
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

  if (!sheet.isReady) {
    return (
      <div className="drawing">
        <svg ref={svg} aria-hidden="true" />
      </div>
    );
  }

  const handles = handlesOf(shape, selection)
    .filter(({ index, side: own }) => (own === 'in' ? index - 1 : index) >= begun)
    .map(({ index, side: handleSide, from, to }) => {
      const centre = centreAt(index);
      return {
        index,
        side: handleSide,
        from: at(centre + from.r, from.z),
        to: at(centre + to.r, to.z),
      };
    });
  const places = nodes.map((_, index) => placeOf(index));
  /**
   * Points and handles can be closer together than a finger is wide, and cover a short side. All that
   * can be meant, with the nearest first.
   */
  const gripsNear = (event: React.PointerEvent): readonly [Grip, ...Grip[]] => {
    const { left, top } = svg.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    const shortSides = sketch.flatMap(({ rows }, index) =>
      isShort(index) ? [[{ kind: 'section', index }, onSide(rows[rows.length >> 1])] as const] : [],
    );
    const grips: readonly (readonly [Grip, Place])[] = [
      ...places.map((place, index) => [{ kind: 'point', index }, place] as const),
      ...handles.map(({ index, side, to }) => [{ kind: 'handle', index, side }, to] as const),
      ...shortSides,
    ];
    const reach = event.pointerType === 'mouse' ? UNCLEAR.mouse : UNCLEAR.finger;
    const [nearest, ...others] = grips
      .map(([grip, { x, y }]) => ({
        grip,
        away: Math.hypot(x - event.clientX + left, y - event.clientY + top),
      }))
      .sort((a, b) => a.away - b.away);
    const near = others.filter(({ away }) => away <= reach);
    return [nearest.grip, ...near.map(({ grip }) => grip)];
  };
  /**
   * What a press drags. For a finger at a point that is the short side which is chosen and ends there, as
   * it cannot meet anything between its points. Without a drag the press chooses the point.
   */
  const draggedAt = (event: React.PointerEvent, grip: Grip): Grip =>
    event.pointerType !== 'mouse' &&
    grip.kind === 'point' &&
    chosenSide !== null &&
    isShort(chosenSide) &&
    (grip.index === chosenSide || grip.index === chosenSide + 1)
      ? { kind: 'section', index: chosenSide }
      : grip;
  const holdOf = (index: number) => {
    const gaps = [places[index - 1], places[index + 1]]
      .filter((other) => other !== undefined)
      .map((other) => Math.hypot(other.x - places[index].x, other.y - places[index].y));
    return Math.min(HOLD.most, Math.max(HOLD.least, Math.min(...gaps) / 2));
  };
  /** Whether the room to hold its points leaves too little of a side to press. */
  const isShort = (segment: number) => {
    const [from, to] = places.slice(segment);
    const room = holdOf(segment) + holdOf(segment + 1);
    return Math.hypot(to.x - from.x, to.y - from.y) - room < HOLD.least;
  };
  const chosenSide = selection?.kind === 'section' ? selection.index : null;
  const chosenPoint = selection?.kind === 'point' ? selection.index : null;

  // Sizes stand in two columns beside the object, level with what they belong to as far as they fit.
  const [first, last] = [bounds.left, bounds.right].map((mm) => at(mm, 0).x);
  const columns = columnsBeside(first, last, size, gap);
  const lengthMiddle = (segment: number) => (places[segment].y + places[segment + 1].y) / 2;
  const isShown = (y: number) => y > 0 && y < size.height;
  const spreadOut = (wanted: readonly number[]) => {
    const shown = wanted.map((y, i) => ({ y, i })).filter(({ y }) => isShown(y));
    const levels = spread(
      shown.map(({ y }) => y),
      tagHeight + 2,
      firstLevel,
      size.height - margins.bottom,
    );
    return new Map(shown.map(({ i }, k) => [i, levels[k]]));
  };
  const sizeLevels = spreadOut(places.map(({ y }) => y));
  const lengthLevels = spreadOut(sketch.map((_, segment) => lengthMiddle(segment)));
  const tooShort = findings.flatMap(({ finding: { diagnostic } }) =>
    diagnostic.kind === 'invalid-geometry' && 'segment' in diagnostic ? [diagnostic.segment] : [],
  );
  const sizeTag = (index: number): readonly SizeTag[] => {
    const y = sizeLevels.get(index);
    return y === undefined ? [] : [aroundTag({ ...props, index, y, measure })];
  };
  const lengthTag = (segment: number): readonly SizeTag[] => {
    const y = lengthLevels.get(segment);
    if (y === undefined) return [];
    return [
      {
        key: `length ${segment}`,
        label: `Length of ${names[segment]} along the fabric`,
        mm: fabricOf(shape, segment),
        least: 1,
        place: 'left',
        y,
        isChosen: chosenSide === segment,
        isWrong: tooShort.includes(segment),
        isLocked: segment < begun,
        onChoose: () => onSelect({ kind: 'section', index: segment }),
        onCommit: (mm, joins) => onCommit(setFabricLength(shape, segment, mm), joins),
      },
    ];
  };
  const tags = nodes.flatMap((_, index) => [
    ...sizeTag(index),
    ...(index < sketch.length ? lengthTag(index) : []),
  ]);
  if (chosenPoint !== null && !isRoundOutline(nodes[chosenPoint].section)) {
    const axis = side === 'front' ? 'width' : 'depth';
    // On the half without points, as the start can be level with it.
    const middle = centreAt(chosenPoint) - reachOf(shape, chosenPoint, axis) / 2;
    const { x, y } = at(middle, positions[chosenPoint].z);
    tags.push(...axisTag({ ...props, index: chosenPoint, axis, x, y }));
  }
  const ruler = columns.left + TAG_WIDTH + 14;
  const marks = findings.flatMap(({ finding, weight, title }) =>
    finding.spots.map((spot) => ({ finding, weight, title, spot: spotAt(spot, true) })),
  );
  const markLevels = spread(
    marks.map(({ spot }) => spot.y + 14),
    24,
    firstLevel + 12,
    size.height - margins.bottom,
  );

  return (
    <div className="drawing" ref={root} tabIndex={-1}>
      <svg
        ref={svg}
        {...sheet.handlers}
        onMouseDownCapture={({ detail }) => {
          isSecondClick.current = detail > 1;
        }}
      >
        <title>Side of the object</title>
        <Grid view={view} size={size} startsAt={startsAt} />
        <path className="body" d={silhouetteOf(shape)} />
        {begun > 0 && (
          <>
            <pattern id="crocheted" width="7" height="7" patternUnits="userSpaceOnUse">
              <path d="M0 7 7 0" />
            </pattern>
            <path className="crocheted" d={silhouetteOf(shape, 0, begun)} />
          </>
        )}
        {sketch.map((_, index) => {
          const state = chosenSide === index ? 'chosen' : isOver('section', index) ? 'over' : null;
          return (
            state && (
              <path
                key={index}
                className={`part ${state}`}
                d={silhouetteOf(shape, index, index + 1)}
              />
            )
          );
        })}
        {[...findings]
          .reverse()
          .map(
            ({ finding, weight }, i) =>
              finding.stretch && (
                <path
                  key={i}
                  className={`stretch ${weight} ${finding === activeFinding ? 'active' : ''}`}
                  d={stretchPath(finding.stretch)}
                />
              ),
          )}
        {sketch.map((segment, index) => {
          const path = linePath(segment.rows.map(onSide));
          const isChosen = chosenSide === index;
          return (
            // biome-ignore lint/a11y/useSemanticElements: buttons cannot be drawn in an SVG
            <g
              key={index}
              className={`side ${isChosen ? 'chosen' : ''} ${isOver('section', index) ? 'over' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`Side of ${names[index]}`}
              aria-pressed={isChosen}
              data-testid={`side-${index + 1}`}
              ref={(element) => {
                sideElements.current[index] = element;
              }}
              onPointerDown={(event) => {
                setAdding({ segment: index, at: nearestOn(index, event) });
                hold(event, [
                  { kind: 'section', index },
                  ...(isShort(index) ? gripsNear(event) : []).filter(
                    (grip) => grip.kind !== 'section' || grip.index !== index,
                  ),
                ]);
              }}
              onPointerMove={(event) => {
                lightUp(event, { kind: 'section', index });
                if (isChosen && !sheet.isDragging) {
                  setAdding({ segment: index, at: nearestOn(index, event) });
                }
              }}
              onPointerLeave={() => setOver(null)}
              onFocus={() => onSelect({ kind: 'section', index })}
              onKeyDown={(event) => chooseByKey(event, { kind: 'section', index })}
            >
              <path className="hit" d={path} />
              <path className="line" d={path} />
            </g>
          );
        })}
        {chosenPoint !== null && <path className="row-of-point" d={rowAcross(chosenPoint)} />}
        {chosenSide !== null &&
          chosenSide >= begun &&
          !isShort(chosenSide) &&
          !sheet.isDragging && (
            <Adding
              {...besideSide(chosenSide, adding.segment === chosenSide ? adding.at : 0.5)}
              onAdd={(at) => {
                onCommit(addNode(shape, chosenSide, at));
                onSelect({ kind: 'point', index: chosenSide + 1 });
              }}
            />
          )}
        {snap !== null && chosenPoint !== null && (
          <SnapLines snap={snap} place={places[chosenPoint]} placeOf={placeOf} axis={at(0, 0).x} />
        )}
        <g className="leads">
          {[...sizeLevels].map(([index, y]) => (
            <path
              key={index}
              className={
                tags.some((tag) => tag.key === `size ${index}` && tag.isChosen) ? 'chosen' : ''
              }
              d={`M${places[index].x + 10} ${places[index].y}H${columns.right - 14}L${columns.right - 3} ${y}`}
            />
          ))}
          {[...lengthLevels].map(([segment, y]) => (
            <path
              key={segment}
              className={
                tags.some((tag) => tag.key === `length ${segment}` && tag.isChosen) ? 'chosen' : ''
              }
              d={`M${ruler - 4} ${places[segment].y}h8M${ruler} ${places[segment].y}V${places[segment + 1].y}m-4 0h8M${ruler} ${lengthMiddle(segment)}L${columns.left + TAG_WIDTH + 2} ${y}`}
            />
          ))}
        </g>
        {handles.map(({ index, side: handleSide, from, to }) => (
          <line
            key={`${index} ${handleSide}`}
            className="to-handle"
            x1={from.x}
            y1={from.y}
            x2={to.x}
            y2={to.y}
          />
        ))}
      </svg>
      {/* These can stand where the sizes do, and have to be reachable there as well. */}
      <div className="grips">
        {/* biome-ignore lint/a11y/noSvgWithoutTitle: each of the points has its own name */}
        <svg>
          {nodes.map(({ join }, index) => {
            const { x, y } = places[index];
            const isInner = index > 0 && index < nodes.length - 1;
            const drawn = isInner ? sketch[index - 1].join : null;
            const isUnmet = drawn !== null && drawn !== join;
            const how = isInner ? `, joined ${JOINED[join]}` : '';
            const around = `${formatLength(sizeOf(shape, index), unit)} around`;
            return (
              // biome-ignore lint/a11y/useSemanticElements: buttons cannot be drawn in an SVG
              <g
                key={index}
                className={`point ${chosenPoint === index ? 'chosen' : ''} ${isOver('point', index) ? 'over' : ''} ${isUnmet ? 'unmet' : ''} ${isPointLocked(index, begun) ? 'locked' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={`${nameOfPoint(shape, index)}, ${around}, ${formatLength(positions[index].z, unit)} from the start${how}${isUnmet ? ', which does not hold now' : ''}${isPointLocked(index, begun) ? ', crocheted already' : ''}`}
                aria-pressed={chosenPoint === index}
                data-testid={`point-${index + 1}`}
                onPointerDown={(event) => hold(event, gripsNear(event))}
                onPointerMove={(event) => lightUp(event, gripsNear(event)[0])}
                onPointerLeave={() => setOver(null)}
                ref={(element) => {
                  pointElements.current[index] = element;
                }}
                onMouseDown={focusPressed}
                onFocus={() => onSelect({ kind: 'point', index })}
                onKeyDown={(event) => chooseByKey(event, { kind: 'point', index })}
              >
                <circle className="hit" cx={x} cy={y} r={holdOf(index)} />
                <PointMark x={x} y={y} join={drawn} />
              </g>
            );
          })}
          {marks.map(({ finding, weight, title, spot }, i) => {
            const x = Math.max(columns.left + TAG_WIDTH + 13, spot.x - 28);
            return (
              // biome-ignore lint/a11y/noStaticElementInteractions: it only follows the pointer
              <g
                key={i}
                className={`mark ${weight}`}
                data-testid="mark"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={() => props.onFinding(finding)}
              >
                <title>{title}</title>
                <line x1={spot.x} y1={spot.y} x2={x} y2={markLevels[i]} />
                <circle className="back" cx={x} cy={markLevels[i]} r="11" />
                <g transform={`translate(${x - 9} ${markLevels[i] - 9})`}>
                  <WeightIcon weight={weight} />
                </g>
              </g>
            );
          })}
          {handles.map(({ index, side: handleSide, to }) => (
            // biome-ignore lint/a11y/noStaticElementInteractions: it only follows the pointer
            <g
              key={`${index} ${handleSide}`}
              className="handle"
              data-testid={`handle-${index + 1}-${handleSide}`}
              onPointerDown={(event) => hold(event, gripsNear(event))}
              onMouseDown={focusPressed}
            >
              <circle className="hit" cx={to.x} cy={to.y} r="16" />
              <rect x={to.x - 5} y={to.y - 5} width="10" height="10" />
            </g>
          ))}
        </svg>
      </div>
      <span className="tag-head in-left" style={{ left: columns.left }}>
        {unit} of fabric
      </span>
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

const JOINED: Record<Join, string> = {
  corner: 'with a corner',
  smooth: 'smoothly',
  'extra-smooth': 'extra smoothly',
};

/** Handles of the sides beside what is chosen that can be bent. */
function handlesOf(shape: Shape, selection: Selection | null) {
  if (selection === null) return [];
  const { kind, index } = selection;
  const ends: readonly (readonly [number, Side])[] =
    kind === 'point'
      ? [
          [index, 'in'],
          [index, 'out'],
        ]
      : [
          [index, 'out'],
          [index + 1, 'in'],
        ];
  return ends.flatMap(([node, side]) => {
    const drawn = drawnHandle(shape, node, side);
    return drawn === null ? [] : [{ ...drawn, index: node, side }];
  });
}

/** A corner is square, a smooth join round, and an extra smooth one has a second ring. */
function PointMark({ x, y, join }: Place & { readonly join: Join | null }) {
  if (join === 'corner') {
    return <path className="body-mark" d={`M${x} ${y - 8}l8 8-8 8-8-8z`} />;
  }
  return (
    <>
      {join === 'extra-smooth' && <circle className="ring" cx={x} cy={y} r="9.5" />}
      <circle className="body-mark" cx={x} cy={y} r={join === 'extra-smooth' ? 5.5 : 6.5} />
    </>
  );
}

interface AddingProps {
  /** Where it is along the side, from 0 to 1, and on the sheet. */
  readonly at: number;
  readonly from: Place;
  readonly to: Place;
  readonly onAdd: (at: number) => void;
}

/** Adds a point. It stands beside the line, where no press that is meant for the line meets it. */
const Adding = ({ at, from, to: { x, y }, onAdd }: AddingProps) => (
  // biome-ignore lint/a11y/noStaticElementInteractions: the panel has a button that does it
  <g
    className="adding"
    onPointerDown={(event) => event.stopPropagation()}
    onClick={() => onAdd(at)}
  >
    <title>Split here</title>
    <line x1={from.x} y1={from.y} x2={x} y2={y} />
    <circle className="hit" cx={x} cy={y} r="20" />
    <circle className="plus" cx={x} cy={y} r="9" />
    <path d={`M${x - 4.5} ${y}h9M${x} ${y - 4.5}v9`} />
  </g>
);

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
