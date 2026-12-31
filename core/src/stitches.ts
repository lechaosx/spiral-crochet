import { z } from 'zod';

/** One instruction of a pattern: it works into `consumes` stitches of the live edge and adds `produces`. */
export interface Operation {
  readonly code: string;
  readonly consumes: number;
  readonly produces: number;
}

/** One stitch into the next, in whichever stitch the piece is worked. */
export const PLAIN: Operation = { code: 'PLAIN', consumes: 1, produces: 1 };

export const INC: Operation = { code: 'INC', consumes: 1, produces: 2 };
export const DEC: Operation = { code: 'DEC', consumes: 2, produces: 1 };

export const OPERATIONS: readonly Operation[] = [PLAIN, INC, DEC];

/** Whether an abbreviation would read as one of the other instructions of a pattern. */
export const isTakenAbbreviation = (abbreviation: string): boolean =>
  OPERATIONS.some((one) => one !== PLAIN && one.code === abbreviation.trim().toUpperCase());

const labelSchema = z.strictObject({
  name: z.string(),
  abbreviation: z
    .string()
    .regex(/^\S(.*\S)?$/, 'has to be a word')
    .refine((text) => !isTakenAbbreviation(text), 'is that of another instruction'),
});

/** What the stitch of a piece is called. Nothing is calculated from it. */
export type StitchLabel = Readonly<z.infer<typeof labelSchema>>;

/** The stitch of documents that were written when there was only one. */
const ONLY_STITCH: StitchLabel = { name: 'half double crochet (US)', abbreviation: 'HDC' };

/** Brings the stitch of a saved document up to date. */
export const readStitch = (saved: StitchLabel | 'hdc'): StitchLabel =>
  saved === 'hdc' ? ONLY_STITCH : saved;

export const stitchSchema = z.preprocess(
  (saved) => readStitch(saved as StitchLabel | 'hdc'),
  labelSchema,
);
