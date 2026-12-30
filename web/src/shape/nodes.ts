import {
  type Design,
  type DesignNode,
  type MeridianPoint,
  type Segment,
  type SketchedSegment,
  sketchShape,
} from '@spiral-crochet/core';

export type Shape = Design['shape'];
export type Placement = Shape['segments'][number]['placement'];
/** The side of a node that lies before it or after it. */
export type Side = 'in' | 'out';

const sketches = new WeakMap<Shape, readonly SketchedSegment[]>();

/** The sketch of a shape. Shapes are immutable, so each is drawn once. */
export function sketchOf(shape: Shape): readonly SketchedSegment[] {
  let sketch = sketches.get(shape);
  if (sketch === undefined) {
    sketch = sketchShape({ shape });
    sketches.set(shape, sketch);
  }
  return sketch;
}

export const nodesOf = ({ tip, segments }: Shape): readonly DesignNode[] => [
  tip,
  ...segments.map(({ to }) => to),
];

/** Radius and height of every node. */
export function positionsOf(shape: Shape): readonly MeridianPoint[] {
  const sketch = sketchOf(shape);
  return [sketch[0].curve[0], ...sketch.map(({ curve }) => curve[curve.length - 1])];
}

export function withNode(
  shape: Shape,
  index: number,
  change: (node: DesignNode) => DesignNode,
): Shape {
  if (index === 0) return { ...shape, tip: change(shape.tip) };
  return {
    ...shape,
    segments: shape.segments.map((segment, i) =>
      i === index - 1 ? { ...segment, to: change(segment.to) } : segment,
    ),
  };
}

export const withSegment = (shape: Shape, index: number, change: Partial<Segment>): Shape => ({
  ...shape,
  segments: shape.segments.map((segment, i) => (i === index ? { ...segment, ...change } : segment)),
});

export const circumferenceOf = ({ size }: DesignNode): number =>
  size.kind === 'circumference' ? size.mm : size.mm * 2 * Math.PI;

export const withCircumference = (node: DesignNode, mm: number): DesignNode => ({
  ...node,
  size: { kind: 'circumference', mm },
});

/** An angle in degrees, brought into (-180, 180]. */
export function normalAngle(degrees: number): number {
  const turned = ((degrees % 360) + 360) % 360;
  return turned > 180 ? turned - 360 : turned;
}
