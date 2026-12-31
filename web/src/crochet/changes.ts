import { partNames } from '@spiral-crochet/core';
import { stitchesOfParts } from '../object/parts.ts';
import type { PatternSummary } from '../pattern/summary.ts';
import type { Shape } from '../shape/nodes.ts';
import { partnersOf } from '../shape/partners.ts';

/** A pattern, and the shape that it was made for. */
export interface Planned {
  readonly shape: Shape;
  readonly pattern: PatternSummary;
}

export interface Change {
  readonly part: string;
  /** What the numbers are: stitches around the end of the part, or all that it is made of. */
  readonly counts: 'around' | 'stitches';
  /** Null for a part that is new. */
  readonly before: number | null;
  /** Null for a part that is gone. */
  readonly after: number | null;
}

/**
 * The parts that come out in other counts by one plan than by another, in the order of the work. Null
 * if it is not certain which part is which.
 */
export function changesByPart(before: Planned, after: Planned): readonly Change[] | null {
  const partners = partnersOf(before.shape, after.shape);
  if (partners === null) return null;
  const [old, next] = [countsOf(before), countsOf(after)];
  const changed = next.flatMap((now, i): Change[] => {
    const { part, stitches } = now;
    const partner = partners[i];
    if (partner === null) return [{ part, ...sizeOf(now, 'before') }];
    const then = old[partner];
    // Where the next part begins can shift by a time around, although this one stays as it is.
    const isLonger = Math.abs(stitches - then.stitches) > Math.max(now.widest, then.widest);
    const byStitches: Change = { part, counts: 'stitches', before: then.stitches, after: stitches };
    if (now.around === null || then.around === null) {
      return isLonger || now.around !== then.around ? [byStitches] : [];
    }
    // One stitch around comes and goes with what follows, also where nobody changed the part.
    if (Math.abs(now.around - then.around) <= 1) return isLonger ? [byStitches] : [];
    return [{ part, counts: 'around', before: then.around, after: now.around }];
  });
  const gone = old.filter((_, i) => !partners.includes(i));
  return [...changed, ...gone.map((then) => ({ part: then.part, ...sizeOf(then, 'after') }))];
}

type Counts = ReturnType<typeof countsOf>[number];

/** All of a part that the other plan does not have. A closed end has no stitches around it. */
const sizeOf = ({ around, stitches }: Counts, missing: 'before' | 'after') => ({
  counts: around === null ? ('stitches' as const) : ('around' as const),
  before: around ?? stitches,
  after: around ?? stitches,
  [missing]: null,
});

function countsOf({ shape, pattern }: Planned) {
  const names = partNames(shape);
  const parts = stitchesOfParts(pattern.object, names.length);
  return names.map((part, i) => ({
    part,
    around: pattern.around[i + 1],
    /** Stitches around it where it begins or ends, whichever are more. */
    widest: Math.max(pattern.around[i] ?? 0, pattern.around[i + 1] ?? 0),
    stitches: parts[i].count,
  }));
}
