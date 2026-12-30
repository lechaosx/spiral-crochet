import type { Design, Join, Segment } from './design.ts';
import { directionsOf } from './sides.ts';
import { type SketchedSegment, sketchShape } from './surface.ts';

/** Why two sides cannot be joined in a way. */
export type JoinObstacle =
  /** Two straight sides only go on in one direction if they are in line. */
  | { readonly kind: 'not-in-line' }
  /** Neither side is free, and only a free one can take on the curvature of another. */
  | { readonly kind: 'no-free-side' }
  /** An arc has one bend, and that already follows the side at its other end, which is this node. */
  | { readonly kind: 'arc-is-taken'; readonly node: number }
  /** An arc or an oval would have to turn further than it can. */
  | { readonly kind: 'too-far-to-turn' }
  /** A side would take more than its fixed fabric length. */
  | { readonly kind: 'length-is-fixed'; readonly segment: number };

const RANK: Record<Join, number> = { corner: 0, smooth: 1, 'extra-smooth': 2 };

/** What keeps the sides at an inner node from being joined in a way, or null if nothing does. */
export function joinObstacle(
  { shape }: Pick<Design, 'shape'>,
  node: number,
  join: Join,
): JoinObstacle | null {
  const { segments } = shape;
  const wanted = {
    ...shape,
    segments: segments.map((segment, i) =>
      i === node - 1 ? { ...segment, to: { ...segment.to, join } } : segment,
    ),
  };
  const [now, then] = [shape, wanted].map((drawn) => sketchShape({ shape: drawn }));
  const isMet = then[node - 1] !== undefined && RANK[then[node - 1].join] >= RANK[join];
  const lost = then.findIndex(
    (side, i) => i !== node - 1 && RANK[side.join] < RANK[now[i]?.join ?? 'corner'],
  );
  if (isMet && lost < 0) {
    const isTooLong = (side: SketchedSegment | undefined, { placement }: Segment) =>
      placement.kind === 'fabricLength' &&
      side !== undefined &&
      side.fabricMm > 1.0001 * placement.mm;
    const segment = segments.findIndex(
      (one, i) => isTooLong(then[i], one) && !isTooLong(now[i], one),
    );
    return segment < 0 ? null : { kind: 'length-is-fixed', segment };
  }

  const kinds = segments.map(({ curve }) => curve.kind);
  const beside = [kinds[node - 1], kinds[node]];
  if (join === 'extra-smooth' && !beside.includes('free')) return { kind: 'no-free-side' };
  if (beside.every((kind) => kind === 'straight')) return { kind: 'not-in-line' };
  if (lost >= 0) return { kind: 'arc-is-taken', node: lost + 1 };
  // An arc that is joined at its other end, and does not turn when it is to be joined here too.
  const isTaken = (arc: number, end: number, beyond: number) =>
    kinds[arc] === 'round' &&
    kinds[beyond] !== undefined &&
    kinds[beyond] !== 'free' &&
    segments[end - 1].to.join !== 'corner' &&
    Math.abs(directionsOf(then[arc].curve).out - directionsOf(now[arc].curve).out) < 1e-6;
  if (isTaken(node - 1, node - 1, node - 2)) return { kind: 'arc-is-taken', node: node - 1 };
  if (isTaken(node, node + 1, node + 1)) return { kind: 'arc-is-taken', node: node + 1 };
  return { kind: 'too-far-to-turn' };
}
