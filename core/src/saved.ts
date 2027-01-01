import { z } from 'zod';
import { type Design, type DesignIssue, designSchema } from './design.ts';
import { MAXIMUM_STITCHES } from './generate.ts';
import type { Worked } from './progress.ts';
import { operationsOf } from './replan.ts';

const amount = z.int().min(0).max(MAXIMUM_STITCHES);
const recordSchema = z.strictObject({
  start: z.enum(['tip', 'opening']),
  ringStitches: amount,
  steps: z
    .array(z.strictObject({ code: z.string(), times: amount.min(1) }))
    .refine((steps) => steps.reduce((sum, { times }) => sum + times, 0) <= 2 * MAXIMUM_STITCHES),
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

/** Reads a saved design. */
export function parseDesign(document: unknown): ParsedDesign {
  const parsed = designSchema.safeParse(document);
  if (parsed.success) return { ok: true, design: parsed.data };
  const issues = parsed.error.issues.map(({ path, message }) => ({ path, message }));
  return { ok: false, issues };
}
