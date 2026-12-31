import type { SideCurve } from '@spiral-crochet/core';
import { nodeOfSize, positionsOf, type Shape, sketchOf } from './nodes.ts';
import type { StartsAt } from './view.ts';

/** A place on the sheet while an object is drawn: from the centre line, and down the sheet, in mm. */
export interface Spot {
  readonly r: number;
  readonly down: number;
}

/** A point set with the pen, and how the side that leads to it runs. */
export interface PenPoint extends Spot {
  readonly curve: SideCurve['kind'];
  /** Length of that side along the fabric, if it was typed. */
  readonly fabricMm: number | null;
}

/** Closer to the one before, a point is not a new one. */
export const LEAST_STEP = 1;

const distance = (a: Spot, b: Spot) => Math.hypot(a.r - b.r, a.down - b.down);

/** The object that has been drawn, from the second point on. Its work goes the way it was drawn. */
export function drawnObject(
  points: readonly PenPoint[],
  end: Shape['end'] = 'open',
): { readonly shape: Shape; readonly startsAt: StartsAt } {
  const [first, ...rest] = points;
  const isDownward = points[points.length - 1].down >= first.down;
  const curveOf = (kind: SideCurve['kind'], rise: number): SideCurve => {
    if (kind === 'round') return { kind, bend: rise < 0 ? -30 : 30 };
    if (kind === 'oval') return { kind, bulges: 'outward' };
    return kind === 'free' ? { kind, out: null, in: null } : { kind };
  };
  return {
    startsAt: isDownward ? 'top' : 'bottom',
    shape: {
      tip: nodeOfSize(first.r),
      segments: rest.map(({ r, down, curve, fabricMm }, i) => {
        const rise = (down - points[i].down) * (isDownward ? 1 : -1);
        const isFree = curve === 'free' || rest[i + 1]?.curve === 'free';
        return {
          name: null,
          placement:
            fabricMm === null
              ? { kind: 'rise', mm: rise }
              : {
                  kind: 'fabricLength',
                  mm: fabricMm,
                  direction: rise < 0 ? 'backward' : 'forward',
                },
          curve: curveOf(curve, rise),
          // Free sides are what they are for the sake of running on.
          to: nodeOfSize(r, isFree && i < rest.length - 1 ? 'smooth' : 'corner'),
        };
      }),
      lobes: 6,
      end,
    },
  };
}

/** Length along the fabric of the side that would lead to a point. */
export function lengthTo(points: readonly PenPoint[], next: PenPoint): number {
  const sketch = sketchOf(drawnObject([...points, next]).shape);
  return sketch[sketch.length - 1].fabricMm;
}

export interface Typed {
  readonly fabricMm: number | null;
  readonly aroundMm: number | null;
}

/**
 * The next point with the sizes that were typed. What was not typed follows from where the pointer is.
 * Null if the length does not reach the size.
 */
export function nextPoint(
  points: readonly PenPoint[],
  curve: SideCurve['kind'],
  pointer: Spot,
  { fabricMm, aroundMm }: Typed,
): PenPoint | null {
  const last = points[points.length - 1];
  const r = aroundMm === null ? pointer.r : aroundMm / (2 * Math.PI);
  const at = (spot: Spot): PenPoint => ({ ...spot, curve, fabricMm: null });
  if (last === undefined || fabricMm === null) return at({ r, down: pointer.down });

  if (aroundMm !== null) {
    const isUp = pointer.down < last.down;
    const towards = { r, down: last.down + (isUp ? -1 : 1) * fabricMm };
    const placed = placedBy(points, { ...at(towards), fabricMm });
    return lengthTo(points, { ...placed, fabricMm: null }) > 1.001 * fabricMm ? null : placed;
  }
  // The length alone keeps the direction in which the pointer is.
  const reach = distance(last, pointer);
  const towards = reach < LEAST_STEP ? { r: last.r, down: last.down + 1 } : pointer;
  let next = at(towards);
  for (let pass = 0; pass < 6; pass++) {
    const factor = fabricMm / lengthTo(points, next);
    next = at({
      r: Math.max(0, last.r + (next.r - last.r) * factor),
      down: last.down + (next.down - last.down) * factor,
    });
  }
  return { ...next, fabricMm };
}

/** Moves a point along the axis to where the length that was typed takes it. */
function placedBy(points: readonly PenPoint[], next: PenPoint): PenPoint {
  const { shape, startsAt } = drawnObject([...points, next]);
  const positions = positionsOf(shape);
  const { z } = positions[positions.length - 1];
  return { ...next, down: points[0].down + (startsAt === 'top' ? z : -z) };
}
