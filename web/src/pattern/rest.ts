import {
  type Generation,
  generate,
  recorded,
  replan,
  restore,
  type Worked,
  workedSoFar,
} from '@spiral-crochet/core';
import { asWorked } from '../object/model.ts';
import type { ProjectContent } from '../projects/project.ts';
import { followed, isSameObject, type Plan, type Work } from '../projects/work.ts';

/** An object to find the pattern of, and what stays as it is crocheted. */
export interface Asked extends Pick<ProjectContent, 'design' | 'startsAt'> {
  readonly work?: (Pick<Work, 'plans'> & { readonly locked: number }) | null;
}

export interface Held {
  readonly plan: Plan;
  readonly operations: number;
}

/** What was worked first, one by one. */
const firstOf = ({ steps }: Worked, count: number): string[] =>
  steps.flatMap(({ code, times }) => Array<string>(times).fill(code)).slice(0, count);

const isSameWork = (a: Worked, b: Worked, count: number): boolean =>
  a.start === b.start &&
  a.ringStitches === b.ringStitches &&
  firstOf(a, count).join() === firstOf(b, count).join();

export const restored = ({ content, record, kept }: Omit<Plan, 'starts'>): Generation =>
  restore(asWorked(content.design, content.startsAt), record, kept);

/**
 * The pattern of an object. Of one that is begun, the first moves stay. If a plan was made for the
 * object as it is now and has them, that holds, and otherwise the rest is planned again.
 */
export function patternOf({ design: drawn, startsAt, work }: Asked): {
  readonly generation: Generation;
  /** Null if there is none. */
  readonly plan: Pick<Plan, 'record' | 'kept'> | null;
  /** The plan that it holds on to, and how many of the operations. */
  readonly held: Held | null;
} {
  const design = asWorked(drawn, startsAt);
  const planned = (generation: Generation, held: Held | null) => ({
    generation,
    plan: generation.ok ? { record: recorded(generation), kept: held?.operations ?? null } : null,
    held,
  });
  if (!work) return planned(generate(design), null);

  const current = followed(work);
  const done = Math.max(0, work.locked - 1);
  const fitting = work.plans.findLast(
    (plan) =>
      isSameObject(plan.content, { design: drawn, startsAt }) &&
      isSameWork(plan.record, current.record, done),
  );
  const before = restored(fitting ?? current);
  if (!before.ok) return { generation: before, plan: null, held: null };
  if (fitting) {
    const { record, kept } = fitting;
    const held = { plan: fitting, operations: Number.POSITIVE_INFINITY };
    return { generation: before, plan: { record, kept }, held };
  }
  return planned(replan(design, workedSoFar(before, done)), { plan: current, operations: done });
}
