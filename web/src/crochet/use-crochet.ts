import { partNames } from '@spiral-crochet/core';
import { useMemo } from 'react';
import { partOfStitch } from '../object/parts.ts';
import { type Asked, partStartsOf } from '../pattern/rest.ts';
import type { PatternState } from '../pattern/summary.ts';
import { useResult } from '../pattern/use-result.ts';
import type { ProjectContent } from '../projects/project.ts';
import { followed, isSameObject, type Work, withNamesOf } from '../projects/work.ts';
import { usePreferences } from '../ui/preferences.ts';
import { placeAfter, stepsOf } from './steps.ts';

const UNSPLIT = { piece: Number.POSITIVE_INFINITY, hasRounds: false, starts: [] };

/**
 * What is crocheted of an object and the pattern for it as it is drawn now, which can be another one
 * than the plan that is followed.
 */
export function useCrochet(content: ProjectContent, work: Work | null, counted: number | null) {
  const [{ hasRounds, piece }] = usePreferences();
  const { design, startsAt } = content;
  const { end } = design.shape;
  const plan = work && followed(work);
  const plans = work?.plans ?? null;
  const isApart = useMemo(
    () => plan !== null && !isSameObject(content, plan.content),
    [content, plan],
  );
  const isAsking = isApart || counted !== null;
  // Without a change, how far the piece is makes no difference to its pattern.
  const from = isAsking && work ? work.made : 0;
  const asked = useMemo(
    (): Asked => ({ design, startsAt, work: plans && { plans, made: from, counted } }),
    [design, startsAt, plans, from, counted],
  );
  const latest = useResult(asked);
  const { result, isCurrent, pattern } = latest;
  const state: PatternState = !isCurrent ? 'updating' : result?.pattern ? 'current' : 'old';

  const offer = isCurrent ? (result?.offer ?? null) : null;
  const stitchesThen = useMemo(
    () => offer && placeAfter(stepsOf(offer.record, { ...UNSPLIT, end }), offer.made).stitches,
    [offer, end],
  );

  const namesText = JSON.stringify(partNames(design.shape));
  // biome-ignore lint/correctness/useExhaustiveDependencies: only what things are called is taken over
  const planned = useMemo(
    () => plan && withNamesOf(plan, content),
    [plan, design.generation.stitch, namesText],
  );
  const planAsked = useMemo(
    (): Asked | null =>
      planned &&
      plans && {
        ...{ design: planned.design, startsAt: planned.startsAt },
        work: { plans, made: 0, counted: null },
      },
    [planned, plans],
  );
  const planResult = useResult(planAsked);

  const starts = useMemo(() => (plan ? partStartsOf(plan) : []), [plan]);
  const steps = useMemo(
    () =>
      plan &&
      stepsOf(plan.record, {
        ...{ piece: Number(piece), hasRounds, starts },
        end: plan.content.design.shape.end,
      }),
    [plan, piece, hasRounds, starts],
  );
  if (work === null || planned === null || steps === null)
    return { asked, latest, state, now: null };

  const place = placeAfter(steps, work.made);
  const total = placeAfter(steps, Number.POSITIVE_INFINITY).stitches;
  // Once a new plan is taken, its pattern is at hand before it is worked out again.
  const drawn = planResult.isCurrent
    ? planResult.pattern
    : ([pattern, planResult.pattern].find((one) => one?.stitches === total) ?? null);
  const parts = planned.design.shape.segments.length;
  return {
    asked,
    latest,
    state,
    now: {
      work,
      /** The object of the plan that is followed, and its pattern once that is worked out. */
      planned,
      pattern: drawn,
      steps,
      place,
      total,
      /** There is another plan for the rest, or there is going to be one. */
      hasProposal: isAsking && !(isCurrent && result?.offer?.isOther === false),
      /** Stitches that are made once it is taken, more than now if more were counted. */
      stitchesThen: stitchesThen ?? place.stitches,
      /** Parts of the object that are begun. */
      begun:
        work.made === 0
          ? 0
          : drawn === null
            ? parts
            : partOfStitch(drawn.object, Math.max(0, place.stitches - 1), parts) + 1,
    },
  };
}
