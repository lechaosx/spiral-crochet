import { expect, it } from 'vitest';
import {
  type Design,
  generate,
  learnGauge,
  liveStitchesAt,
  predictDimension,
  replan,
  startingProfile,
  workedSoFar,
} from '../src/index.ts';
import { EARLIER_HAT, MUSHROOM_HAT as HAT } from '../validation/examples.ts';
import { ellipsoid } from '../validation/shapes.ts';

function made(design: Design) {
  const generation = generate(design);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  return generation;
}

const model = learnGauge(EARLIER_HAT);

it('takes the opening of the hat apart into shape, pattern and gauge', () => {
  const opening = predictDimension(model, HAT, made(HAT), 4, 'outer-circumference');
  // A tape around the outside of fabric 3.9 mm thick.
  expect(opening?.intendedMm).toBeCloseTo(516 + 3.9 * Math.PI, 5);
  expect(opening?.patternMm).toBeCloseTo(0, 5);
  const { mm, intendedMm, patternMm, gaugeMm, interval, gaugeSd } = opening!;
  expect(mm).toBeCloseTo(intendedMm + patternMm + gaugeMm, 9);
  // The next hat may differ from the earlier one by a few per cent.
  expect(gaugeSd / mm).toBeGreaterThan(0.025);
  expect(interval.to - interval.from).toBeGreaterThan(50);
});

it('counts whole stitches at the equator of a sphere against its circumference', () => {
  const sphere = ellipsoid(60, 60);
  const equator = predictDimension(model, sphere, made(sphere), 2, 'outer-circumference');
  // The slope there is that of the last two rounds, which still widen a little.
  expect(Math.abs((equator?.intendedMm ?? 0) - 2 * Math.PI * 62)).toBeLessThan(0.1);
  // Around the edge the count is that of the row half a turn either way, a little below the equator.
  expect(Math.abs(equator?.patternMm ?? 99)).toBeLessThan(0.7 * 5.2);
  const height = predictDimension(model, sphere, made(sphere), 2, 'standing-height');
  // Its first row lies flat, which a height counted by whole rows does not see.
  expect(Math.abs((height?.intendedMm ?? 0) - 60)).toBeLessThan(6);
});

it('counts the live stitches at each node', () => {
  const generation = made(HAT);
  expect([1, 2, 3, 4].map((node) => liveStitchesAt(HAT, generation, node))).toEqual([
    12, 44, 100, 100,
  ]);
});

it('says nothing about a pole, where no row is worked', () => {
  const sphere = ellipsoid(60, 60);
  expect(predictDimension(model, sphere, made(sphere), 4, 'outer-circumference')).toBeNull();
  expect(liveStitchesAt(sphere, made(sphere), 4)).toBeNull();
});

it('includes the length that planning again could not correct', () => {
  const planned = made(HAT);
  const target = { ...HAT, gauge: { ...HAT.gauge, rowHeight: 6.5 } };
  const done = Math.round(planned.pattern.operations.length * 0.7);
  const resumed = replan(target, workedSoFar(planned, done));
  if (!resumed.ok) throw new Error(JSON.stringify(resumed.diagnostics));
  const profile = startingProfile({ ...EARLIER_HAT, name: '' });
  const length = predictDimension(learnGauge(profile), target, resumed, 6, 'flattened-length');
  const leftOver = resumed.diagnostics.find((found) => found.kind === 'left-over');
  expect(leftOver?.lengthMm).toBeGreaterThan(5);
  expect(length?.patternMm).toBeCloseTo(leftOver?.lengthMm ?? 0, 3);
});
