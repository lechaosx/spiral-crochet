import { TILES } from '@spiral-crochet/core';
import {
  type KeyboardEvent,
  memo,
  type PointerEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { stitchesOfParts } from '../object/parts.ts';
import type { PatternState, PatternSummary } from '../pattern/summary.ts';
import { gridStep, type StartsAt } from '../shape/view.ts';
import { leaveField } from '../ui/leave-field.ts';
import type { FindingEntry } from './Findings.tsx';
import { WeightIcon } from './WeightIcon.tsx';

interface LineProps {
  readonly pattern: PatternSummary | null;
  readonly state: PatternState;
  readonly startsAt: StartsAt;
  readonly names: readonly string[];
  readonly findings: readonly FindingEntry[];
  /** Index of the part that is chosen, if there is one. */
  readonly part: number | null;
  /** Null where parts are not what is chosen. */
  readonly onPart: ((part: number) => void) | null;
  readonly stitch: number | null;
  /** Stitches that are crocheted, where the line shows how far the piece is; null elsewhere. */
  readonly made?: number | null;
  /** Null where stitches are not what is chosen. */
  readonly slider: Slider | null;
}

export interface Slider {
  readonly onStitch: (stitch: number) => void;
  /** Whether it is held, and more is to come. */
  readonly onHold: (isHeld: boolean) => void;
  /** Goes on from the chosen stitch in the direction of an arrow key. */
  readonly onWalk: (key: string) => void;
  readonly onLetGo: () => void;
}

/** More places than this along the line would be drawn on top of each other. */
const STEPS = 400;

/**
 * The piece from its first stitch to its last. It is as high as there are stitches around, and the
 * triangles below are where that changes.
 */
export const Line = memo(function Line(props: LineProps) {
  const { pattern, state, startsAt, names, findings, part, onPart, stitch, slider } = props;
  const { made = null } = props;
  const [size, setSize] = useState({ width: 0, height: 0 });
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = host.current;
    if (element === null) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const drawn = useMemo(
    () => pattern && size.width > 0 && draw(pattern, startsAt, size),
    [pattern, startsAt, size],
  );
  // A result of a shape with other parts says nothing about these.
  const parts = useMemo(
    () =>
      pattern?.around.length === names.length + 1
        ? stitchesOfParts(pattern.object, names.length)
        : [],
    [pattern, names],
  );
  const count = pattern?.stitches ?? 1;
  const share = (index: number) => `${(100 * index) / count}%`;

  const follow = ({ clientX, currentTarget }: PointerEvent<HTMLElement>) => {
    const { left, width } = currentTarget.getBoundingClientRect();
    const at = Math.floor(((clientX - left) / width) * count);
    slider?.onStitch(Math.min(count - 1, Math.max(0, at)));
  };
  const press = (event: KeyboardEvent) => {
    if (slider === null || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Home') slider.onStitch(0);
    else if (event.key === 'End') slider.onStitch(count - 1);
    else if (event.key === 'Escape') slider.onLetGo();
    else if (!event.key.startsWith('Arrow')) return;
    else if (stitch === null) slider.onStitch(0);
    else if (event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      const next = stitch + (event.key === 'ArrowLeft' ? -10 : 10);
      slider.onStitch(Math.min(count - 1, Math.max(0, next)));
    } else slider.onWalk(event.key);
    event.preventDefault();
  };
  const whole = count.toLocaleString('en');
  const asSlider = slider !== null &&
    pattern !== null &&
    state !== 'old' && {
      role: 'slider',
      tabIndex: 0,
      'aria-label': 'Follow the spiral',
      'aria-valuemin': 1,
      'aria-valuemax': count,
      'aria-valuenow': (stitch ?? 0) + 1,
      'aria-valuetext':
        stitch === null
          ? 'No stitch chosen'
          : `Stitch ${(stitch + 1).toLocaleString('en')} of ${whole}`,
      onKeyDown: press,
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button !== 0) return;
        // What is typed comes first, or else it would take the choice back.
        leaveField();
        event.currentTarget.setPointerCapture(event.pointerId);
        slider.onHold(true);
        follow(event);
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) follow(event);
      },
      onLostPointerCapture: () => slider.onHold(false),
    };

  return (
    <div
      {...asSlider}
      ref={host}
      className={`line ${asSlider ? 'slider' : ''} ${state === 'old' ? 'old' : ''} ${state === 'updating' ? 'busy' : ''}`}
    >
      {parts.map(({ first, count: own }, index) => {
        const about = { left: share(first), width: share(own) };
        const isChosen = part === index;
        const wide = (size.width * own) / count;
        const name = <span className="stretch-name">{wide > 26 ? names[index] : ''}</span>;
        return onPart === null ? (
          <div key={index} className={`stretch-of ${isChosen ? 'chosen' : ''}`} style={about}>
            {name}
          </div>
        ) : (
          <button
            key={index}
            type="button"
            className={`stretch-of ${isChosen ? 'chosen' : ''}`}
            style={about}
            title={names[index]}
            aria-label={`${names[index]}, ${own.toLocaleString('en')} stitches`}
            aria-pressed={isChosen}
            onClick={() => onPart(index)}
          >
            {name}
          </button>
        );
      })}
      {drawn && (
        <svg aria-hidden="true">
          <path className="area" d={drawn.area} />
          {made !== null && (
            <path
              className="to-come"
              d={drawn.area}
              style={{ clipPath: `inset(0 0 0 ${((made / count) * size.width).toFixed(1)}px)` }}
            />
          )}
          <path className="inc" d={drawn.increases} />
          <path className="dec" d={drawn.decreases} />
          {drawn.ticks.map(({ x, text }) => (
            <g key={text}>
              <line x1={x} x2={x} y1={drawn.base} y2={size.height} />
              <text x={x + 4} y={size.height - 4}>
                {text}
              </text>
            </g>
          ))}
          {stitch !== null && state !== 'old' && (
            <g
              className="here"
              transform={`translate(${(((stitch + (made === null ? 0.5 : 0)) / count) * size.width).toFixed(1)})`}
            >
              <line y1="8" y2={size.height} />
              <circle cy="8" r="7" />
            </g>
          )}
        </svg>
      )}
      {pattern !== null &&
        state === 'current' &&
        findings.map(({ finding, weight, title }, i) => {
          const [spot] = finding.spots;
          if (spot === undefined) return null;
          const at = pattern.object.stitches.place.findIndex(
            (place) => place >= spot.segment + spot.at,
          );
          return (
            <span
              key={i}
              className="line-mark"
              title={title}
              style={{ left: share(at < 0 ? count : at) }}
            >
              <WeightIcon weight={weight} />
            </span>
          );
        })}
    </div>
  );
});

function draw(
  pattern: PatternSummary,
  startsAt: StartsAt,
  { width, height }: { width: number; height: number },
) {
  const { stitches: count, object } = pattern;
  const { around, kind, operation } = object.stitches;
  const isLow = height < 90;
  const top = isLow ? 20 : 26;
  const base = height - (isLow ? 12 : 26);
  let most = 1;
  for (let i = 0; i < count; i++) most = Math.max(most, around[i]);
  const xOf = (stitch: number) => (stitch / count) * width;
  const steps = Math.min(STEPS, count);
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const stitch = Math.min(count - 1, Math.round((i / steps) * count));
    const y = base - (around[stitch] / most) * (base - top);
    return `L${((i / steps) * width).toFixed(1)} ${y.toFixed(1)}`;
  });

  const marks = { up: new Set<number>(), down: new Set<number>() };
  for (let i = 0; i < count; i++) {
    if (kind[i] === TILES.plain || operation[i] === operation[i - 1]) continue;
    marks[kind[i] === TILES.increase ? 'up' : 'down'].add(Math.round(xOf(i + 0.5) / 5) * 5);
  }
  const triangles = (places: ReadonlySet<number>, isUp: boolean) =>
    [...places].map((x) => `M${x - 3} ${base + (isUp ? 9 : 4)}h6l-3 ${isUp ? -5 : 5}z`).join('');
  // They point the way they do on the object.
  const isDown = startsAt === 'top';
  const every = Math.max(1, gridStep(width / count, 90));
  const ticks = Array.from({ length: Math.floor(count / every) }, (_, i) => (i + 1) * every);
  return {
    base,
    area: `M0 ${base}${points.join('')}V${base}z`,
    increases: triangles(marks.up, isDown),
    decreases: triangles(marks.down, !isDown),
    ticks: isLow
      ? []
      : ticks
          .filter((stitch) => xOf(stitch) < width - 40)
          .map((stitch) => ({ x: xOf(stitch), text: stitch.toLocaleString('en') })),
  };
}
