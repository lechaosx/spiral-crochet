import { Maximize } from 'lucide-react';
import {
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  type Bounds,
  fitView,
  fromScreen,
  gridStep,
  isInView,
  isOffFit,
  type Size,
  type StartsAt,
  toScreen,
  type View,
  zoomAt,
} from '../shape/view.ts';
import { leaveField } from '../ui/leave-field.ts';
import { usePreferences } from '../ui/preferences.ts';
import { useSize } from '../ui/use-size.ts';
import { formatNumber, UNITS } from '../units.ts';

export interface Place {
  readonly x: number;
  readonly y: number;
}

/** A place on the sheet, in mm. */
export interface OnSheet {
  readonly x: number;
  readonly z: number;
}

/** What the pointer does to a thing on the sheet. `null` is the sheet itself. */
export interface Gestures<G> {
  /** Where a thing is, so that it does not jump under the pointer. Null if it cannot be dragged. */
  readonly placeOf: (grip: G) => OnSheet | null;
  readonly onPress?: (grip: G) => void;
  readonly onTap: (grip: G | null, at: OnSheet, event: PointerEvent) => void;
  readonly onDrag: (grip: G, to: OnSheet, start: OnSheet, event: PointerEvent) => void;
  readonly onDrop: (grip: G) => void;
  /** Also called for a drag that ends in nothing. */
  readonly onCancel: () => void;
}

interface Held<G> {
  readonly grip: G | null;
  readonly pointer: number;
  readonly start: Place;
  /** Where the thing was, and the pixels from the pointer to it. */
  readonly from: OnSheet | null;
  readonly grab: Place;
  /** How far the sheet has moved along, in mm. */
  followed: OnSheet;
  hasMoved: boolean;
}

/** Pixels that a pointer may wander before a press becomes a drag. */
const SLACK = 4;

/**
 * A flat sheet to draw on. Dragging a thing on it moves that thing, dragging anything else moves the
 * sheet, and the wheel or two fingers zoom it.
 */
export function useSheet<G>(
  bounds: Bounds,
  startsAt: StartsAt,
  marginsOf: (size: Size) => Parameters<typeof fitView>[3],
  gestures: Gestures<G>,
) {
  /** Null until there is a size to fit it into. */
  const [view, setView] = useState<View | null>(null);
  const [isDragging, setDragging] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const size = useSize(svg);
  const held = useRef<Held<G> | null>(null);
  const touches = useRef(new Map<number, Place>());
  /** Whether the view is still the one that shows everything. */
  const isFitted = useRef(true);
  const [isByHand, setByHand] = useState(false);

  const shown = view ?? { x: 0, z: 0, scale: 1 };
  // Several movements can come in before the next one is drawn.
  const latest = useRef(shown);
  latest.current = shown;
  const current = useRef(gestures);
  current.current = gestures;

  const showView = (next: View) => {
    isFitted.current = false;
    latest.current = next;
    setView(next);
  };
  const fitted = fitView(bounds, size, startsAt, marginsOf(size));
  const showAll = () => {
    if (size.width === 0) return;
    showView(fitted);
    isFitted.current = true;
    setByHand(false);
  };

  // The sheet stays where it is while the object changes, unless that leaves the view.
  const show = useRef(showAll);
  show.current = showAll;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another size of the window needs another fit
  useLayoutEffect(() => {
    if (isFitted.current) show.current();
  }, [size, startsAt]);
  const wasInView = useRef(true);
  const lastBounds = useRef(bounds);
  useEffect(() => {
    if (isDragging || size.width === 0 || view === null) return;
    const isIn = isInView(bounds, view, size);
    const isOther = lastBounds.current !== bounds;
    lastBounds.current = bounds;
    if (!isIn && wasInView.current && isOther) show.current();
    else wasInView.current = isIn;
  }, [bounds, view, size, isDragging]);

  const moveTo = (next: View) => {
    setByHand(true);
    showView(next);
  };
  const zoom = (factor: number, x = size.width / 2, y = size.height / 2) =>
    moveTo(zoomAt(latest.current, size, startsAt, { x, y }, factor));
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    // What stands above the sheet is part of it for a wheel.
    const element = svg.current?.parentElement;
    if (!element) return;
    // React listens to wheels passively, which would let the page scroll or zoom along.
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      const { left, top } = element.getBoundingClientRect();
      const factor = Math.exp(-event.deltaY * pixels * 0.002);
      zoomRef.current(factor, event.clientX - left, event.clientY - top);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  const placeIn = (event: { clientX: number; clientY: number }): Place => {
    const { left, top } = svg.current?.getBoundingClientRect() ?? { left: 0, top: 0 };
    return { x: event.clientX - left, y: event.clientY - top };
  };
  const at = (x: number, z: number) => toScreen(shown, size, startsAt, x, z);
  const from = (event: { clientX: number; clientY: number }) => {
    const { x, y } = placeIn(event);
    return fromScreen(latest.current, size, startsAt, x, y);
  };
  const panned = (seen: View, dx: number, dy: number): View => ({
    ...seen,
    x: seen.x - dx / seen.scale,
    z: seen.z - (dy / seen.scale) * (startsAt === 'top' ? 1 : -1),
  });

  const press = (event: PointerEvent, grip: G | null) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    const start = placeIn(event);
    touches.current.set(event.pointerId, start);
    svg.current?.setPointerCapture(event.pointerId);
    if (held.current !== null) {
      // A second finger turns moving the sheet into zooming. It does not disturb other drags.
      if (held.current.from === null) held.current.hasMoved = true;
      return;
    }
    leaveField();
    const place = grip === null ? null : current.current.placeOf(grip);
    const pressed = place && toScreen(latest.current, size, startsAt, place.x, place.z);
    held.current = {
      grip,
      pointer: event.pointerId,
      start,
      from: place,
      grab: pressed ? { x: pressed.x - start.x, y: pressed.y - start.y } : { x: 0, y: 0 },
      followed: { x: 0, z: 0 },
      hasMoved: false,
    };
    if (grip !== null) current.current.onPress?.(grip);
  };

  /** The view without the way that the sheet has moved along with a drag. */
  const standing = ({ followed }: Held<G>): View => ({
    ...latest.current,
    x: latest.current.x + followed.x,
    z: latest.current.z + followed.z,
  });

  const move = (event: PointerEvent) => {
    const now = placeIn(event);
    const before = touches.current.get(event.pointerId);
    const drag = held.current;
    if (before === undefined || drag === null) return;
    touches.current.set(event.pointerId, now);
    if (drag.from === null && touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      const other = a === now ? b : a;
      const apart = (p: Place) => Math.max(20, Math.hypot(p.x - other.x, p.y - other.y));
      const middle = { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 };
      const factor = apart(now) / apart(before);
      const zoomed = zoomAt(latest.current, size, startsAt, middle, factor);
      moveTo(panned(zoomed, (now.x - before.x) / 2, (now.y - before.y) / 2));
      return;
    }
    if (event.pointerId !== drag.pointer) return;
    if (!drag.hasMoved && Math.hypot(now.x - drag.start.x, now.y - drag.start.y) < SLACK) return;
    if (drag.grip === null || drag.from === null) {
      const since = drag.hasMoved ? before : drag.start;
      drag.hasMoved = true;
      moveTo(panned(latest.current, now.x - since.x, now.y - since.y));
      return;
    }
    drag.hasMoved = true;
    setDragging(true);
    const { grab } = drag;
    const to = fromScreen(standing(drag), size, startsAt, now.x + grab.x, now.y + grab.y);
    current.current.onDrag(drag.grip, to, drag.from, event);
  };

  const release = (event: PointerEvent) => {
    touches.current.delete(event.pointerId);
    const drag = held.current;
    if (drag === null || event.pointerId !== drag.pointer) return;
    held.current = null;
    setDragging(false);
    if (!drag.hasMoved) gestures.onTap(drag.grip, from(event), event);
    else if (drag.grip !== null && drag.from !== null) gestures.onDrop(drag.grip);
  };

  const cancel = () => {
    const drag = held.current;
    held.current = null;
    setDragging(false);
    if (drag !== null && (drag.followed.x !== 0 || drag.followed.z !== 0)) showView(standing(drag));
    current.current.onCancel();
  };
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => {
    // Before anything else, so that a drag is all that these keys take back.
    const pressKey = (event: globalThis.KeyboardEvent) => {
      const isUndo = (event.ctrlKey || event.metaKey) && /^[zy]$/i.test(event.key);
      if (held.current === null || !(isUndo || event.key === 'Escape')) return;
      event.preventDefault();
      event.stopPropagation();
      cancelRef.current();
    };
    window.addEventListener('keydown', pressKey, { capture: true });
    return () => window.removeEventListener('keydown', pressKey, { capture: true });
  }, []);

  /** Moves the sheet along with a drag, by mm from where it was when the drag began. */
  const follow = (by: OnSheet) => {
    const drag = held.current;
    if (drag === null) return;
    const { x, z, scale } = standing(drag);
    drag.followed = by;
    showView({ x: x - by.x, z: z - by.z, scale });
  };

  return {
    svg,
    size,
    view: shown,
    isReady: view !== null && size.width > 0,
    isDragging,
    /** Whether one of some places is in view. */
    isSeen: (places: readonly Place[]) =>
      places.some(({ x, y }) => x >= 0 && x <= size.width && y >= 0 && y <= size.height),
    /** Whether there is a view of everything to go back to. */
    isAway: view !== null && !isDragging && isOffFit(view, fitted, size, isByHand),
    at,
    from,
    zoom,
    showAll,
    follow,
    press,
    handlers: {
      onPointerDown: (event: PointerEvent) => press(event, null),
      onPointerMove: move,
      onPointerUp: release,
      onPointerCancel: (event: PointerEvent) => {
        touches.current.delete(event.pointerId);
        cancel();
      },
    },
  };
}

interface GridProps {
  readonly view: View;
  readonly size: Size;
  readonly startsAt: StartsAt;
  /** The line that the object turns around. Seen from above that is a point. */
  readonly hasAxis?: boolean;
}

/** Lines to count sizes on, with every fifth one stronger, and numbers from the start of the work. */
export function Grid({ view, size, startsAt, hasAxis = true }: GridProps) {
  const [{ unit }] = usePreferences();
  const perUnit = view.scale * UNITS[unit].mm;
  const step = gridStep(perUnit, 9);
  const labelled = gridStep(perUnit, 44);
  const corners = [
    fromScreen(view, size, startsAt, 0, 0),
    fromScreen(view, size, startsAt, size.width, size.height),
  ];
  const lines = (a: number, b: number, every: number) => {
    const mm = every * UNITS[unit].mm;
    const first = Math.ceil(Math.min(a, b) / mm);
    const last = Math.floor(Math.max(a, b) / mm);
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => (first + i) * mm);
  };
  const xOf = (mm: number) => toScreen(view, size, startsAt, mm, 0).x;
  const yOf = (mm: number) => toScreen(view, size, startsAt, 0, mm).y;
  const net = (every: number) =>
    [
      ...lines(corners[0].x, corners[1].x, every).map(
        (mm) => `M${xOf(mm).toFixed(1)} 0V${size.height}`,
      ),
      ...lines(corners[0].z, corners[1].z, every).map(
        (mm) => `M0 ${yOf(mm).toFixed(1)}H${size.width}`,
      ),
    ].join('');
  return (
    // biome-ignore lint/a11y/noAriaHiddenOnFocusable: nothing in it takes the focus
    <g className="grid" aria-hidden="true">
      <path d={net(step)} />
      <path className="strong" d={net(labelled)} />
      {lines(corners[0].x, corners[1].x, labelled).map((mm) => (
        <text key={mm} x={xOf(mm) + 4} y={size.height - 6}>
          {formatNumber(Math.abs(mm), unit)}
        </text>
      ))}
      {lines(corners[0].z, corners[1].z, labelled).map((mm) => {
        const y = yOf(mm);
        return y > size.height - 24 || y < 12 ? null : (
          <text key={mm} x="5" y={y - 4}>
            {formatNumber(Math.abs(mm), unit)}
          </text>
        );
      })}
      {hasAxis && <line className="axis" x1={xOf(0)} y1="0" x2={xOf(0)} y2={size.height} />}
    </g>
  );
}

interface ShowAllButtonProps {
  readonly onClick: (event: MouseEvent<HTMLElement>) => void;
}

export const ShowAllButton = ({ onClick }: ShowAllButtonProps) => (
  <button type="button" className="way-back" onClick={onClick}>
    <Maximize aria-hidden="true" />
    Show all
  </button>
);

const isControl = (target: EventTarget | null) =>
  target instanceof HTMLButtonElement || target instanceof HTMLInputElement;

/** Whether a key is meant to remove what is chosen. On a control only one of the two means that. */
export const isRemoving = ({ key, target }: KeyboardEvent): boolean =>
  key === 'Delete' || (key === 'Backspace' && !isControl(target));

/** Whether a key is for a field, or for what is opened over the page. */
export function isForOther(event: KeyboardEvent): boolean {
  const { target } = event;
  // A choice or a slider has a use for other keys.
  if (target instanceof HTMLInputElement) return target.type === 'text' || !isRemoving(event);
  return target instanceof Element && target.closest('[popover]') !== null;
}

/**
 * Answers keys for a drawing from wherever they mean nothing else, and gives the focus to what is
 * chosen on it once it shows another side.
 */
export function useDrawingKeys(
  root: RefObject<HTMLElement | null>,
  press: (event: KeyboardEvent) => void,
  /** From where the object is seen, once there is something to see. */
  plane: string | null,
  isTyping: boolean,
) {
  const latest = useRef(press);
  latest.current = press;
  useEffect(() => {
    const pressKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || isForOther(event)) return;
      latest.current(event);
    };
    window.addEventListener('keydown', pressKey);
    return () => window.removeEventListener('keydown', pressKey);
  }, []);
  const isTypingAtFirst = useRef(isTyping);
  useEffect(() => {
    if (plane === null || isTypingAtFirst.current) return;
    // Whoever goes through the views by keys goes on doing that.
    if (document.activeElement?.matches('input:focus-visible')) return;
    const chosen = root.current?.querySelector<SVGElement>('[aria-pressed="true"]');
    (chosen ?? root.current)?.focus({ preventScroll: true });
  }, [root, plane]);
}

export const linePath = (points: readonly Place[]) =>
  points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
