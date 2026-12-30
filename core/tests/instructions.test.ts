import { expect, it } from 'vitest';
import type { Design } from '../src/design.ts';
import { generate } from '../src/generate.ts';
import { formatInstruction, roundMarkers, toInstructions } from '../src/instructions.ts';
import { cone, cylinder, ellipsoid, GAUGE } from '../validation/shapes.ts';

function patternOf(shape: Design) {
  const generation = generate(shape);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  return generation.pattern;
}

const textOf = (shape: Design) =>
  toInstructions(patternOf(shape)).map((instruction) => formatInstruction(instruction, 'DC'));

it('lists every operation once, in runs that alternate up to the taper', () => {
  const pattern = patternOf(ellipsoid(60, 60));
  const instructions = toInstructions(pattern);
  const taper = instructions.findIndex(({ kind }) => kind === 'taper');
  const runs = instructions.filter((instruction) => instruction.kind === 'run');
  expect(runs.flatMap(({ code, count }) => Array<string>(count).fill(code))).toEqual(
    pattern.operations.map(({ code }) => code),
  );
  runs.forEach(({ code, firstOperation }, i) => {
    expect(pattern.operations[firstOperation].code).toBe(code);
    if (i > 0 && instructions[taper + 1] !== runs[i]) expect(code).not.toBe(runs[i - 1].code);
  });
});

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

it('marks a round at the first stitch above the start of the round before', () => {
  const height = 5 * GAUGE.rowHeight;
  expect(roundMarkers(patternOf(cylinder(12, height)))).toEqual(
    [0, 12, 24, 36, 48, 60].map((stitch, i) => ({ round: i + 1, stitch })),
  );
});
