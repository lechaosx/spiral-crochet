import { type Shape, sketchOf } from '../shape/nodes.ts';
import { extentOf, type StartsAt } from '../shape/view.ts';

/** The direction to whoever sees an object from the front and slightly from above. */
export const POLAR = (74 * Math.PI) / 180;
const LEVEL = Math.PI / 2;

/** What is seen of an object, in mm from its centre line and from the start of the work. */
export interface Box {
  readonly left: number;
  readonly right: number;
  /** Further down is more. */
  readonly top: number;
  readonly bottom: number;
}

/** The rows of a shape as they are seen from there, which is as ellipses. */
function ringsOf(shape: Shape, startsAt: StartsAt, polar: number) {
  const [sin, cos] = [Math.sin(polar), Math.cos(polar)];
  return sketchOf(shape)
    .flatMap(({ rows }) => rows)
    .map((row) => {
      const [front, side] = [extentOf(row, shape, 'front'), extentOf(row, shape, 'side')];
      const down = startsAt === 'top' ? row.z : -row.z;
      return {
        ...front,
        // What is nearer is seen further down.
        top: down * sin - side.right * cos,
        bottom: down * sin - side.left * cos,
      };
    });
}

export function boxFromFront(shape: Shape, startsAt: StartsAt, polar: number): Box {
  const rings = ringsOf(shape, startsAt, polar);
  return {
    left: Math.min(...rings.map(({ left }) => left)),
    right: Math.max(...rings.map(({ right }) => right)),
    top: Math.min(...rings.map(({ top }) => top)),
    bottom: Math.max(...rings.map(({ bottom }) => bottom)),
  };
}

/**
 * From where the height of a shape can be measured, which is level with it. Only what is as good as
 * flat is seen from above, as nothing but a line would be left of it.
 */
export function polarToMeasure(shape: Shape, startsAt: StartsAt): number {
  const { left, right, top, bottom } = boxFromFront(shape, startsAt, LEVEL);
  return bottom - top > (right - left) / 20 ? LEVEL : POLAR;
}

/** The outline of a shape as the path of an SVG: both sides, and the rows at the two ends. */
export function outlineFromFront(shape: Shape, startsAt: StartsAt, polar: number): string {
  const rings = ringsOf(shape, startsAt, polar);
  const middle = ({ top, bottom }: Box) => (top + bottom) / 2;
  const sides = [
    ...rings.map((ring) => [ring.right, middle(ring)]),
    ...rings.toReversed().map((ring) => [ring.left, middle(ring)]),
  ];
  const ends = [rings[0], rings[rings.length - 1]].map((ring) => {
    const [across, deep] = [ring.right - ring.left, ring.bottom - ring.top];
    const half = (way: 1 | -1) => `a${across / 2} ${deep / 2} 0 0 1 ${way * across} 0`;
    return `M${ring.left} ${middle(ring)}${half(1)}${half(-1)}`;
  });
  return `M${sides.map((place) => place.join(' ')).join('L')}Z${ends.join('')}`;
}
