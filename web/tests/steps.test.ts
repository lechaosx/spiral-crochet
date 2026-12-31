import {
  generate,
  inRounds,
  type Phrase,
  recorded,
  roundsOf,
  type Worked,
} from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { movesBefore, pieceOf, placeAfter, type Step, stepsOf } from '../src/crochet/steps.ts';
import { partStartsOf } from '../src/pattern/rest.ts';
import { workOut } from '../src/pattern/summary.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { movesIn } from '../src/projects/work.ts';

const record = (
  ringStitches: number,
  text: string,
  start: Worked['start'] = 'magic-ring',
): Worked => ({
  start,
  ringStitches,
  steps: text.split(', ').map((run) => {
    const [first, second] = run.split(' ');
    if (first === 'counted') return { liveStitches: Number(second) };
    return second === undefined
      ? { code: first, times: 1 }
      : { code: second, times: Number(first) };
  }),
  path: { turns: [0, 1], distances: [0, 1] },
});

const said = ({ kind, plain, shaping }: Step) => {
  if (kind !== 'work') return kind;
  return [plain && `${plain}`, shaping && `${shaping.count} ${shaping.code}`]
    .filter(Boolean)
    .join(' + ');
};
/** Every run in what is written, with the shaping after it. */
const written = (phrases: readonly Phrase[]): string[] =>
  phrases.flatMap((phrase, i) => {
    if ('body' in phrase) return Array(phrase.times).fill(written(phrase.body)).flat();
    const { code, count } = phrase;
    if (code !== 'PLAIN') {
      const before = phrases[i - 1];
      return before && 'code' in before && before.code === 'PLAIN' ? [] : [`${count} ${code}`];
    }
    const next = phrases[i + 1];
    const isShaped = next && 'code' in next && next.code !== 'PLAIN';
    return [isShaped ? `${count} + ${next.count} ${next.code}` : `${count}`];
  });
const apart = { piece: 50, hasRounds: false, starts: [], end: 'open' } as const;

describe('steps', () => {
  it('are a run and the shaping after it, and long runs come in pieces', () => {
    const worked = record(6, '6 INC, 3 PLAIN, INC, DEC, 120 PLAIN, INC, 4 PLAIN');
    const steps = stepsOf(worked, apart);
    expect(steps.map(said)).toEqual([
      ...['ring', '6 INC', '3 + 1 INC', '1 DEC', '50', '50', '20 + 1 INC', '4'],
    ]);
    expect(stepsOf(record(6, '30 PLAIN', 'chain'), apart).map(said)).toEqual([
      ...['chain', 'ring', '30'],
    ]);
  });

  it('go on after the last stitch only where the piece is pulled closed', () => {
    const worked = record(6, '30 PLAIN');
    const last = (end: 'open' | 'closed') => stepsOf(worked, { ...apart, end }).at(-1)!;
    expect(last('open')).toMatchObject({ kind: 'work', stitch: 6, stitches: 30 });
    expect(last('closed')).toMatchObject({ kind: 'end', moves: 1, around: 6 });
  });

  it('say how many stitches are around after them, also where those were counted', () => {
    const steps = stepsOf(record(6, '6 INC, 5 PLAIN, counted 11, INC, 90 PLAIN'), apart);
    expect(steps.map(({ around }) => around).slice(0, 4)).toEqual([6, 12, 11, 12]);
    expect(steps.map(({ moves }) => moves).slice(0, 4)).toEqual([1, 6, 6, 1]);
  });

  it('say which piece of a long run they are', () => {
    const steps = stepsOf(record(6, '6 INC, 103 PLAIN, INC, 20 PLAIN'), apart);
    expect(steps.map(pieceOf)).toEqual([
      ...[null, null, '1–50 of 103', '51–100 of 103', '101–103 of 103'],
      null,
    ]);
    expect(stepsOf(record(6, '51 PLAIN, INC, 9 PLAIN'), apart).map(pieceOf)[2]).toBe('51 of 51');
  });

  it('begin where a part of the object does', () => {
    const steps = stepsOf(record(6, '6 INC, 60 PLAIN, INC, 20 PLAIN'), { ...apart, starts: [61] });
    expect(steps.map(said).slice(1, 5)).toEqual(['6 INC', '50', '5', '5 + 1 INC']);
    expect(steps.map(pieceOf).slice(1, 5)).toEqual([null, '1–50 of 55', '51–55 of 55', null]);
  });

  it('count on after fewer stitches were found', () => {
    const steps = stepsOf(record(6, '6 INC, 3 PLAIN, counted 9, 40 PLAIN'), {
      ...apart,
      hasRounds: true,
    });
    // Three stitches are missing, so there are that many fewer to work into in the round under way.
    expect(steps.map(said)).toEqual([...['ring', '6 INC', '3', '6', '9', '9', '9', '7']]);
  });

  it('end with every round if the pattern is split by them', () => {
    const steps = stepsOf(record(6, '6 INC, 10 PLAIN, INC, 60 PLAIN'), {
      ...apart,
      hasRounds: true,
    });
    expect(
      steps.slice(0, 6).map(({ round }) => [round.number, round.stitches, round.isEnd]),
    ).toEqual([
      ...[
        [1, 6, true],
        [2, 12, true],
        [3, 13, false],
        [3, 13, true],
        [4, 13, true],
        [5, 13, true],
      ],
    ]);
    expect(steps.slice(2, 4).map(said)).toEqual(['10 + 1 INC', '1']);
  });
});

describe.each(STARTING_SHAPES.map(({ id, content }) => [id, content] as const))(
  'steps of the %s',
  (_, { design }) => {
    const generation = generate(design);
    if (!generation.ok) throw new Error('refused');
    const { pattern } = generation;
    const worked = recorded(generation);
    const { end } = design.shape;
    /** What an open piece ends with is not part of the pattern. */
    const moves = movesIn(worked) - (end === 'open' ? 1 : 0);

    it.each([
      { ...apart, end },
      { ...apart, end, piece: 10, hasRounds: true },
    ])('cover all of it: %o', (options) => {
      const steps = stepsOf(worked, options);
      expect(steps.reduce((sum, { moves }) => sum + moves, 0)).toBe(moves);
      expect(steps.reduce((sum, { stitches }) => sum + stitches, 0)).toBe(pattern.stitches.length);
      expect(Math.max(...steps.map(({ plain }) => plain))).toBeLessThanOrEqual(options.piece);
      for (const [i, step] of steps.entries()) {
        expect(step.first).toBe(i === 0 ? 0 : steps[i - 1].first + steps[i - 1].moves);
        if (step.kind !== 'work') continue;
        const operation = step.first + step.moves - (pattern.start === 'chain' ? 3 : 2);
        expect(step.around).toBe(pattern.operations[operation].live);
      }
    });

    it('have the rounds that the pattern is split into', () => {
      const ends = stepsOf(worked, { ...apart, end, hasRounds: true }).filter(
        ({ kind, round }) => kind !== 'end' && round.isEnd,
      );
      const rounds = roundsOf(pattern);
      expect(ends.map(({ round }) => [round.number, round.stitches])).toEqual(
        rounds.map(({ round, stitches }) => [round, stitches]),
      );
      expect(inRounds(pattern).at(-1)?.to).toBe(ends.length);
    });

    it('lead to every stitch and back', () => {
      const steps = stepsOf(worked, { ...apart, end });
      const ring = pattern.ringStitches;
      for (let stitch = ring; stitch < pattern.stitches.length; stitch++) {
        const operation = pattern.stitches[stitch].operation!;
        const made = movesBefore(steps, stitch);
        expect(made).toBe(operation + (pattern.start === 'chain' ? 2 : 1));
        const { stitches, around } = placeAfter(steps, made);
        expect(stitches).toBe(pattern.operations[operation].firstChild);
        expect(around).toBe(pattern.operations[operation - 1]?.live ?? ring);
      }
      // Work that was finished while fastening off still was a move has one more.
      for (const made of [moves, movesIn(worked)]) {
        expect(placeAfter(steps, made)).toEqual({
          ...{ index: steps.length, within: 0 },
          ...{ stitches: pattern.stitches.length, around: pattern.operations.at(-1)?.live },
        });
      }
    });
  },
);

describe.each(
  STARTING_SHAPES.flatMap(({ id, content }) =>
    (['spiral', 'even-rounds'] as const).map((method) => {
      const { design } = content;
      const generation = { ...design.generation, method };
      return [id, method, { ...content, design: { ...design, generation } }] as const;
    }),
  ),
)('steps of the %s, worked by %s,', (_, __, content) => {
  const { offer, pattern } = workOut(content);
  const { record } = offer!;
  const starts = partStartsOf({ content, record, kept: null });
  const { end } = content.design.shape;

  it.each([false, true])('have the runs of the list, by round: %s', (hasRounds) => {
    const listed = (hasRounds ? pattern!.byRound : pattern!.sections)
      .flatMap(({ lines }) => lines)
      .flatMap(({ instruction }) =>
        instruction.kind === 'work' ? written(instruction.phrases) : [],
      );
    const worked: string[] = [];
    let plain = 0;
    for (const step of stepsOf(record, { ...apart, end, hasRounds, starts })) {
      if (step.kind !== 'work') continue;
      expect(step.run.before).toBe(plain);
      plain += step.plain;
      if (step.shaping === null && plain < step.run.of) continue;
      expect(step.run.of).toBe(plain);
      worked.push(said({ ...step, plain }));
      plain = 0;
    }
    expect(worked).toEqual(listed);
  });

  it.each([false, true])('differ from the one before to the eye, by round: %s', (hasRounds) => {
    const steps = stepsOf(record, { ...apart, end, hasRounds, starts });
    const seen = steps.map((step) =>
      [said(step), pieceOf(step), step.around, hasRounds && step.round.number].join(),
    );
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
  });
});
