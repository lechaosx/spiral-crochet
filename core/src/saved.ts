import { z } from 'zod';
import {
  type Design,
  type DesignIssue,
  type DesignNode,
  designFields,
  designSchema,
  handleSchema,
  LARGEST_BEND,
  LONGEST_REACH,
  nodeFields,
  placementSchema,
  SHORTEST_REACH,
  type SideCurve,
  shapeFields,
} from './design.ts';
import { MAXIMUM_STITCHES } from './generate.ts';
import type { Worked } from './progress.ts';
import { operationsOf } from './replan.ts';
import { type Curve, directionsOf, drawSide, turn } from './sides.ts';
import { sketchShape } from './surface.ts';

/**
 * Version 1 kept the ends of curves at the nodes and did not say what the curves were meant to be. The
 * app saved sizes and reaches beyond their limits, where a node was added to a curve that crosses the
 * centre line or doubles back. Those are read as the limit.
 */
const { angle } = handleSchema.shape;
const { kind, mm } = nodeFields.size.shape;
const reach = z
  .number()
  .transform((value) => Math.min(LONGEST_REACH, Math.max(SHORTEST_REACH, value)))
  .pipe(handleSchema.shape.reach);
const handleOfVersion1 = z.strictObject({ angle, reach });
const nodeOfVersion1 = z.strictObject({
  ...nodeFields,
  size: z.strictObject({
    kind,
    mm: z
      .number()
      .transform((value) => Math.max(0, value))
      .pipe(mm),
  }),
  tangent: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('corner'),
      in: handleOfVersion1.nullable(),
      out: handleOfVersion1.nullable(),
    }),
    z.strictObject({ kind: z.literal('tangent'), angle, inReach: reach, outReach: reach }),
  ]),
});
const version1 = z.strictObject({
  version: z.literal(1),
  ...designFields,
  shape: z.strictObject({
    tip: nodeOfVersion1,
    segments: z.array(z.strictObject({ placement: placementSchema, to: nodeOfVersion1 })).min(1),
    ...shapeFields,
  }),
});

type NodeOfVersion1 = z.infer<typeof nodeOfVersion1>;

function handleOf({ tangent }: NodeOfVersion1, side: 'in' | 'out') {
  if (tangent.kind === 'corner') return tangent[side];
  return { angle: tangent.angle, reach: side === 'in' ? tangent.inReach : tangent.outReach };
}

const joined = ({ tangent, ...node }: NodeOfVersion1): DesignNode => ({
  ...node,
  join: tangent.kind === 'corner' ? 'corner' : 'smooth',
});

/** The kind of side that a curve is, if one draws the same. */
function recognise(curve: Curve): SideCurve | null {
  const [a, b, c, d] = curve;
  const chord = Math.hypot(d.r - a.r, d.z - a.z);
  const near = 1e-4 * chord;
  const along = (point: typeof a) =>
    ((point.r - a.r) * (d.r - a.r) + (point.z - a.z) * (d.z - a.z)) / chord;
  const aside = (point: typeof a) =>
    ((point.r - a.r) * (d.z - a.z) - (point.z - a.z) * (d.r - a.r)) / chord;
  // Handles of any length within a straight line draw the same line.
  if ([b, c].every((p) => Math.abs(aside(p)) < near && along(p) >= 0 && along(p) <= chord)) {
    return { kind: 'straight' };
  }
  const chordDirection = (Math.atan2(d.r - a.r, d.z - a.z) * 180) / Math.PI;
  const bend = turn(chordDirection, directionsOf(curve).out);
  const candidates: readonly SideCurve[] = [
    { kind: 'oval', bulges: 'outward' },
    { kind: 'oval', bulges: 'inward' },
    ...(Math.abs(bend) <= LARGEST_BEND ? [{ kind: 'round', bend } as const] : []),
  ];
  const isSame = (candidate: SideCurve) =>
    drawSide(candidate, a, d).every(
      (point, i) => Math.hypot(point.r - curve[i].r, point.z - curve[i].z) < near,
    );
  return candidates.find(isSame) ?? null;
}

function fromVersion1({ shape, ...rest }: z.infer<typeof version1>): Design {
  const { tip, segments, ...others } = shape;
  const nodes = [tip, ...segments.map(({ to }) => to)];
  const drawn = {
    ...others,
    tip: joined(tip),
    segments: segments.map(({ placement, to }, i) => ({
      name: null,
      placement,
      curve: { kind: 'free' as const, out: handleOf(nodes[i], 'out'), in: handleOf(to, 'in') },
      to: joined(to),
    })),
  };
  const sketch = sketchShape({ shape: drawn });
  return {
    ...rest,
    version: 2,
    shape: {
      ...drawn,
      segments: drawn.segments.map((segment, i) => ({
        ...segment,
        curve: (sketch[i] && recognise(sketch[i].curve)) ?? segment.curve,
      })),
    },
  };
}

const amount = z.int().min(0).max(MAXIMUM_STITCHES);
const recordSchema = z.strictObject({
  start: z.enum(['magic-ring', 'chain']),
  ringStitches: amount,
  steps: z
    .array(
      z.union([
        z.strictObject({ code: z.string(), times: amount.min(1) }),
        z.strictObject({ liveStitches: amount }),
      ]),
    )
    .refine(
      (steps) =>
        steps.reduce((sum, step) => sum + ('times' in step ? step.times : step.liveStitches), 0) <=
        2 * MAXIMUM_STITCHES,
    ),
  path: z.strictObject({ turns: z.array(z.number()), distances: z.array(z.number()) }),
});

/** Reads a saved record of a pattern, or null if it is damaged or cannot be worked. */
export function parseRecord(document: unknown): Worked | null {
  const parsed = recordSchema.safeParse(document);
  return parsed.success && operationsOf(parsed.data).ok ? parsed.data : null;
}

export type ParsedDesign =
  | { readonly ok: true; readonly design: Design }
  | { readonly ok: false; readonly issues: readonly DesignIssue[] };

/** Reads a design that was saved by this version or an earlier one. */
export function parseDesign(document: unknown): ParsedDesign {
  const parsed = z.discriminatedUnion('version', [designSchema, version1]).safeParse(document);
  if (!parsed.success) {
    const issues = parsed.error.issues.map(({ path, message }) => ({ path, message }));
    return { ok: false, issues };
  }
  const { data } = parsed;
  return { ok: true, design: data.version === 1 ? fromVersion1(data) : data };
}
