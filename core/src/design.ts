import { z } from 'zod';
import { STITCHES, type StitchId } from './stitches.ts';

/** Far beyond what can be crocheted, and small enough to calculate with. */
const finite = z.number().min(-1e9).max(1e9);
const length = finite.positive();

/** The size of the row through a node: both forms describe its circumference. */
const size = z.strictObject({
  kind: z.enum(['radius', 'circumference']),
  mm: finite.nonnegative(),
});

/**
 * `angle` is the direction of travel from tip to end, in degrees: 0 runs along the axis, 90 straight
 * outward, -90 straight inward. `reach` is the length of the Bezier handle as a fraction of the
 * distance between the two nodes of its segment, so handles follow when nodes move.
 */
const reach = finite.min(0.01).max(3);
const handle = z.strictObject({ angle: finite, reach });

/** In a corner, a null handle points straight at the other node of its segment. */
const tangent = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('corner'), in: handle.nullable(), out: handle.nullable() }),
  z.strictObject({ kind: z.literal('tangent'), angle: finite, inReach: reach, outReach: reach }),
]);

/**
 * Shape of the row through a node, scaled to the node's size. `aspect` is width over depth,
 * `squareness` goes from an ellipse at 0 towards a rectangle at 1, `lobeDepth` is the relative height
 * of the lobes and `twist` a rotation in degrees.
 */
const section = z.strictObject({
  aspect: finite.min(0.1).max(10),
  squareness: finite.min(0).max(0.99),
  lobeDepth: finite.min(0).max(0.9),
  twist: finite,
});

const node = z.strictObject({
  size,
  tangent,
  section,
  /** Sideways position of the row's centre, in mm. */
  offset: z.strictObject({ x: finite, y: finite }),
  /** Extra stitches worked into the row, as a fraction of those that would lie flat on the surface. */
  fullness: finite.min(0).max(3),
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

const designSchema = z.strictObject({
  version: z.literal(1),
  name: z.string(),
  shape: z.strictObject({
    tip: node,
    segments: z.array(z.strictObject({ placement, to: node })).min(1),
    lobes: z.int().min(2).max(24),
    end: z.enum(['open', 'closed']),
  }),
  /** Dimensions of the worked fabric, in mm. */
  gauge: z.strictObject({ stitchWidth: length, rowHeight: length, thickness: length }),
  generation: z.strictObject({
    stitch: z.enum(Object.keys(STITCHES) as [StitchId, ...StitchId[]]),
    /**
     * What it costs to shape right above shaping of the turn before, in squared stitches of misfit.
     * More of it staggers shaping between turns; 0 places all shaping for the best fit.
     */
    ridgeAvoidance: finite.min(0).max(4),
  }),
});

export type Design = Readonly<z.infer<typeof designSchema>>;
export type DesignNode = z.infer<typeof node>;
export type Section = z.infer<typeof section>;
export type Gauge = z.infer<typeof designSchema>['gauge'];

export interface DesignIssue {
  readonly path: readonly PropertyKey[];
  readonly message: string;
}

export type ParsedDesign =
  | { readonly ok: true; readonly design: Design }
  | { readonly ok: false; readonly issues: readonly DesignIssue[] };

export function parseDesign(document: unknown): ParsedDesign {
  const parsed = designSchema.safeParse(document);
  return parsed.success
    ? { ok: true, design: parsed.data }
    : { ok: false, issues: parsed.error.issues.map(({ path, message }) => ({ path, message })) };
}
