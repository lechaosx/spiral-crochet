import {
  formatCount,
  type Instruction,
  inSections,
  instructionFor,
  OPERATIONS,
  operationsIn,
  type Phrase,
  PLAIN,
  partsOf,
  type Repeated,
  type Run,
} from '@spiral-crochet/core';
import { NOT_FULL } from '../pattern/text.ts';
import {
  followed,
  lastPlaces,
  movesIn,
  movesMade,
  type Plan,
  stitchesAfter,
  type Work,
} from '../projects/work.ts';
import type { Preferences } from '../ui/preferences.ts';

/**
 * What is worked with one tap: the first stitches, a round, or a line of the list or a piece of it. It
 * is never longer than once around, so a marker for its end can be put into a stitch that is there.
 */
export interface Step {
  readonly instruction: Instruction;
  /** Moves before it, and moves that it takes. */
  readonly first: number;
  readonly moves: number;
  /** The first stitch that it makes, and how many. */
  readonly stitch: number;
  readonly stitches: number;
  /** Which stitches of a run or which repeats it has, if all of them are too much for one step. */
  readonly piece: Piece | null;
  /** The round that it begins in. */
  readonly round: {
    readonly number: number;
    /** It is all of the round. */
    readonly isWhole: boolean;
    /** The round is the last one, and does not go all the way around. */
    readonly isCutShort: boolean;
  };
}

interface Piece {
  /** Of stitches, those of the run, or of the shaping where a step has nothing else. */
  readonly what: 'stitches' | 'repeats';
  readonly from: number;
  readonly to: number;
  readonly of: number;
}

interface Options {
  /** Most stitches that a step has, apart from the shaping after them, or a round. */
  readonly size: Preferences['step'];
  /** Moves after which a step ends in any case. */
  readonly ends: readonly number[];
  /**
   * Moves that were a step before and stay one, also if that is longer than once around now. Without
   * an end it is what the size makes of it.
   */
  readonly held?: { readonly from: number; readonly until: number | null } | null;
}

interface Written {
  readonly phrases: readonly Phrase[];
  /** Its first operation, and how many it has. */
  readonly from: number;
  readonly count: number;
  readonly piece: Piece | null;
}

/** The state of the work after some moves. */
interface Place {
  readonly stitch: number;
  /** Stitches that are worked into. The edge has the others. */
  readonly used: number;
  /** The round that goes on, or begins, there. */
  readonly round: number;
  readonly isRoundStart: boolean;
}

/** A whole pattern as the steps that it is worked in. */
export function stepsOf(
  { record, starts }: Pick<Plan, 'record' | 'starts'>,
  { size, ends, held = null }: Options,
): readonly Step[] {
  const { ringStitches } = record;
  const operations = record.steps.flatMap(({ code, times }) => {
    const { consumes, produces } = OPERATIONS.find((one) => one.code === code) ?? PLAIN;
    return Array.from({ length: times }, () => ({ code, consumes, produces }));
  });
  const total = operations.reduce((sum, { produces }) => sum + produces, ringStitches);

  const places: Place[] = [{ stitch: 0, used: 0, round: 1, isRoundStart: true }];
  let [consumed, produced] = [0, ringStitches];
  let round = { number: 1, stitch: 0 };
  for (const { consumes, produces } of operations) {
    const isRoundStart = consumed >= round.stitch && produced > round.stitch && produced < total;
    if (isRoundStart) round = { number: round.number + 1, stitch: produced };
    places.push({ stitch: produced, used: consumed, round: round.number, isRoundStart });
    consumed += consumes;
    produced += produces;
  }
  places.push({ stitch: produced, used: consumed, round: round.number, isRoundStart: true });

  /** Operations before which a step ends. */
  const cuts = [...ends, ...(held ? [held.from, held.until ?? held.from] : [])]
    .map((moves) => moves - 1)
    .sort((a, b) => a - b);
  const nextCut = (from: number) => cuts.find((cut) => cut > from) ?? operations.length;
  let reach = 0;
  /** Where a step ends at the latest that begins with an operation: once around, or at a cut. */
  const limits = operations.map((_, from) => {
    while (reach < operations.length && places[reach + 2].used <= places[from + 1].stitch) reach++;
    const around = from + 1 === held?.from ? operations.length : Math.max(reach, from + 1);
    return Math.min(around, nextCut(from));
  });

  /** Each is once around, and the decrease at its end can take the first stitch of the round as well. */
  function byRound(): Written[] {
    const written: Written[] = [];
    let from = 0;
    for (let i = 1; i <= operations.length; i++) {
      if (!places[i + 1].isRoundStart && nextCut(from) !== i) continue;
      const { phrases } = instructionFor(operations, from, i);
      written.push({ phrases, from, count: i - from, piece: null });
      from = i;
    }
    return written;
  }

  const most = Number(size);
  function cutRun(run: readonly Run[], start: number): Written[] {
    const count = operationsIn(run);
    const plain = run[0].code === PLAIN.code ? run[0].count : 0;
    const { code } = run[run.length - 1];
    const written: Written[] = [];
    for (let from = 0; from < count; ) {
      const isLast = plain - from <= most;
      const until = Math.min(
        isLast ? Math.max(from, plain) + (count > plain ? most : 0) : from + most,
        limits[start + from] - start,
        count,
      );
      const plainHere = Math.max(0, Math.min(until, plain) - from);
      const shaping = until - from - plainHere;
      const [before, here, of] =
        plainHere > 0 ? [from, plainHere, plain] : [from - plain, shaping, count - plain];
      written.push({
        phrases: [
          ...(plainHere > 0 ? [{ code: PLAIN.code, count: plainHere }] : []),
          ...(shaping > 0 ? [{ code, count: shaping }] : []),
        ],
        from: start + from,
        count: until - from,
        piece: here === of ? null : { what: 'stitches', from: before + 1, to: before + here, of },
      });
      from = until;
    }
    return written;
  }
  /** As many repeats in a step as there is room for, and the lines inside of one that is too long. */
  function cutRepeats({ body, times }: Repeated, start: number): Written[] {
    const count = operationsIn(body);
    const stitches = places[start + count + 1].stitch - places[start + 1].stitch;
    const written: Written[] = [];
    for (let i = 0; i < times; ) {
      const from = start + i * count;
      const room = Math.min(most / stitches, (limits[from] - from) / count, times - i);
      const taken = Math.floor(room);
      const repeat = {
        what: 'repeats',
        from: i + 1,
        to: i + Math.max(1, taken),
        of: times,
      } as const;
      if (taken === 0) {
        // The line after the repeats can be like the last one in them.
        const lines = cutLines(body, from);
        written.push(...lines.map((one) => ({ ...one, piece: one.piece ?? repeat })));
      } else {
        written.push({
          phrases: taken === 1 ? body : [{ body, times: taken }],
          ...{ from, count: taken * count },
          piece: taken === times ? null : repeat,
        });
      }
      i += Math.max(1, taken);
    }
    return written;
  }
  function cutLines(phrases: readonly Phrase[], start: number): Written[] {
    let from = start;
    return partsOf(phrases).flatMap((part) => {
      const written = 'body' in part ? cutRepeats(part, from) : cutRun(part, from);
      from += operationsIn('body' in part ? [part] : part);
      return written;
    });
  }
  function byLine(): Written[] {
    const [from, until] = [held?.from ?? 1, held?.until ?? 1].map((moves) => moves - 1);
    const all = inSections({ operations, ringStitches }, starts)
      .flat()
      .flatMap((line) => (line.kind === 'work' ? cutLines(line.phrases, line.firstOperation) : []));
    const now = all.filter((one) => one.from >= from && one.from < until);
    if (now.length < 2) return all;
    const { phrases } = instructionFor(operations, from, until);
    const stitches = places[until + 1].stitch - places[from + 1].stitch;
    const alone =
      stitches <= most && limits[from] === until
        ? [{ phrases, from, count: until - from, piece: null }]
        : cutLines(phrases, from);
    return alone.length < now.length
      ? all.toSpliced(all.indexOf(now[0]), now.length, ...alone)
      : all;
  }

  const stepOf = (instruction: Instruction, first: number, moves: number, piece: Piece | null) => {
    const [from, to] = [places[first], places[first + moves]];
    return {
      ...{ instruction, first, moves, piece, stitch: from.stitch },
      stitches: to.stitch - from.stitch,
      round: {
        number: from.round,
        isWhole: from.isRoundStart && to.isRoundStart,
        isCutShort: from.round === round.number && consumed < round.stitch,
      },
    };
  };
  return [
    stepOf({ kind: 'begin', count: ringStitches }, 0, 1, null),
    ...(size === 'round' ? byRound() : byLine()).map(({ phrases, from, count, piece }) =>
      stepOf(
        { kind: 'work', phrases, firstOperation: from, operations: count },
        from + 1,
        count,
        piece,
      ),
    ),
  ];
}

/** The steps of what is crocheted, in which one begins where the work is. */
export function stepsIn(work: Work, size: Preferences['step']): readonly Step[] {
  const from = movesMade(work);
  const held = work.held?.from === from ? work.held : { from, until: null };
  const places = lastPlaces(work);
  // Whoever stopped inside of the step that was shown when the plan changed goes on to its end.
  const ends = work.held && places.includes(work.held.from) ? [...places, work.held.until] : places;
  return stepsOf(followed(work), { size, ends, held: held.until === from ? null : held });
}

/** How many stitches are made, of how many, and whether nothing is left to do. */
export function howFar(work: Work) {
  const { record } = followed(work);
  const [moves, all] = [movesMade(work), movesIn(record)];
  return {
    made: stitchesAfter(record, moves),
    total: stitchesAfter(record, all),
    isDone: moves === all,
  };
}

export function pieceText({ piece }: Step): string | null {
  if (piece === null) return null;
  const [from, to, of] = [piece.from, piece.to, piece.of].map(formatCount);
  const range = `${from === to ? '' : `${from}–`}${to} of ${of}`;
  return piece.what === 'repeats' ? `${from === to ? 'repeat' : 'repeats'} ${range}` : range;
}

export function roundOf({ round: { number, isWhole, isCutShort } }: Step): string {
  if (!isWhole) return `Part of round ${number}`;
  return isCutShort ? `Round ${number}, ${NOT_FULL}` : `Round ${number}`;
}
