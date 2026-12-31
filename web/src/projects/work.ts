import type { Worked } from '@spiral-crochet/core';
import type { Shape } from '../shape/nodes.ts';
import type { ProjectContent } from './project.ts';

/** A pattern that was accepted, whole: what is worked and what is to come. */
export interface Plan {
  /** The object as it was when the plan was taken. */
  readonly content: ProjectContent;
  /**
   * Its operations themselves, for the design that `asWorked` makes of the content. No later version
   * of the app may make others of it.
   */
  readonly record: Worked;
  /** Operations that it took over from the plan before; null for one that was made as a whole. */
  readonly kept: number | null;
}

/**
 * What is crocheted. Moves are counted: the chain, the ring, every operation and what ends the piece
 * are one each.
 */
export interface Work {
  /** The last one is followed. Each has the operations of the one before, as far as it kept them. */
  readonly plans: readonly Plan[];
  readonly made: number;
  /** The last time that the place was set by hand, so that this can be taken back. */
  readonly jump: { readonly from: number; readonly to: number } | null;
}

export const followed = ({ plans }: Work): Plan => plans[plans.length - 1];

/** Moves before the first operation. */
export const movesToStart = ({ start }: Worked): number => (start === 'chain' ? 2 : 1);

export const operationsIn = ({ steps }: Worked): number =>
  steps.reduce((sum, step) => sum + ('times' in step ? step.times : 1), 0);

export const movesIn = (record: Worked): number => movesToStart(record) + operationsIn(record) + 1;

/** Operations that are worked, those that note a count included. */
export const operationsMade = (work: Work): number => {
  const { record } = followed(work);
  return Math.min(operationsIn(record), Math.max(0, work.made - movesToStart(record)));
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isAlike = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => key in b && isAlike(a[key], b[key]))
  );
};

type Drawn = Pick<ProjectContent, 'design' | 'startsAt'>;

const unnamed = ({ segments }: Shape) => segments.map((segment) => ({ ...segment, name: null }));

/** Whether two objects are to be worked alike. What they and what is in them are called does not count. */
export function isSameObject(a: Drawn, b: Drawn): boolean {
  const partsOf = ({ design: { shape, gauge, generation }, startsAt }: Drawn) => {
    const { method, ridgeAvoidance } = generation;
    const segments = unnamed(shape);
    return { shape: { ...shape, segments }, gauge, method, ridgeAvoidance, startsAt };
  };
  return isAlike(partsOf(a), partsOf(b));
}

/**
 * Whether the first parts of two shapes are drawn alike, with both of their ends. A smooth join still
 * lets the last of them bend a little with what follows.
 */
export function hasSameParts(a: Shape, b: Shape, count: number): boolean {
  const partsOf = (shape: Shape) => [shape.tip, shape.lobes, ...unnamed(shape).slice(0, count)];
  return count === 0 || isAlike(partsOf(a), partsOf(b));
}

/** What a plan was made for, by the names that everything has now. */
export function withNamesOf({ content }: Plan, { design }: ProjectContent): ProjectContent {
  const { shape, generation } = content.design;
  const names = design.shape.segments.map(({ name }) => name);
  const segments =
    names.length === shape.segments.length
      ? shape.segments.map((segment, i) => ({ ...segment, name: names[i] }))
      : shape.segments;
  return {
    ...content,
    design: {
      ...content.design,
      name: design.name,
      shape: { ...shape, segments },
      generation: { ...generation, stitch: design.generation.stitch },
    },
  };
}

/** Takes a plan, with the moves that are made once it is taken. Without work it begins one. */
export function take(work: Work | null, plan: Plan, made: number): Work {
  // Plans that made no stitch which is still there are gone.
  const isKept = ({ kept }: Plan) => (kept ?? -1) < (plan.kept ?? -1);
  return { plans: [...(work?.plans.filter(isKept) ?? []), plan], made, jump: null };
}

export const goOn = (work: Work, made: number): Work => ({ ...work, made });

/** Sets the place by hand. */
export const jumpTo = (work: Work, made: number): Work =>
  made === work.made ? work : { ...work, made, jump: { from: work.made, to: made } };

/** Whether the last thing that was done is a count that did not agree with the plan. */
function endsInCount(work: Work): boolean {
  const { kept, record } = followed(work);
  if (work.plans.length < 2 || kept === null || work.made !== movesToStart(record) + kept) {
    return false;
  }
  let at = 0;
  for (const step of record.steps) {
    at += 'times' in step ? step.times : 1;
    if (at >= kept) return at === kept && !('times' in step);
  }
  return false;
}

/** Takes back what was done last: a jump, a count that did not agree, or a step from `stepBefore` on. */
export function takeBack(work: Work, stepBefore: number): Work {
  const { plans, made, jump } = work;
  if (jump?.to === made) return { ...work, made: jump.from, jump: null };
  if (endsInCount(work)) return { ...work, plans: plans.slice(0, -1), made: made - 1 };
  return { ...work, made: stepBefore };
}
