import { z } from 'zod';
import { stitchSchema } from './stitches.ts';

/** Far beyond what can be crocheted, and small enough to calculate with. */
const finite = z.number().min(-1e9).max(1e9);
const length = finite.positive();

const [SHORTEST_REACH, LONGEST_REACH] = [0.01, 3];

/**
 * `angle` is the direction of travel from tip to end, in degrees: 0 runs along the axis, 90 straight
 * outward, -90 straight inward. `reach` is the length of the Bezier handle as a fraction of the
 * distance between the two nodes of its segment, so handles follow when nodes move.
 */
const handleSchema = z.strictObject({
  angle: finite,
  reach: finite.min(SHORTEST_REACH).max(LONGEST_REACH),
});

/** The largest bend at which one cubic still looks like a circle: its radius is off by 0.3 %. */
export const LARGEST_BEND = 60;

/**
 * What the side between two nodes is. It says what the user chose, and smooth joins decide the rest:
 * see `layOutMeridian`.
 */
const curve = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('straight') }),
  /**
   * An arc of a circle. `bend` is the angle in degrees from the straight line between the nodes to
   * the direction in which the arc starts.
   */
  z.strictObject({ kind: z.literal('round'), bend: finite.min(-LARGEST_BEND).max(LARGEST_BEND) }),
  /** A quarter of an ellipse, whose ends run along the axis and at right angles to it. */
  z.strictObject({ kind: z.literal('oval'), bulges: z.enum(['outward', 'inward']) }),
  /** Leaves and arrives as its handles say. A null handle points straight at the other node. */
  z.strictObject({
    kind: z.literal('free'),
    out: handleSchema.nullable(),
    in: handleSchema.nullable(),
  }),
]);

/**
 * Shape of the row through a node, scaled to the node's size. `aspect` is width over depth, and
 * `squareness` goes from an ellipse at 0 towards a rectangle at 1.
 */
const section = z.strictObject({
  aspect: finite.min(0.1).max(10),
  squareness: finite.min(0).max(0.99),
});

const node = z.strictObject({
  /** The size of the row through it. Only the first and the last one can be 0. */
  circumferenceMm: finite.nonnegative(),
  section,
  /** Sideways position of the row's centre, in mm. */
  offset: z.strictObject({ x: finite, y: finite }),
  /** Extra stitches worked into the row, as a fraction of those that would lie flat on the surface. */
  fullness: finite.min(0).max(3),
  /**
   * How the sides before and after the node meet: at an angle, in one direction, or also with one
   * curvature. The first and the last node have only one side, so there it means nothing.
   */
  join: z.enum(['corner', 'smooth', 'extra-smooth']),
});

/** Where a node sits relative to the previous one: along the axis, or at a fixed fabric length. */
const placement = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('rise'), mm: finite }),
  z.strictObject({
    kind: z.literal('fabricLength'),
    mm: length,
    direction: z.enum(['forward', 'backward']),
  }),
]);

const segment = z.strictObject({
  /** What the part of the object is called, null for its place in working order. */
  name: z.string().nullable(),
  placement,
  curve,
  to: node,
});

export const designSchema = z.strictObject({
  name: z.string(),
  shape: z.strictObject({ tip: node, segments: z.array(segment).min(1) }),
  /** Dimensions of the worked fabric, in mm. */
  gauge: z.strictObject({ stitchWidth: length, rowHeight: length, thickness: length }),
  generation: z.strictObject({
    /**
     * How increases and decreases are placed along the one spiral that every pattern is: each where
     * the shape needs it, or evenly over rounds that have a whole number of stitches each.
     */
    method: z.enum(['spiral', 'even-rounds']),
    stitch: stitchSchema,
  }),
});

export type Design = Readonly<z.infer<typeof designSchema>>;
export type DesignNode = z.infer<typeof node>;
export type Segment = z.infer<typeof segment>;
export type SideCurve = z.infer<typeof curve>;
export type Join = DesignNode['join'];
export type Section = z.infer<typeof section>;
export type Method = Design['generation']['method'];
export type Gauge = z.infer<typeof designSchema>['gauge'];

export interface DesignIssue {
  readonly path: readonly PropertyKey[];
  readonly message: string;
}

/** Whether the shape narrows to a point at its end. */
export const isClosed = ({ segments }: Design['shape']): boolean =>
  segments[segments.length - 1].to.circumferenceMm === 0;

/** What the sides are called, in working order. */
export const partNames = ({ segments }: Design['shape']): readonly string[] =>
  segments.map(({ name }, i) => name ?? `Part ${i + 1}`);
