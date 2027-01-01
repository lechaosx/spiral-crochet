import { useMemo } from 'react';
import type { PatternState } from '../pattern/summary.ts';
import { useResult } from '../pattern/use-result.ts';
import type { ProjectContent } from '../projects/project.ts';
import {
  followed,
  isAlike,
  movesIn,
  movesMade,
  partsBegun,
  stitchesAfter,
  take,
  type Work,
} from '../projects/work.ts';
import { usePreferences } from '../ui/preferences.ts';
import { stepsIn, stepsOf } from './steps.ts';

/**
 * The pattern of an object, and how far it is crocheted. Of one that is begun, what is made and the
 * step that is shown stay as they are, and whatever changes is planned at once from there on.
 */
export function useCrochet(
  content: ProjectContent,
  /** An edit is under way, which nothing is planned by yet. */
  isHeld: boolean,
  work: Work | null,
  onPlan: (work: Work) => void,
) {
  const [{ step: size }] = usePreferences();
  const { design, startsAt } = content;
  const plan = work && followed(work);
  const own = useMemo(() => work && stepsIn(work, size), [work, size]);
  const made = work === null ? 0 : movesMade(work);
  const index = own?.findIndex(({ first }) => first === made) ?? -1;
  const step = own?.[index];
  /** Moves that stay whatever is changed. */
  const locked = step ? step.first + step.moves : made;

  const isApart = useMemo(() => plan !== null && !isAlike(content, plan.content), [content, plan]);
  const plans = work?.plans ?? null;
  // Without a change, how far the piece is makes no difference to its pattern.
  const from = isApart ? locked : 0;
  const asked = useMemo(
    () => ({ design, startsAt, work: plans && { plans, locked: from } }),
    [design, startsAt, plans, from],
  );
  const latest = useResult(asked);
  const { result, of } = latest;
  const offer = latest.isCurrent ? (result?.plan ?? null) : null;
  if (work && isApart && !isHeld && offer) onPlan(take(work, { content, ...offer }, locked));

  const isRefused = of?.design === design && of.startsAt === startsAt && !result?.plan;
  // The pattern that was just taken is at hand before it is worked out again as the one to follow.
  const isAtHand = plan !== null && !isApart && result?.plan?.record === plan.record;
  const state: PatternState = isRefused
    ? 'old'
    : latest.isCurrent || isAtHand
      ? 'current'
      : 'updating';

  const free = useMemo(
    () => (plan === null && result?.plan ? stepsOf(result.plan, { size, ends: [] }) : null),
    [plan, result, size],
  );
  return {
    latest,
    state,
    steps: own ?? free,
    now: work &&
      plan &&
      own && {
        work,
        plan,
        steps: own,
        /** Of the step to do, one behind the last if everything is made. */
        index: index < 0 ? own.length : index,
        made: stitchesAfter(plan.record, made),
        /** Stitches that stay. */
        kept: stitchesAfter(plan.record, locked),
        total: stitchesAfter(plan.record, Number.POSITIVE_INFINITY),
        /** Parts of the object that they are in. */
        begun: partsBegun(plan, locked),
        isAllKept: locked === movesIn(plan.record),
        /** What follows the step is about to be another one. */
        isPlanning: isApart && state === 'updating',
      },
  };
}
