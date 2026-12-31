import {
  type Generation,
  generate,
  recorded,
  replan,
  restore,
  type Worked,
  workedSoFar,
} from '@spiral-crochet/core';
import { asWorked, placesOf } from '../object/model.ts';
import { stitchesOfParts } from '../object/parts.ts';
import type { ProjectContent } from '../projects/project.ts';
import { isSameObject, movesToStart, operationsIn, type Plan } from '../projects/work.ts';

/** An object to find the pattern of, and what is crocheted of it. */
export interface Asked extends Pick<ProjectContent, 'design' | 'startsAt'> {
  readonly work?: {
    readonly plans: readonly Plan[];
    readonly made: number;
    /** The live stitches as they were counted, if they were. */
    readonly counted: number | null;
  } | null;
}

/** A pattern that can be taken. */
export interface Offer extends Pick<Plan, 'record' | 'kept'> {
  /** Moves that are made once it is taken. */
  readonly made: number;
  /** Whether it is worked in another way than the plan that is followed. */
  readonly isOther: boolean;
}

/** What was worked first, one by one. */
const firstOf = ({ steps }: Worked, count: number): string[] =>
  steps
    .flatMap((step) =>
      'times' in step ? Array<string>(step.times).fill(step.code) : `${step.liveStitches}`,
    )
    .slice(0, count);

const isSameWork = (a: Worked, b: Worked, count = Number.POSITIVE_INFINITY): boolean =>
  a.start === b.start &&
  a.ringStitches === b.ringStitches &&
  firstOf(a, count).join() === firstOf(b, count).join();

const restored = ({ content, record, kept }: Plan): Generation =>
  restore(asWorked(content.design, content.startsAt), record, kept);

/** Operations of a plan that the parts of its object begin with, apart from the first one. */
export function partStartsOf(plan: Plan): readonly number[] {
  const generation = restored(plan);
  if (!generation.ok) return [];
  const { pattern, surface } = generation;
  const { stitches, operations } = pattern;
  const table = {
    count: stitches.length,
    operation: Int32Array.from(stitches, ({ operation }) => operation ?? -1),
    place: placesOf(pattern, surface),
  };
  return stitchesOfParts({ stitches: table }, plan.content.design.shape.segments.length)
    .slice(1)
    .map(({ first }) => stitches[first]?.operation ?? operations.length);
}

/**
 * The pattern of an object. Of one that is crocheted already, what is worked stays, and a plan that
 * was made for the object as it is now holds. Otherwise the rest is planned again.
 */
export function patternOf({ design: drawn, startsAt, work }: Asked): {
  readonly generation: Generation;
  readonly offer: Offer | null;
} {
  const design = asWorked(drawn, startsAt);
  const offered = (generation: Generation, kept: number | null, made: number) => {
    const record = generation.ok ? recorded(generation) : null;
    const before = work?.plans.at(-1)?.record;
    const isOther = record !== null && (!before || !isSameWork(record, before));
    return { generation, offer: record && { record, kept, made, isOther } };
  };
  const current = work?.plans.at(-1);
  if (!work || current === undefined) return offered(generate(design), null, 0);

  const { made, counted } = work;
  const { record } = current;
  const all = operationsIn(record);
  let done = Math.min(all, Math.max(0, made - movesToStart(record)));
  // Counting again corrects the count before.
  const isCountAt = (one: Worked, index: number) =>
    /^\d/.test(firstOf(one, index + 1)[index] ?? '');
  const isRecount = counted !== null && isCountAt(record, done - 1);
  if (isRecount) done--;
  const before = restored(current);
  if (!before.ok) return { generation: before, offer: null };
  const { operations, ringStitches } = before.pattern;
  const live = operations[done - 1]?.live ?? ringStitches;
  const isOff = counted !== null && counted !== live;

  if (!isOff) {
    const fitting = work.plans.findLast(
      (plan) =>
        isSameObject(plan.content, { design: drawn, startsAt }) &&
        isSameWork(plan.record, record, done) &&
        !(isRecount && isCountAt(plan.record, done)),
    );
    const isDone = done === all && !isRecount;
    const kept = fitting ?? (isDone ? current : undefined);
    if (kept !== undefined) {
      const generation = kept === current ? before : restored(kept);
      const isOther = !isSameWork(kept.record, record);
      const offer = { record: kept.record, kept: kept.kept, made: made - +isRecount, isOther };
      return { generation, offer: generation.ok ? offer : null };
    }
  }
  if (made === 0) return offered(generate(design), null, 0);
  const kept = done + +isOff;
  const worked = workedSoFar(before, done, isOff ? counted : null);
  return offered(replan(design, worked), kept, movesToStart(record) + kept);
}
