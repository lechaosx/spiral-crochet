import { partNames, rowPoint } from '@spiral-crochet/core';
import { type KeyboardEvent, useMemo, useRef } from 'react';
import { setOffset } from '../shape/edits.ts';
import { nodesOf, type Shape } from '../shape/nodes.ts';
import { axisEnd, type OutlineAxis, rowAt, stretchOutline } from '../shape/outline.ts';
import type { Bounds } from '../shape/view.ts';
import { usePreferences } from '../ui/preferences.ts';
import { type DrawingProps, isPointLocked } from './Drawing.tsx';
import { partIn } from './selection.ts';
import { Grid, linePath, useSheet, ViewButtons } from './sheet.tsx';

type Grip =
  | { readonly kind: 'outline'; readonly index: number }
  | { readonly kind: 'axis'; readonly axis: OutlineAxis; readonly index: number };

const MARGINS = { top: 40, bottom: 58, sides: 48 };
const CORNERS = 96;

/** The outlines of the ends of all parts, with the front at the bottom. */
export function FromAbove(props: Omit<DrawingProps, 'startsAt'>) {
  const { shape, selection, onSelect, onPreview, onCommit, begun } = props;
  const [{ unit }] = usePreferences();
  const names = partNames(shape);
  const outlines = useMemo(
    () =>
      nodesOf(shape).map((_, index) => {
        const row = rowAt(shape, index);
        return Array.from({ length: CORNERS }, (_, i) =>
          rowPoint(row, shape.lobes, (2 * Math.PI * i) / CORNERS),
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
  const chosen = selection === null ? null : (partIn(selection) ?? -1) + 1;

  const sheet = useSheet<Grip>(bounds, 'bottom', MARGINS, {
    placeOf: (grip) => {
      if (isPointLocked(grip.index, begun)) return null;
      if (grip.kind === 'axis') {
        const { x, y } = axisEnd(shape, grip.index, grip.axis);
        return { x, z: y };
      }
      const { offset } = nodesOf(shape)[grip.index];
      return grip.index === chosen ? { x: offset.x, z: offset.y } : null;
    },
    onTap: (grip) => {
      if (grip === null) onSelect(null);
      else if (grip.kind === 'outline') onSelect({ kind: 'point', index: grip.index });
    },
    onDrag: (grip, to) => {
      dragged.current ??= shape;
      const before = dragged.current;
      const half = (mm: number) => Math.round(mm * 2) / 2;
      if (grip.kind === 'outline') {
        return preview(setOffset(before, grip.index, { x: half(to.x), y: half(to.z) }));
      }
      const { offset } = nodesOf(before)[grip.index];
      const reach = Math.hypot(to.x - offset.x, to.z - offset.y);
      preview(stretchOutline(before, grip.index, grip.axis, reach));
    },
    onDrop: () => {
      dragged.current = null;
      onCommit(latestShape.current);
    },
    onCancel: () => {
      dragged.current = null;
      onPreview(null);
    },
  });
  const { svg, size, view, at, press } = sheet;
  const nameOf = (index: number) => (index === 0 ? 'Start' : `End of ${names[index - 1]}`);

  const pressKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') return onSelect(null);
    if (event.key === '+' || event.key === '=') return sheet.zoom(1.25);
    if (event.key === '-') return sheet.zoom(0.8);
    if (event.key === '0') return sheet.showAll();
    const steps: Record<string, readonly [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    };
    const step = steps[event.key];
    if (step === undefined || chosen === null || isPointLocked(chosen, begun)) return;
    if (!svg.current?.contains(event.target as Node)) return;
    event.preventDefault();
    const by = (event.shiftKey ? 10 : 1) * (unit === 'in' ? 25.4 / 16 : 1);
    const { offset } = nodesOf(shape)[chosen];
    onCommit(
      setOffset(shape, chosen, { x: offset.x + step[0] * by, y: offset.y + step[1] * by }),
      `shift ${chosen} by keys`,
    );
  };

  if (!sheet.isReady) {
    return (
      <div className="drawing">
        <svg ref={svg} aria-hidden="true" />
      </div>
    );
  }
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: keys reach it from the outlines inside
    <div className="drawing" tabIndex={-1} onKeyDown={pressKey}>
      <svg ref={svg} {...sheet.handlers}>
        <title>Outlines from above</title>
        <Grid hasAxis={false} view={view} size={size} startsAt="bottom" />
        {outlines.map((outline, index) => {
          const path = `${linePath(outline.map(({ x, y }) => at(x, y)))}Z`;
          return (
            // biome-ignore lint/a11y/useSemanticElements: buttons cannot be drawn in an SVG
            <g
              key={index}
              className={`side ${index === chosen ? 'chosen' : ''}`}
              role="button"
              tabIndex={0}
              aria-label={`Outline: ${nameOf(index)}`}
              aria-pressed={index === chosen}
              data-testid={`outline-${index + 1}`}
              onPointerDown={(event) => press(event, { kind: 'outline', index })}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onSelect({ kind: 'point', index });
              }}
            >
              <path className="hit" d={path} />
              <path className="line" d={path} />
            </g>
          );
        })}
        {chosen !== null &&
          !isPointLocked(chosen, begun) &&
          (['width', 'depth'] as const).map((axis) => {
            const end = axisEnd(shape, chosen, axis);
            const { offset } = nodesOf(shape)[chosen];
            const [from, to] = [at(offset.x, offset.y), at(end.x, end.y)];
            return (
              <g
                key={axis}
                className="handle"
                data-testid={`handle-${axis}`}
                onPointerDown={(event) => press(event, { kind: 'axis', axis, index: chosen })}
              >
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} />
                <circle className="hit" cx={to.x} cy={to.y} r="16" />
                <rect x={to.x - 5} y={to.y - 5} width="10" height="10" />
              </g>
            );
          })}
      </svg>
      <p className="mat-note">
        {chosen === null
          ? 'Choose an outline to stretch or shift it.'
          : isPointLocked(chosen, begun)
            ? `${nameOf(chosen)} is crocheted already, and stays as it is.`
            : `${nameOf(chosen)}: pull a square to stretch it, drag the line to shift it. The size around stays.`}
      </p>
      <ViewButtons onZoom={(factor) => sheet.zoom(factor)} onShowAll={sheet.showAll} />
    </div>
  );
}
