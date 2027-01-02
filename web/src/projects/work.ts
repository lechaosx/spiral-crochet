import { OPERATIONS, type Worked } from '@spiral-crochet/core';
import type { Shape } from '../shape/nodes.ts';
import type { ProjectContent } from './project.ts';

/** A pattern that is crocheted, whole: what is worked and what is to come. */
export interface Plan {
  /** The object that it was made for. */
  readonly content: ProjectContent;
  /**
   * Its operations themselves, for the design that `asWorked` makes of the content. No later version
   * of the app may make others of it.
   */
  readonly record: Worked;
  /** Operations that the parts of the object begin with, apart from the first one. */
  readonly starts: readonly number[];
  /** Operations that it took over from the plan before; null for one that was made as a whole. */
  readonly kept: number | null;
}

/** What is crocheted. Moves are counted: the first stitches together are one, and so is every operation. */
export interface Work {
  /**
   * The last one is followed. Each has the operations of the one before, as far as it kept them. An
   * earlier one holds again when its object is asked for and nothing else was worked since.
   */
  readonly plans: readonly Plan[];
  /** Where the work was, one place after another, by the moves that were made. It is at the last one. */
  readonly places: readonly number[];
  /**
   * The moves of the step that was shown when the plan changed here, or none, `from` being `until`.
   * Work that is stored from before steps ended once around has null or the moves of a step at
   * another place: the step that was shown there can be longer, and stays.
   */
  readonly held: { readonly from: number; readonly until: number } | null;
}

export const begin = (plan: Plan): Work => ({ plans: [plan], places: [0], held: null });

export const followed = ({ plans }: Pick<Work, 'plans'>): Plan => plans[plans.length - 1];

export const movesMade = ({ places }: Work): number => places[places.length - 1];

export const operationsIn = ({ steps }: Worked): number =>
  steps.reduce((sum, step) => sum + step.times, 0);

export const movesIn = (record: Worked): number => 1 + operationsIn(record);

/** Stitches that the first moves of a record make. */
export function stitchesAfter({ ringStitches, steps }: Worked, moves: number): number {
  if (moves === 0) return 0;
  let [stitches, left] = [ringStitches, moves - 1];
  for (const { code, times } of steps) {
    const produces = OPERATIONS.find((one) => one.code === code)?.produces ?? 1;
    stitches += produces * Math.min(times, left);
    left = Math.max(0, left - times);
  }
  return stitches;
}

/** The part of the object that a move works in. */
export const partAt = ({ starts }: Pick<Plan, 'starts'>, move: number): number =>
  starts.filter((start) => start < move).length;

/** Parts of the object that the first moves of a plan work in. */
export function partsBegun(plan: Plan, moves: number): number {
  if (moves === movesIn(plan.record)) return plan.content.design.shape.segments.length;
  return moves === 0 ? 0 : 1 + partAt(plan, moves - 1);
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Whether two plain values hold the same. */
export const isAlike = (a: unknown, b: unknown): boolean => {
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
    const { method } = generation;
    return { shape: { ...shape, segments: unnamed(shape) }, gauge, method, startsAt };
  };
  return isAlike(partsOf(a), partsOf(b));
}

/** Takes a plan that keeps the moves up to where the step ends that is shown. */
export function take({ plans, places }: Work, plan: Plan, until: number): Work {
  const made = places[places.length - 1];
  return {
    // Plans that made no stitch which is still there are gone.
    plans: [...plans.filter(({ kept }) => (kept ?? -1) < (plan.kept ?? -1)), plan],
    // Behind what is kept, the moves are others now.
    places: [...places.filter((place) => place < made), made],
    held: { from: made, until },
  };
}

/** Where the work is, and where it was before that on the way there, without what it went back over. */
export function lastPlaces({ places }: Work): readonly number[] {
  const now = places[places.length - 1];
  const before = places.findLast((place) => place < now);
  return before === undefined ? [now] : [before, now];
}

/** Goes on from another place. */
export const goTo = (work: Work, moves: number): Work =>
  moves === movesMade(work) ? work : at(work, [...work.places, moves]);

/** Goes back to the place before, and from the first one to where nothing was begun. */
export const goBack = (work: Work): Work | null =>
  work.places.length === 1 ? null : at(work, work.places.slice(0, -1));

function at({ plans }: Work, places: Work['places']): Work {
  const now = places[places.length - 1];
  return { plans, places, held: { from: now, until: now } };
}
