import {
  formatInstruction,
  generate,
  type Phrase,
  recorded,
  roundsOf,
  type Worked,
} from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { pieceText, roundOf, type Step, stepsOf } from '../src/crochet/steps.ts';
import { workOut } from '../src/pattern/summary.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { movesIn, stitchesAfter } from '../src/projects/work.ts';

const record = (ringStitches: number, text: string): Worked => ({
  start: 'tip',
  ringStitches,
  steps: text.split(', ').map((run) => {
    const [first, second] = run.split(' ');
    return second === undefined
      ? { code: first, times: 1 }
      : { code: second, times: Number(first) };
  }),
  path: { turns: [0, 1], distances: [0, 1] },
});

const said = ({ instruction }: Step) => formatInstruction(instruction, 'HDC');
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
    return [isShaped ? `${count}, ${next.count} ${next.code}` : `${count}`];
  });
const plainIn = ({ instruction }: Step) => {
  const [first] = instruction.kind === 'work' ? instruction.phrases : [];
  return first && 'code' in first && first.code === 'PLAIN' ? first.count : 0;
};
const steps = (ringStitches: number, text: string, options = {}, starts: number[] = []) =>
  stepsOf({ record: record(ringStitches, text), starts }, { size: '50', ends: [], ...options });

describe('steps', () => {
  it('are a run and the shaping after it, and long runs come in pieces', () => {
    expect(steps(6, '6 INC, 3 PLAIN, INC, DEC, 120 PLAIN, INC, 4 PLAIN').map(said)).toEqual([
      ...['6 HDC', '6 INC', '3 HDC, INC', 'DEC'],
      ...['50 HDC', '50 HDC', '20 HDC, INC', '4 HDC'],
    ]);
  });

  it('begin with the first stitches, which are a round of their own', () => {
    const [first] = steps(5, '30 PLAIN');
    expect(first).toMatchObject({ first: 0, moves: 1, stitch: 0, stitches: 5 });
    expect(roundOf(first)).toBe('Round 1');
  });

  it('say how many stitches they make', () => {
    const all = steps(6, '6 INC, 5 PLAIN, DEC, INC, 90 PLAIN');
    expect(all.map(({ stitches }) => stitches).slice(0, 4)).toEqual([6, 12, 6, 2]);
    expect(all.map(({ moves }) => moves).slice(0, 4)).toEqual([1, 6, 6, 1]);
  });

  it('say which piece of a long run they are', () => {
    expect(steps(6, '6 INC, 103 PLAIN, INC, 20 PLAIN').map(pieceText)).toEqual([
      ...[null, null, '1–50 of 103', '51–100 of 103', '101–103 of 103'],
      null,
    ]);
    expect(steps(6, '51 PLAIN, INC, 9 PLAIN').map(pieceText)[2]).toBe('51 of 51');
  });

  it('begin where a part of the object does', () => {
    const all = steps(6, '6 INC, 60 PLAIN, INC, 20 PLAIN', {}, [61]);
    expect(all.map(said).slice(1, 5)).toEqual(['6 INC', '50 HDC', '5 HDC', '5 HDC, INC']);
    expect(all.map(pieceText).slice(1, 5)).toEqual([null, '1–50 of 55', '51–55 of 55', null]);
  });

  it('are as many repeats as there is room for, and the lines in one that is too long', () => {
    const text = `6 INC, ${Array(7).fill('3 PLAIN, INC').join(', ')}, 9 PLAIN`;
    const inLine = (step: Step) => [said(step), pieceText(step)].filter(Boolean).join(', ');
    const from = (size: string) => steps(6, text, { size }).map(inLine).slice(2);
    expect(from('50')).toEqual(['[3 HDC, INC] × 7', '9 HDC']);
    expect(from('20')).toEqual([
      '[3 HDC, INC] × 4, repeats 1–4 of 7',
      '[3 HDC, INC] × 3, repeats 5–7 of 7',
      '9 HDC',
    ]);
    const long = `6 INC, ${Array(2).fill('12 PLAIN, INC, 3 PLAIN, INC').join(', ')}, DEC`;
    expect(steps(6, long, { size: '10' }).map(inLine).slice(2)).toEqual([
      ...['10 HDC, 1–10 of 12', '2 HDC, INC, 11–12 of 12', '3 HDC, INC'],
      ...['10 HDC, 1–10 of 12', '2 HDC, INC, 11–12 of 12', '3 HDC, INC', 'DEC'],
    ]);
  });

  it('end where the work is in the middle of a repeat, and go on with the next one', () => {
    const text = `6 INC, ${Array(7).fill('3 PLAIN, INC').join(', ')}`;
    expect(
      steps(6, text, { ends: [7 + 4 + 2] })
        .map(said)
        .slice(2),
    ).toEqual([...['3 HDC, INC', '2 HDC', 'HDC, INC', '[3 HDC, INC] × 5']]);
  });

  it('stay one where the plan changed, though a part or a line begins in it now', () => {
    const long = steps(6, '6 INC, 120 PLAIN, INC', { held: { from: 57, until: 107 } }, [106]);
    expect(long.map(said).slice(2)).toEqual(['50 HDC', '50 HDC', '20 HDC, INC']);
    // It goes on counting, as the one who crochets does.
    expect(pieceText(long[3])).toBe('51–100 of 100');
    const shifted = '6 INC, 3 PLAIN, INC, 5 PLAIN, INC, 3 PLAIN, INC, 5 PLAIN, INC, 3 PLAIN, INC';
    const own = (options = {}) => steps(6, shifted, options).map(said).slice(2);
    expect(own({ held: { from: 7, until: 27 } })).toEqual([
      '[3 HDC, INC, 5 HDC, INC] × 2',
      '3 HDC, INC',
    ]);
    expect(own({ held: { from: 11, until: 31 } })).toEqual([
      '3 HDC, INC',
      '[5 HDC, INC, 3 HDC, INC] × 2',
    ]);
  });

  it('end where the work was, also in the middle of a run, which goes on counting', () => {
    const all = steps(6, '6 INC, 103 PLAIN', { size: '20', ends: [7, 42] });
    expect(all.map(pieceText).slice(2)).toEqual([
      ...['1–20 of 103', '21–35 of 103', '36–55 of 103', '56–75 of 103'],
      ...['76–95 of 103', '96–103 of 103'],
    ]);
  });

  it('are the rounds if one is to be a step, and the rest of one that is begun', () => {
    const text = '6 INC, 10 PLAIN, INC, 60 PLAIN';
    const all = steps(6, text, { size: 'round' });
    expect(all.slice(0, 4).map(said)).toEqual([
      ...['6 HDC', '6 INC', '10 HDC, INC, HDC', '13 HDC'],
    ]);
    expect(all.slice(0, 4).map(roundOf)).toEqual(['Round 1', 'Round 2', 'Round 3', 'Round 4']);
    expect(all.at(-1)).toMatchObject({ stitches: 7, round: { isWhole: true, isCutShort: true } });
    expect(roundOf(all.at(-1)!)).toBe('Round 8, not a full round');
    const cut = steps(6, text, { size: 'round', ends: [10] });
    expect(cut.slice(2, 5).map(said)).toEqual(['3 HDC', '7 HDC, INC, HDC', '13 HDC']);
    expect(cut.slice(2, 5).map(roundOf)).toEqual(['Part of round 3', 'Part of round 3', 'Round 4']);
  });
});

describe.each(STARTING_SHAPES.map(({ id, content }) => [id, content] as const))(
  'steps of the %s',
  (_, { design }) => {
    const generation = generate(design);
    if (!generation.ok) throw new Error('refused');
    const { pattern } = generation;
    const worked = recorded(generation);

    it.each(['50', '10', 'round'] as const)('cover all of it: %s', (size) => {
      const all = stepsOf({ record: worked, starts: [] }, { size, ends: [30, 31, 77] });
      expect(all.reduce((sum, { moves }) => sum + moves, 0)).toBe(movesIn(worked));
      expect(all.reduce((sum, { stitches }) => sum + stitches, 0)).toBe(pattern.stitches.length);
      if (size !== 'round') expect(Math.max(...all.map(plainIn))).toBeLessThanOrEqual(Number(size));
      for (const [i, { first, stitch }] of all.entries()) {
        const before = all[i - 1];
        expect(first).toBe(i === 0 ? 0 : before.first + before.moves);
        expect(stitch).toBe(stitchesAfter(worked, first));
      }
    });

    it('are the rounds that the pattern has', () => {
      const all = stepsOf({ record: worked, starts: [] }, { size: 'round', ends: [] });
      expect(
        all.map(({ stitch, stitches, round }) => [stitch, stitches, !round.isCutShort]),
      ).toEqual(
        roundsOf(pattern).map(({ stitch, stitches, isWhole }) => [stitch, stitches, isWhole]),
      );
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
  const { plan, pattern } = workOut(content);

  it('have the runs of the list', () => {
    const listed = pattern!.sections
      .flatMap(({ lines }) => lines)
      .flatMap(({ instruction }) =>
        instruction.kind === 'work' ? written(instruction.phrases) : [],
      );
    const worked: string[] = [];
    let before = 0;
    for (const { instruction, piece } of stepsOf(plan!, { size: '50', ends: [] })) {
      if (instruction.kind !== 'work') continue;
      const [run, ...more] = written(instruction.phrases);
      if (piece === null || piece.what === 'repeats' || piece.to === piece.of) {
        worked.push(run.replace(/^\d+(?!\d* (INC|DEC))/, (plain) => `${before + Number(plain)}`));
        worked.push(...more);
        before = 0;
      } else before = piece.to;
    }
    expect(worked).toEqual(listed);
  });

  it('are its lines where those are short enough', () => {
    const own = stepsOf(plan!, { size: '50', ends: [] });
    const lines = pattern!.sections.flatMap((section) => section.lines);
    for (const { instruction, stitches } of lines.filter((line) => line.stitches.count <= 50)) {
      expect(own.find(({ stitch }) => stitch === stitches.first)).toMatchObject({
        ...{ instruction, stitches: stitches.count, piece: null },
      });
    }
  });

  it('have the rounds of the list', () => {
    const listed = pattern!.byRound
      .flatMap(({ lines }) => lines)
      .flatMap(({ rounds, instruction, stitches }) =>
        Array.from({ length: rounds!.to - rounds!.from + 1 }, () => ({
          text: formatInstruction(instruction, 'HDC'),
          stitches: stitches.count / (rounds!.to - rounds!.from + 1),
        })),
      );
    const worked = stepsOf(plan!, { size: 'round', ends: [] }).map(({ instruction, stitches }) => ({
      text: formatInstruction(instruction, 'HDC'),
      stitches,
    }));
    expect(worked).toEqual(listed);
  });
});
