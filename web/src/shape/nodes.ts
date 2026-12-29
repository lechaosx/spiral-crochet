import {
  type Design,
  type DesignNode,
  type MeridianPoint,
  type SketchedSegment,
  sketchShape,
} from '@spiral-crochet/core';

export type Shape = Design['shape'];
export type Placement = Shape['segments'][number]['placement'];
/** Direction and length of a curve where it meets a node; null where it runs straight on. */
export type Handle = { readonly angle: number; readonly reach: number };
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
  return [sketch[0].curve[0], ...sketch.map(({ curve }) => curve[3])];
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

export const withPlacement = (shape: Shape, segment: number, placement: Placement): Shape => ({
  ...shape,
  segments: shape.segments.map((s, i) => (i === segment ? { ...s, placement } : s)),
});

export const circumferenceOf = ({ size }: DesignNode): number =>
  size.kind === 'circumference' ? size.mm : size.mm * 2 * Math.PI;

export const withCircumference = (node: DesignNode, mm: number): DesignNode => ({
  ...node,
  size: { kind: 'circumference', mm },
});

export function handleOf({ tangent }: DesignNode, side: Side): Handle | null {
  if (tangent.kind === 'corner') return tangent[side];
  return { angle: tangent.angle, reach: side === 'in' ? tangent.inReach : tangent.outReach };
}

const clampReach = (reach: number) => Math.min(3, Math.max(0.01, reach));

/** An angle in degrees, brought into (-180, 180]. */
export function normalAngle(degrees: number): number {
  const turned = ((degrees % 360) + 360) % 360;
  return turned > 180 ? turned - 360 : turned;
}

/** Sets a handle. In a smooth node the other side keeps its length and turns along. */
export function withHandle(node: DesignNode, side: Side, handle: Handle | null): DesignNode {
  const { tangent } = node;
  const exact = handle && { angle: normalAngle(handle.angle), reach: clampReach(handle.reach) };
  if (tangent.kind === 'corner') return { ...node, tangent: { ...tangent, [side]: exact } };
  if (exact === null) return node;
  const reach = side === 'in' ? { inReach: exact.reach } : { outReach: exact.reach };
  return { ...node, tangent: { ...tangent, angle: exact.angle, ...reach } };
}
