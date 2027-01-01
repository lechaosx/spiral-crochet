import { formatCount, OPERATIONS, PLAIN, type Worked } from '@spiral-crochet/core';
import { followed, type Work } from '../projects/work.ts';
import type { Shape } from '../shape/nodes.ts';

/**
 * What is worked with one tap: a run of plain stitches and the increases or decreases after it, or
 * pulling the end closed.
 */
export interface Step {
  readonly kind: 'chain' | 'ring' | 'work' | 'end';
  /** Moves before it, and moves that it takes. */
  readonly first: number;
  readonly moves: number;
  readonly plain: number;
  readonly shaping: { readonly code: string; readonly count: number } | null;
  /** The run that its plain stitches are a piece of: those before them, and all of them. */
  readonly run: { readonly before: number; readonly of: number };
  /** The first stitch that it makes, and how many. */
  readonly stitch: number;
  readonly stitches: number;
  /** Stitches around the edge after it. */
  readonly around: number;
  /** The round that it is part of, by the number of it and its stitches, and whether it ends there. */
  readonly round: { readonly number: number; readonly stitches: number; readonly isEnd: boolean };
}

interface Options {
  /** Longest run of the same stitch that is one step. */
  readonly piece: number;
  /** A step also ends where a round does. */
  readonly hasRounds: boolean;
  /** Operations that the parts begin with. A step ends there as well, unless it does with rounds. */
  readonly starts: readonly number[];
  readonly end: Shape['end'];
}

/** Steps that end only where the instruction changes. */
const UNSPLIT = { piece: Number.POSITIVE_INFINITY, hasRounds: false, starts: [] };

type Draft = { -readonly [Key in keyof Step]: Step[Key] };

/** A whole pattern as the steps that it is worked in. */
export function stepsOf(record: Worked, options: Options): readonly Step[] {
  const { piece, hasRounds, starts, end } = options;
  const { start, ringStitches, steps: runs } = record;
  const operations = runs.map((run) => {
    if (!('times' in run)) return { code: null, consumes: 0, produces: 0, times: 1, ...run };
    const { consumes, produces } = OPERATIONS.find(({ code }) => code === run.code) ?? PLAIN;
    return { ...run, consumes, produces, liveStitches: null };
  });
  let [live, total] = [ringStitches, ringStitches];
  for (const { consumes, produces, times, liveStitches } of operations) {
    total += liveStitches === null ? times * produces : Math.max(0, liveStitches - live);
    live = liveStitches ?? live + times * (produces - consumes);
  }

  const steps: Draft[] = [];
  const noRun = { before: 0, of: 0 };
  const nothing = {
    ...{ plain: 0, shaping: null, run: noRun },
    ...{ stitch: 0, stitches: 0 },
  } as const;
  const round = { number: 1, stitches: ringStitches, isEnd: false };
  if (start === 'chain') {
    steps.push({ ...nothing, kind: 'chain', first: 0, moves: 1, around: ringStitches, round });
  }
  const ring = { ...nothing, kind: 'ring', moves: 1, stitches: ringStitches } as const;
  steps.push({ ...ring, first: steps.length, around: ringStitches, round });

  let [consumed, produced, around] = [0, ringStitches, ringStitches];
  let made = steps.length;
  const breaks = new Set(hasRounds ? [] : starts.map((operation) => operation + made));
  let current: Draft | null = null;
  /** The round under way: its number, its first stitch and the first of its steps. */
  let own = { number: 1, stitch: 0, from: 0 };
  const endRound = () => {
    for (const step of steps.slice(own.from)) {
      const isEnd = step === steps[steps.length - 1];
      step.round = { number: own.number, stitches: produced - own.stitch, isEnd };
    }
  };
  for (const { code, consumes, produces, times, liveStitches } of operations) {
    if (liveStitches !== null) {
      // A count belongs to the step that it was made after.
      const step = steps[steps.length - 1];
      const change = liveStitches - around;
      step.moves++;
      step.stitches += Math.max(0, change);
      consumed += Math.max(0, -change);
      produced += Math.max(0, change);
      step.around = liveStitches;
      around = liveStitches;
      made++;
      current = null;
      continue;
    }
    for (let i = 0; i < times; i++) {
      const isPlain = code === PLAIN.code;
      const startsRound = consumed >= own.stitch && produced > own.stitch && produced < total;
      if (startsRound) {
        endRound();
        own = { number: own.number + 1, stitch: produced, from: steps.length };
        if (hasRounds) current = null;
      }
      if (breaks.has(made)) current = null;
      const isFull =
        current !== null &&
        (isPlain
          ? current.shaping !== null || current.plain >= piece
          : current.shaping !== null &&
            (current.shaping.code !== code || current.shaping.count >= piece));
      if (current === null || isFull) {
        const goesOn = isPlain && current?.shaping === null;
        const before: number = goesOn && current ? current.run.before + current.plain : 0;
        current = {
          ...{ kind: 'work', first: made, moves: 0, plain: 0, shaping: null },
          run: { before, of: 0 },
          ...{ stitch: produced, stitches: 0, around, round },
        };
        steps.push(current);
      }
      if (isPlain) current.plain++;
      else current.shaping = { code, count: (current.shaping?.count ?? 0) + 1 };
      current.moves++;
      current.stitches += produces;
      consumed += consumes;
      produced += produces;
      around += produces - consumes;
      current.around = around;
      made++;
    }
  }
  endRound();
  steps.reduceRight((next: Draft | null, step) => {
    const { before } = step.run;
    step.run = { before, of: next?.run.before ? next.run.of : before + step.plain };
    return step;
  }, null);
  if (end === 'closed') {
    steps.push({
      ...{ ...nothing, kind: 'end', first: made, moves: 1, stitch: produced },
      ...{ around, round: steps[steps.length - 1].round },
    });
  }
  return steps;
}

/** The step that a number of moves leads into, and how many of its own are made. */
export interface Place {
  /** One behind the last if everything is made. */
  readonly index: number;
  readonly within: number;
  /** Stitches that are made. */
  readonly stitches: number;
  /** Those of them that are around the edge. */
  readonly around: number;
}

export function placeAfter(steps: readonly Step[], made: number): Place {
  const next = steps.findIndex(({ first, moves }) => made < first + moves);
  if (next < 0) {
    const { stitch, stitches, around } = steps[steps.length - 1];
    return { index: steps.length, within: 0, stitches: stitch + stitches, around };
  }
  const step = steps[next];
  const within = made - step.first;
  const shaped = Math.max(0, within - step.plain) * (step.shaping?.code === 'INC' ? 1 : -1);
  return {
    ...{ index: next, within, stitches: step.stitch + stitchesIn(step, within) },
    around: next === 0 ? 0 : steps[next - 1].around + (step.kind === 'work' ? shaped : 0),
  };
}

/** The part of all stitches that is made, and whether nothing is left to do. */
export function howFar(work: Work): { readonly share: number; readonly isDone: boolean } {
  const { record, content } = followed(work);
  const steps = stepsOf(record, { ...UNSPLIT, end: content.design.shape.end });
  const { index, stitches } = placeAfter(steps, work.made);
  const all = placeAfter(steps, Number.POSITIVE_INFINITY).stitches;
  return { share: stitches / all, isDone: index === steps.length };
}

/** Stitches that the first moves of a step make. */
function stitchesIn({ kind, plain, shaping }: Step, moves: number): number {
  if (kind !== 'work') return 0;
  const shaped = Math.max(0, moves - plain);
  return Math.min(moves, plain) + shaped * (shaping?.code === 'INC' ? 2 : 1);
}

/** A step as the pattern writes it. */
export function textOf(step: Step, abbreviation: string): string {
  const { kind, plain, shaping, stitches, around } = step;
  if (kind === 'chain') return `Chain ${formatCount(around)}`;
  if (kind === 'ring') return `${formatCount(stitches)}\u00a0${abbreviation}`;
  if (kind === 'end') return 'Pull closed';
  return [
    plain > 0 && `${formatCount(plain)}\u00a0${abbreviation}`,
    shaping && shapingText(shaping),
  ]
    .filter(Boolean)
    .join(', ');
}

/** Which stitches of a run its plain ones are, if the run is too long for one step. */
export function pieceOf({ plain, run: { before, of } }: Step): string | null {
  if (plain === of) return null;
  const [first, last] = [before + 1, before + plain].map(formatCount);
  return `${first === last ? '' : `${first}–`}${last} of ${formatCount(of)}`;
}

const shapingText = ({ code, count }: NonNullable<Step['shaping']>): string =>
  count === 1 ? code : `${formatCount(count)}\u00a0${code}`;

/** Moves that are made when a stitch is the next one to make. */
export function movesBefore(steps: readonly Step[], stitch: number): number {
  const step = steps.findLast(({ kind, stitch: first }) => kind !== 'end' && first <= stitch);
  if (step === undefined) return 0;
  let within = 0;
  while (within < step.moves - 1 && step.stitch + stitchesIn(step, within + 1) <= stitch) within++;
  return step.first + (step.kind === 'work' ? within : 0);
}
