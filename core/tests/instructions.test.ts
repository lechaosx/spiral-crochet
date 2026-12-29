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

const textOf = (shape: Design) => toInstructions(patternOf(shape)).map(formatInstruction);

it('lists every operation once, in runs that alternate', () => {
  const pattern = patternOf(ellipsoid(60, 60));
  const runs = toInstructions(pattern).filter((instruction) => instruction.kind === 'run');
  expect(runs.flatMap(({ code, count }) => Array<string>(count).fill(code))).toEqual(
    pattern.operations.map(({ code }) => code),
  );
  runs.forEach(({ code, firstOperation }, i) => {
    expect(pattern.operations[firstOperation].code).toBe(code);
    if (i > 0) expect(code).not.toBe(runs[i - 1].code);
  });
});

it('writes out an open tube', () => {
  expect(textOf(cylinder(12, 30))).toEqual([
    'Magic ring: 12 HDC',
    '54 HDC',
    'Over the last 12 stitches, reduce the height gradually to a slip stitch',
    'Fasten off',
  ]);
});

it('starts a disc by doubling the ring', () => {
  expect(textOf(cone(90, 12))).toEqual([
    'Magic ring: 7 HDC',
    '7 INC',
    '7 HDC',
    'Over the last 14 stitches, reduce the height gradually to a slip stitch',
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
