import { z } from 'zod';
import type { DesignIssue } from './design.ts';
import { STITCHES, type StitchId } from './stitches.ts';

const length = z.number().positive();

/**
 * What can be measured on a piece.
 * - `outer-circumference`, `inner-circumference`: a tape around the working edge, the piece standing.
 * - `flattened-width`: straight across the working edge, the piece lying flat.
 * - `flattened-half-edge`: the same, along the edge where it is curved.
 * - `flattened-length`: from the tip along the fabric to the working edge, the piece lying flat.
 * - `standing-height`: from the tip straight down to the working edge, the piece standing.
 * - `thickness`: of a single layer of fabric.
 */
export const QUANTITIES = [
  'outer-circumference',
  'inner-circumference',
  'flattened-width',
  'flattened-half-edge',
  'flattened-length',
  'standing-height',
  'thickness',
] as const;

export type Quantity = (typeof QUANTITIES)[number];

/**
 * What was read. `plusMinusMm` and ranges are meant to hold the true size 19 times out of 20. Null
 * stands for the usual accuracy of the kind of measurement. What is approximate is taken to be half
 * as accurate.
 */
const reading = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('value'), mm: length, plusMinusMm: length.nullable() }),
  z.strictObject({ kind: z.literal('approximate'), mm: length }),
  z
    .strictObject({
      kind: z.literal('range'),
      fromMm: length,
      toMm: length,
      isApproximate: z.boolean(),
    })
    .refine(({ fromMm, toMm }) => fromMm < toMm, 'a range has to go up'),
  z.strictObject({ kind: z.literal('slightly-above'), mm: length }),
  z.strictObject({ kind: z.literal('not-taken') }),
]);

const round = z.number().positive();

const measurement = z.strictObject({
  quantity: z.enum(QUANTITIES),
  reading,
  /** Rounds completed when it was taken; null if that was not noted. */
  round: round.nullable(),
  /** Why it is not to be relied on. It is kept, but nothing is learned from it. */
  doubt: z.string().nullable(),
  note: z.string(),
});

/**
 * A stretch of work. A piece that is partly unravelled and worked again continues in a new stretch,
 * from a round of an earlier one, so that what was unravelled stays on record.
 */
const working = z.strictObject({
  id: z.string().min(1),
  continues: z.strictObject({ working: z.string(), round }).nullable(),
  unravelled: z.boolean(),
  counts: z.array(z.strictObject({ round, stitches: length })),
  measurements: z.array(measurement),
});

const piece = z.strictObject({
  id: z.string().min(1),
  workings: z.array(working).min(1),
  /** Judgements of the piece, such as how it fits. They are not measurements, and not learned from. */
  remarks: z.array(z.string()),
});

const profileSchema = z
  .strictObject({
    version: z.literal(1),
    name: z.string(),
    /** Labels. Nothing is calculated from them. */
    yarn: z.string(),
    hookMm: length,
    stitch: z.enum(Object.keys(STITCHES) as [StitchId, ...StitchId[]]),
    tension: z.string(),
    /**
     * The gauge assumed before anything is measured, and its standard deviation as a fraction of it.
     * What the pieces teach is worked out from them whenever it is needed.
     */
    start: z.strictObject({
      stitchWidth: length,
      rowHeight: length,
      thickness: length,
      uncertainty: z.number().min(0.01).max(1),
    }),
    pieces: z.array(piece),
  })
  .superRefine(({ pieces }, context) => {
    const report = (path: PropertyKey[], message: string) =>
      context.addIssue({ code: 'custom', path, message });
    pieces.forEach(({ id, workings }, i) => {
      if (pieces.findIndex((other) => other.id === id) < i) {
        report(['pieces', i, 'id'], 'another piece has this id');
      }
      workings.forEach(({ id: workingId, continues, counts }, j) => {
        const at = ['pieces', i, 'workings', j];
        const earlier = workings.slice(0, j);
        if (earlier.some((other) => other.id === workingId)) {
          report([...at, 'id'], 'another working of the piece has this id');
        }
        if (continues !== null && !earlier.some((other) => other.id === continues.working)) {
          report([...at, 'continues'], 'has to continue an earlier working');
        }
        const rounds = [continues?.round ?? 0, ...counts.map((count) => count.round)];
        if (rounds.some((value, k) => k > 0 && value <= rounds[k - 1])) {
          report([...at, 'counts'], 'rounds have to go up, from the one that is continued');
        }
      });
    });
  });

export type MaterialProfile = Readonly<z.infer<typeof profileSchema>>;
export type Piece = z.infer<typeof piece>;
export type Working = z.infer<typeof working>;
export type Measurement = z.infer<typeof measurement>;
export type Reading = z.infer<typeof reading>;

export type ParsedProfile =
  | { readonly ok: true; readonly profile: MaterialProfile }
  | { readonly ok: false; readonly issues: readonly DesignIssue[] };

export function parseProfile(document: unknown): ParsedProfile {
  const parsed = profileSchema.safeParse(document);
  return parsed.success
    ? { ok: true, profile: parsed.data }
    : { ok: false, issues: parsed.error.issues.map(({ path, message }) => ({ path, message })) };
}

/**
 * A profile for a material that nothing is known about. The proportions to the hook are those of one
 * hat worked in half double crochet with a 4 mm hook.
 */
export function startingProfile(
  labels: Pick<MaterialProfile, 'name' | 'yarn' | 'hookMm' | 'tension'>,
): MaterialProfile {
  const { hookMm } = labels;
  return {
    version: 1,
    ...labels,
    stitch: 'hdc',
    start: {
      stitchWidth: 1.3 * hookMm,
      rowHeight: 1.5 * hookMm,
      thickness: hookMm,
      uncertainty: 0.2,
    },
    pieces: [],
  };
}
