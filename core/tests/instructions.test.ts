import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Design } from '../src/design.ts';
import { generate } from '../src/generate.ts';
import {
  formatInstruction,
  type Instruction,
  inRounds,
  inSections,
  placeOf,
  roundsOf,
  toInstructions,
  wordsOf,
} from '../src/instructions.ts';
import type { Pattern } from '../src/pattern.ts';
import { cone, cylinder, ellipsoid, GAUGE, SHAPES } from '../validation/shapes.ts';
import { handMade, steps } from './hand-made.ts';

function patternOf(shape: Design) {
  const generation = generate(shape);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  return generation.pattern;
}

const written = (instructions: readonly Instruction[]) =>
  instructions.map((instruction) => formatInstruction(instruction, 'DC'));
const textOf = (shape: Design) => written(toInstructions(patternOf(shape)));

/** Reads what is written the way a crocheter does, and returns every operation it takes. */
function workedFrom(text: string): string[] {
  const tokens = text.match(/\[|\]|,|× \d+|\d+|[A-Z]+/g) ?? [];
  let at = 0;
  const readList = (): string[] => {
    const made: string[] = [];
    while (at < tokens.length && tokens[at] !== ']') {
      if (tokens[at] === ',') at++;
      if (tokens[at] === '[') {
        at++;
        const body = readList();
        expect(tokens[at++]).toBe(']');
        const [, times] = /^× (\d+)$/.exec(tokens[at++]) ?? [];
        for (let i = 0; i < Number(times); i++) made.push(...body);
      } else {
        const count = /^\d+$/.test(tokens[at]) ? Number(tokens[at++]) : 1;
        const code = tokens[at++];
        for (let i = 0; i < count; i++) made.push(code === 'DC' ? 'PLAIN' : code);
      }
    }
    return made;
  };
  return readList();
}

const isWork = (one: Instruction) => one.kind === 'work';
const workOf = (instructions: readonly Instruction[]) =>
  written(instructions.filter(isWork)).flatMap(workedFrom);
const codesOf = ({ operations }: Pattern) => operations.map(({ code }) => code);

it('starts an open tube with a chain', () => {
  expect(textOf(cylinder(12, 30))).toEqual([
    'Chain 12 and join them into a ring without twisting',
    '12 DC, one in each chain',
    '42 DC',
    'Over the remaining 12 stitches, reduce the height gradually to a slip stitch',
    '12 DC',
    'Fasten off',
  ]);
});

it('starts a disc by doubling the ring, and tapers from between two operations', () => {
  expect(textOf(cone(90, 12))).toEqual([
    'Magic ring: 7 DC',
    '4 INC',
    'Over the remaining 13 stitches, reduce the height gradually to a slip stitch',
    '3 INC',
    '7 DC',
    'Fasten off',
  ]);
});

it('draws a closed end together', () => {
  expect(textOf(ellipsoid(60, 60)).at(-1)).toBe(
    'Draw the yarn through the last 7 stitches and pull closed',
  );
});

describe('repeats', () => {
  const shorten = (ringStitches: number, text: string, sections: readonly number[] = []) =>
    written(
      inSections(handMade(ringStitches, steps(text)), sections)
        .flat()
        .filter(isWork),
    );

  it.each([
    ['6 PLAIN', ['6 DC']],
    ['4 PLAIN INC 3 PLAIN INC 1 PLAIN', ['4 DC, INC', '3 DC, INC', 'DC']],
    ['4 PLAIN INC 4 PLAIN INC 4 PLAIN INC', ['[4 DC, INC] × 3']],
    ['2 PLAIN 3 INC 2 PLAIN 3 INC', ['[2 DC, 3 INC] × 2']],
    ['1 PLAIN INC 1 PLAIN DEC 1 PLAIN INC 1 PLAIN DEC', ['[DC, INC, DC, DEC] × 2']],
    [
      '2 PLAIN INC 2 PLAIN INC 3 PLAIN INC 2 PLAIN INC 2 PLAIN INC 3 PLAIN INC 5 PLAIN',
      ['[[2 DC, INC] × 2, 3 DC, INC] × 2', '5 DC'],
    ],
  ])('are found in %s', (text, expected) => {
    expect(shorten(30, text)).toEqual(expected);
  });

  it('do not cross from one section into the next', () => {
    const text = '4 PLAIN INC 4 PLAIN INC 4 PLAIN INC 4 PLAIN INC';
    expect(shorten(30, text, [10])).toEqual(['[4 DC, INC] × 2', '[4 DC, INC] × 2']);
    // A run that goes on into the next section is divided as well.
    expect(shorten(30, text, [7])).toEqual(['4 DC, INC', '2 DC', '2 DC, INC', '[4 DC, INC] × 2']);
  });

  const anyWork = fc.array(
    fc.record({
      motif: fc.array(fc.constantFrom('PLAIN', 'PLAIN', 'INC', 'DEC'), {
        minLength: 1,
        maxLength: 7,
      }),
      times: fc.integer({ min: 1, max: 5 }),
    }),
    { maxLength: 6 },
  );

  it('leave exactly the operations they were made from', async () => {
    await fc.assert(
      fc.property(anyWork, fc.array(fc.nat(60), { maxLength: 4 }), (parts, sections) => {
        const codes = parts.flatMap(({ motif, times }) => Array(times).fill(motif).flat());
        const pattern = handMade(500, codes);
        expect(
          workOf(
            inSections(
              pattern,
              sections.toSorted((a, b) => a - b),
            ).flat(),
          ),
        ).toEqual(codes);
        expect(inRounds(pattern).flatMap(({ instructions }) => workOf(instructions))).toEqual(
          codes,
        );
      }),
    );
  });

  it('write no more than there is to repeat', async () => {
    await fc.assert(
      fc.property(anyWork, (parts) => {
        const codes = parts.flatMap(({ motif, times }) => Array(times).fill(motif).flat());
        const inLine = (text: string) => text.split(', ').length;
        const lines = written(toInstructions(handMade(500, codes)).filter(isWork));
        const runs = codes.filter((code, i) => code !== codes[i - 1]).length;
        expect(lines.reduce((sum, line) => sum + inLine(line), 0)).toBeLessThanOrEqual(runs);
      }),
    );
  });
});

describe.each(SHAPES.map((shape) => [shape.name, shape] as const))('the text of %s', (_, shape) => {
  const pattern = patternOf(shape);

  it('says every operation, with and without rounds', () => {
    expect(workOf(toInstructions(pattern))).toEqual(codesOf(pattern));
    expect(inRounds(pattern).flatMap(({ instructions }) => workOf(instructions))).toEqual(
      codesOf(pattern),
    );
  });

  it('names the operations that each instruction covers', () => {
    let next = 0;
    for (const one of inSections(pattern, [20, 100]).flat()) {
      if (one.kind !== 'work') continue;
      expect(one.firstOperation).toBe(next);
      expect(workedFrom(formatInstruction(one, 'DC'))).toHaveLength(one.operations);
      next += one.operations;
    }
    expect(next).toBe(pattern.operations.length);
  });
});

describe('rounds', () => {
  const made = (ringStitches: number, text: string) => {
    const pattern = handMade(ringStitches, steps(text));
    return roundsOf(pattern).map(({ stitch, operation, stitches }) => [
      stitch,
      operation,
      stitches,
    ]);
  };

  it('begin wherever all stitches of the round below are worked into', () => {
    const height = 5 * GAUGE.rowHeight;
    expect(roundsOf(patternOf(cylinder(12, height)))).toEqual(
      [0, 12, 24, 36, 48, 60].map((stitch, i) => ({
        round: i + 1,
        stitch,
        operation: i === 0 ? null : stitch - 12,
        // The last row levels off half a round after the one before.
        stitches: i === 5 ? 6 : 12,
        isWhole: i < 5,
        takesOwnFirst: false,
      })),
    );
  });

  it('count both stitches of an increase right before the marker', () => {
    expect(made(4, '3 PLAIN INC 5 PLAIN 1 PLAIN')).toEqual([
      [0, null, 4],
      [4, 0, 5],
      [9, 4, 5],
      [14, 9, 1],
    ]);
  });

  it('count both stitches of an increase right after the marker', () => {
    expect(made(4, '4 PLAIN INC 3 PLAIN 5 PLAIN')).toEqual([
      [0, null, 4],
      [4, 0, 4],
      [8, 4, 5],
      [13, 8, 5],
    ]);
  });

  it('end behind a decrease that uses up the round below', () => {
    expect(made(6, '4 PLAIN DEC 5 PLAIN')).toEqual([
      [0, null, 6],
      [6, 0, 5],
      [11, 5, 5],
    ]);
  });

  it('keep a decrease across the marker in the round it begins in', () => {
    // It works the last stitch of the ring together with the first one of round 2.
    expect(made(5, '4 PLAIN DEC 4 PLAIN')).toEqual([
      [0, null, 5],
      [5, 0, 5],
      [10, 5, 4],
    ]);
  });

  it('are told apart where one follows the other with a decrease across both markers', () => {
    expect(made(5, '4 PLAIN DEC 3 PLAIN DEC 3 PLAIN')).toEqual([
      [0, null, 5],
      [5, 0, 5],
      [10, 5, 4],
      [14, 9, 3],
    ]);
  });

  it('tell where the last decrease takes the first stitch of the round itself', () => {
    const own = (ringStitches: number, text: string) =>
      roundsOf(handMade(ringStitches, steps(text))).map((round) => round.takesOwnFirst);
    expect(own(5, '4 PLAIN DEC 3 PLAIN DEC 3 PLAIN')).toEqual([false, true, true, false]);
    expect(own(6, '4 PLAIN DEC 5 PLAIN')).toEqual([false, false, false]);
    expect(own(5, '4 PLAIN INC 5 PLAIN')).toEqual([false, false, false]);
  });

  it('tell whether the last one goes all the way around', () => {
    const isWhole = (text: string) => roundsOf(handMade(5, steps(text))).map((one) => one.isWhole);
    expect(isWhole('5 PLAIN 4 PLAIN')).toEqual([true, true, false]);
    expect(isWhole('5 PLAIN 5 PLAIN')).toEqual([true, true, true]);
    expect(isWhole('5 PLAIN 4 PLAIN DEC')).toEqual([true, true, true]);
    expect(roundsOf(handMade(5, []))).toMatchObject([{ isWhole: true }]);
  });

  it('go on past a corrected count', () => {
    const pattern = handMade(5, [...steps('5 PLAIN'), [2, 0], ...steps('3 PLAIN'), [0, 1]]);
    expect(roundsOf(pattern).map(({ stitch }) => stitch)).toEqual([0, 5, 10]);
  });
});

describe('the pattern in rounds', () => {
  const lines = (ringStitches: number, text: string) =>
    inRounds(handMade(ringStitches, steps(text))).map(({ from, to, stitches, instructions }) => [
      from === to ? `${from}` : `${from}–${to}`,
      written(instructions.filter(isWork)).join('; '),
      stitches,
    ]);

  it('has one line for each, with the repeats inside of it', () => {
    expect(lines(6, '6 INC PLAIN INC PLAIN INC PLAIN INC 6 PLAIN 3 PLAIN')).toEqual([
      ['1', '', 6],
      ['2', '6 INC', 12],
      ['3', '[DC, INC] × 3, 6 DC', 15],
      ['4', '3 DC', 3],
    ]);
  });

  it('takes rounds together that have no shaping and as many stitches', () => {
    expect(lines(6, 'INC 5 PLAIN 21 PLAIN DEC 5 PLAIN 2 PLAIN')).toEqual([
      ['1', '', 6],
      ['2', 'INC, 5 DC', 7],
      ['3–5', '[7 DC] × 3', 7],
      ['6', 'DEC, 5 DC', 6],
      ['7', '2 DC', 2],
    ]);
  });

  it('says which section each round begins in, and joins none across two', () => {
    const plain = handMade(6, steps('36 PLAIN'));
    const groups = (starts: readonly number[]) =>
      inRounds(plain, starts).map(({ from, to, section }) => [from, to, section]);
    // The last one also says to fasten off.
    expect(groups([])).toEqual([
      [1, 1, 0],
      [2, 6, 0],
      [7, 7, 0],
    ]);
    // A section that begins within a round has the next one as its first.
    for (const start of [13, 18]) {
      expect(groups([start])).toEqual([
        [1, 1, 0],
        [2, 4, 0],
        [5, 6, 1],
        [7, 7, 1],
      ]);
    }
  });

  it('does not repeat across a marker', () => {
    expect(lines(6, '2 PLAIN INC 2 PLAIN INC 2 PLAIN INC 2 PLAIN INC 1 PLAIN')).toEqual([
      ['1', '', 6],
      ['2', '[2 DC, INC] × 2', 8],
      ['3', '[2 DC, INC] × 2, DC', 9],
    ]);
  });

  it.each(SHAPES)('covers every round of $name once', (shape) => {
    const pattern = patternOf(shape);
    const rounds = roundsOf(pattern);
    let next = 1;
    for (const { from, to, stitches } of inRounds(pattern)) {
      expect(from).toBe(next);
      for (let i = from; i <= to; i++) expect(rounds[i - 1].stitches).toBe(stitches);
      next = to + 1;
    }
    expect(next).toBe(rounds.length + 1);
  });
});

it('finds an operation in its repeats, and the step that it belongs to', () => {
  const pattern = handMade(
    40,
    steps('2 PLAIN INC 2 PLAIN INC 3 PLAIN INC 2 PLAIN INC 2 PLAIN INC 3 PLAIN INC'),
  );
  const [, work] = toInstructions(pattern);
  if (work.kind !== 'work') throw new Error('expected work');
  const text = (nth: number) => {
    const { run, step, nth: inRun, times } = placeOf(work.phrases, nth);
    const own = formatInstruction(
      { kind: 'work', phrases: step, firstOperation: 0, operations: 0 },
      'DC',
    );
    return [own, run.code, inRun, times.map(({ nth, of }) => `${nth}/${of}`).join(' ')];
  };
  expect(text(0)).toEqual(['2 DC, INC', 'PLAIN', 1, '1/2 1/2']);
  expect(text(4)).toEqual(['2 DC, INC', 'PLAIN', 2, '1/2 2/2']);
  expect(text(5)).toEqual(['2 DC, INC', 'INC', 1, '1/2 2/2']);
  expect(text(8)).toEqual(['3 DC, INC', 'PLAIN', 3, '1/2']);
  expect(text(19)).toEqual(['3 DC, INC', 'INC', 1, '2/2']);
});

it('writes a line in parts, which lead from a step to its operations and back', () => {
  const pattern = handMade(
    60,
    steps(
      'INC 2 PLAIN DEC 6 PLAIN INC 6 PLAIN INC 3 PLAIN 2 PLAIN INC 3 PLAIN 2 PLAIN INC 4 PLAIN',
    ),
  );
  const [, { instructions }] = inRounds(pattern);
  const [work] = instructions;
  if (work.kind !== 'work') throw new Error('expected work');
  const words = wordsOf(work.phrases, 'DC');
  expect(words.map(({ text }) => text).join('')).toBe(formatInstruction(work, 'DC'));
  const stepsOf = words.filter(({ operation }) => operation !== null);
  expect(stepsOf.map(({ text, operation }) => [text, operation])).toEqual([
    ['INC', 0],
    ['2 DC, DEC', 1],
    ['6 DC, INC', 4],
    ['5 DC, INC', 18],
    ['4 DC', 30],
  ]);
  // The second time around leads to the same words as the first.
  expect(placeOf(work.phrases, 12)).toMatchObject({ stepAt: 4, nth: 2, times: [{ nth: 2 }] });
  expect(placeOf(work.phrases, 29)).toMatchObject({ stepAt: 18, run: { code: 'INC' } });
});
