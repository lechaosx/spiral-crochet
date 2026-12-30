import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Design } from '../src/design.ts';
import { generate, generateWith } from '../src/generate.ts';
import { workInRounds } from '../validation/baselines.ts';
import { measureCount, measurePlacement, ridgeShare } from '../validation/evaluate.ts';
import { columnFrom, replay, rowsBelow } from '../validation/replay.ts';
import {
  cone,
  corner,
  crown,
  cylinder,
  type DesignOptions,
  design,
  ellipsoid,
  fabric,
  GAUGE,
  node,
  radius,
  rise,
  SHAPES,
  shiftedTube,
  smooth,
  stitches,
  wavyTube,
} from '../validation/shapes.ts';

function made(shape: Design, resolution = 1) {
  const generation = generateWith(shape, resolution);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  const { pattern, surface, diagnostics } = generation;
  const codes = pattern.operations.map(({ code }) => code);
  return { pattern, surface, diagnostics, codes, ringStitches: pattern.ringStitches };
}

const patternOf = (shape: Design) => made(shape).pattern;
const codesOf = (shape: Design, resolution = 1) => made(shape, resolution).codes;

const withAvoidance = (shape: Design, ridgeAvoidance: number): Design => ({
  ...shape,
  generation: { ...shape.generation, ridgeAvoidance },
});

const ROUND_SHAPES = [
  cone(45, 160),
  cone(90, 120),
  ellipsoid(60, 60),
  ellipsoid(50, 90),
  ellipsoid(80, 35),
  crown(100),
];

describe.each(SHAPES.map((shape) => [shape.name, shape] as const))('%s', (_, shape) => {
  it.each([0, 1])('can be worked with ridge avoidance %d', (ridgeAvoidance) => {
    const pattern = patternOf(withAvoidance(shape, ridgeAvoidance));
    const { operations, ringStitches } = pattern;
    const worked = replay(
      ringStitches,
      operations.map(({ code }) => code),
    );
    expect(pattern.stitches.map(({ parents }) => parents)).toEqual(worked.parents);
    expect(operations.map(({ live }) => live)).toEqual(worked.live);
    expect(Math.min(...worked.live)).toBeGreaterThanOrEqual(3);
  });

  it('does not depend on the numerical resolution', () => {
    expect(codesOf(shape, 2)).toEqual(codesOf(shape));
  });
});

it('makes a workable pattern of any shape or explains why it cannot', {
  timeout: 30_000,
}, async () => {
  const range = (min: number, max: number) => fc.double({ min, max, noNaN: true });
  const optional = (value: fc.Arbitrary<number>) => fc.oneof(fc.constant(0), value);
  const anyNode = fc
    .record({
      size: fc.oneof(
        fc.integer({ min: 3, max: 100 }).map(stitches),
        optional(range(1, 90)).map(radius),
      ),
      tangent: fc.oneof(
        fc.constant(corner),
        fc.tuple(range(-100, 100), range(0.05, 0.8)).map(([angle, reach]) => smooth(angle, reach)),
      ),
      options: fc.record({
        aspect: range(0.4, 2.5),
        squareness: optional(range(0, 0.95)),
        lobeDepth: optional(range(0, 0.3)),
        twist: optional(range(-90, 90)),
        x: optional(range(-60, 60)),
        fullness: optional(range(0, 1)),
      }),
      isRound: fc.boolean(),
    })
    .map(({ size, tangent, options, isRound }) => node(size, tangent, isRound ? {} : options));
  const anyPlacement = fc.oneof(range(-40, 120).map(rise), range(20, 150).map(fabric));
  const anyDesign = fc
    .tuple(
      anyNode,
      fc.array(fc.tuple(anyPlacement, anyNode), { minLength: 1, maxLength: 4 }),
      fc.constantFrom<DesignOptions>({}, { end: 'closed' }, { ridgeAvoidance: 1 }),
    )
    .map(([tip, segments, options]) => design('any', tip, segments, options));

  await fc.assert(
    fc.property(anyDesign, (shape) => {
      const generation = generate(shape);
      if (!generation.ok) {
        expect(generation.diagnostics).not.toEqual([]);
        return;
      }
      const { operations, ringStitches, stitches: placed } = generation.pattern;
      const worked = replay(
        ringStitches,
        operations.map(({ code }) => code),
      );
      expect(placed.map(({ parents }) => parents)).toEqual(worked.parents);
      expect(Math.min(ringStitches, ...worked.live)).toBeGreaterThanOrEqual(3);
      const isPlaced = ({ intended, approximated }: (typeof placed)[number]) =>
        [...Object.values(intended), ...Object.values(approximated)].every(Number.isFinite);
      expect(placed.every(isPlaced)).toBe(true);
    }),
    { numRuns: 50 },
  );
});

describe('stitch count', () => {
  const accuracyOf = (shape: Design) => {
    const { surface, ringStitches, codes } = made(shape);
    return measureCount(surface, shape, ringStitches, codes);
  };

  it.each([
    cone(45, 160),
    cone(90, 120),
    ellipsoid(60, 60),
    ellipsoid(50, 90),
    ellipsoid(80, 35),
    crown(100),
    wavyTube(5, 12, 80, 10),
    wavyTube(30, 40, 90, 4),
  ])('of the fabric stays within half a stitch of a $name', (shape) => {
    expect(accuracyOf(shape).largest).toBeLessThanOrEqual(0.51);
  });

  it.each(ROUND_SHAPES)('is closer to a $name than that of a pattern made in rounds', (shape) => {
    const { surface } = made(shape);
    const rounds = workInRounds(surface, shape);
    const byRounds = measureCount(surface, shape, rounds.ringStitches, rounds.codes);
    expect(accuracyOf(shape).largest).toBeLessThan(byRounds.largest);
    expect(accuracyOf(shape).rms).toBeLessThan(byRounds.rms);
  });

  it('matches the circumference of a sphere around the working edge', () => {
    const { ringStitches, codes } = made(ellipsoid(60, 60));
    const worked = replay(ringStitches, codes);
    const { rowHeight, stitchWidth } = GAUGE;
    // Each time the marker is passed, the live edge is the last round, that many rows from the tip.
    columnFrom(worked, 0).forEach((boundary, row) => {
      const height = (row + 1) * rowHeight;
      const step = worked.consumed.findIndex((consumed) => consumed >= boundary);
      if (row === 0 || step < 0 || height > 60 * Math.PI - rowHeight) return;
      const fitting = (2 * Math.PI * 60 * Math.sin(height / 60)) / stitchWidth;
      expect(Math.abs(worked.live[step] - fitting)).toBeLessThan(0.75);
    });
  });

  it.each([0, 1, 4])('converges to exactly 100 at a crown opening with ridge avoidance %d', (t) => {
    const generation = generate(withAvoidance(crown(100), t));
    if (!generation.ok) throw new Error('refused');
    const { pattern, surface } = generation;
    const opening = surface.nodeDistances[1];
    const middle = pattern.operations.find(({ firstParent, live }) => {
      return pattern.stitches[firstParent + Math.floor(live / 2)].distance >= opening;
    });
    expect(middle?.live).toBe(100);
    expect(pattern.operations.at(-1)?.live).toBe(100);
  });

  describe.each([0, 1])('needs no shaping, ridge avoidance %d,', (ridgeAvoidance) => {
    it.each([
      ['round', {}],
      ['oval', { aspect: 1.8 }],
      ['square', { squareness: 0.95 }],
      ['lobed', { lobeDepth: 0.3 }],
    ])('on a constant %s tube, even between two whole counts', (_, section) => {
      for (const fraction of [0, 0.25, 0.45, 0.5, 0.55]) {
        for (const whole of [12, 40]) {
          const size = node(stitches(whole + fraction), corner, section);
          const codes = codesOf(design('tube', size, [[rise(120), size]], { ridgeAvoidance }));
          expect(new Set(codes)).toEqual(new Set(['PLAIN']));
        }
      }
    });
  });

  it('includes fullness', () => {
    const full = design('full tube', node(radius(40), corner, { fullness: 0.3 }), [
      [rise(60), node(radius(40), corner, { fullness: 0.3 })],
    ]);
    const fitting = (2 * Math.PI * 40 * 1.3) / GAUGE.stitchWidth;
    expect(patternOf(full).operations.at(-1)?.live).toBe(Math.round(fitting));
  });
});

describe('the start', () => {
  const opening = (mm: number) => design('tube', node(radius(mm)), [[rise(120), node(radius(mm))]]);
  const collar = (mm: number) =>
    design('collar', node(radius(mm)), [[rise(0), node(radius(mm + 90))]]);

  it('is a chain that suits the opening and the top of the first round alike', () => {
    expect(patternOf(cylinder(121, 60))).toMatchObject({ start: 'chain', ringStitches: 121 });
    for (const [shape, atTheTop] of [
      [opening(40), 40],
      [collar(40), 40 + GAUGE.rowHeight],
    ] as const) {
      const { start, ringStitches } = patternOf(shape);
      expect(start).toBe('chain');
      const between = (2 * Math.PI * (40 + atTheTop)) / 2 / GAUGE.stitchWidth;
      expect(ringStitches).toBe(Math.round(between));
    }
  });

  it('is a magic ring where the shape is closed or a ring of stitches covers the opening', () => {
    for (const shape of [cone(45, 160), cone(90, 120), ellipsoid(60, 60), opening(5)]) {
      expect(patternOf(shape).start).toBe('magic-ring');
    }
  });

  it('changes nothing else in a tube that is widened past the limit', () => {
    const at = (mm: number) => patternOf(opening(mm));
    const [narrow, wide] = [at(GAUGE.rowHeight - 0.01), at(GAUGE.rowHeight + 0.01)];
    expect([narrow.start, wide.start]).toEqual(['magic-ring', 'chain']);
    expect(wide.operations.map(({ code }) => code)).toEqual(
      narrow.operations.map(({ code }) => code),
    );
  });

  it('is made up for in the second round of a flat collar, however small its opening', () => {
    for (const mm of [6.1, 8, 12, 20, 60]) {
      const { pattern, diagnostics } = made(collar(mm));
      expect(pattern.start).toBe('chain');
      expect(diagnostics).toEqual([]);
      const { operations, stitches } = pattern;
      const late = operations.filter(({ firstParent }) => stitches[firstParent].turn > 1);
      const off = late.map(({ live, target }) => Math.abs(live - target));
      expect(Math.max(...off)).toBeLessThan(1);
    }
  });
});

describe('fabric', () => {
  it.each([
    ['a tube between two whole counts', cylinder(5.4, 300)],
    ['a long tube that swells and narrows', wavyTube(5, 12, 80, 60)],
    ['a long slender horn', design('horn', node(stitches(5)), [[rise(4000), node(stitches(40))]])],
  ])('has as many rows as its length holds in %s', (_, shape) => {
    const { surface, pattern, ringStitches, codes } = made(shape);
    const worked = replay(ringStitches, codes);
    const rows = rowsBelow(worked, ringStitches);
    // The last turn tapers off, which adds half a row on average.
    const { consumed } = worked;
    const taperStart = rows[consumed[consumed.length - 1]] + 0.5;
    expect(taperStart).toBeCloseTo(surface.length / GAUGE.rowHeight, 0);
    pattern.stitches.forEach(({ turn }, i) => {
      if (i >= consumed[consumed.length - 1]) return;
      expect(Math.abs(turn - (rows[i] + rows[i + 1]) / 2)).toBeLessThan(1);
    });
  });

  it('ends level with an open edge and one row short of a closed tip', () => {
    const open = patternOf(cone(45, 160)).stitches.at(-1);
    expect(open?.distance).toBeCloseTo(160, 6);
    const closed = patternOf(ellipsoid(60, 60)).stitches.at(-1);
    expect(closed?.distance).toBeCloseTo(60 * Math.PI - GAUGE.rowHeight, 3);
  });

  it('is only a ring when the shape is a single row', () => {
    const { operations, stitches: ring } = patternOf(cone(90, GAUGE.rowHeight));
    expect(operations).toEqual([]);
    expect(ring).toHaveLength(7);
  });

  it('can end where a turn is just complete', () => {
    // Nothing is worked into the last turn, so it adds no stitches of its own.
    const plate = design('plate', node(stitches(52)), [
      [rise(-28), node(radius(7), smooth(65, 0.23, 0.62))],
    ]);
    const gauge = { stitchWidth: 6.1, rowHeight: 4.8, thickness: 4 };
    for (let end = 0; end < 5; end += 0.1) {
      const shape = { ...plate, gauge: { ...gauge, rowHeight: gauge.rowHeight + end / 10 } };
      const { stitches: placed } = patternOf(shape);
      expect(placed.every(({ intended }) => Number.isFinite(intended.z))).toBe(true);
    }
  });

  it('has the discrete radius of its stitch count', () => {
    const { intended, approximated } = patternOf(cylinder(40.4, 180)).stitches[600];
    const ratio = Math.hypot(approximated.x, approximated.y) / Math.hypot(intended.x, intended.y);
    expect(ratio).toBeCloseTo(40 / 40.4, 9);
  });

  it.each(ROUND_SHAPES)('states the count behind the size of every row of $name', (shape) => {
    const { operations, stitches } = patternOf(shape);
    for (const { live, target, intended, approximated } of stitches) {
      const ratio = Math.hypot(approximated.x, approximated.y) / Math.hypot(intended.x, intended.y);
      expect(ratio).toBeCloseTo(live / target, 6);
    }
    for (const { firstParent, live } of operations) {
      expect(stitches[firstParent].live).toBe(live);
    }
  });
});

describe('placement around a row', () => {
  const turnsOf = (shape: Design, code: string) => {
    const { operations, stitches: placed } = patternOf(shape);
    return operations
      .filter((operation) => operation.code === code)
      .map(({ firstParent }) => placed[firstParent].turn % 1);
  };

  it.each([0, 1])('keeps increases at the corners of a square pyramid, ridge avoidance %d', (t) => {
    const pyramid = design('pyramid', node(stitches(24), corner, { squareness: 0.95 }), [
      [rise(120), node(stitches(100), corner, { squareness: 0.95 })],
    ]);
    const turns = turnsOf(withAvoidance(pyramid, t), 'INC');
    const nearCorner = turns.filter((turn) => Math.abs(((turn * 4) % 1) - 0.5) < 0.2);
    // Four tenths of the angle around the row lies this close to a corner.
    expect(nearCorner.length / turns.length).toBeGreaterThan(0.8);
    const perCorner = [0, 1, 2, 3].map((k) => turns.filter((t) => Math.floor(t * 4) === k).length);
    expect(Math.max(...perCorner) - Math.min(...perCorner)).toBeLessThanOrEqual(8);
  });

  describe.each([0, 1])('of a tube that shifts sideways, ridge avoidance %d', (ridgeAvoidance) => {
    it.each([
      [24, 40, 40],
      [24, 40, 120],
      [24, 40, 300],
      [24, 40, 600],
      [40, 100, 750],
      [80, 40, 300],
      [12, 30, 200],
      [5, 40, 400],
      [12, 400, 3000],
      [24, 400, 3000],
    ])('has the shaping for it: %d stitches, %d mm in %d', (count, shift, height) => {
      const shape = shiftedTube(count, shift, height, { ridgeAvoidance });
      const { surface, pattern, ringStitches, codes, diagnostics } = made(shape);
      const allowed = 1.5 * GAUGE.stitchWidth;
      const { lean, finalOffset } = measurePlacement(surface, shape, ringStitches, codes);
      expect(Math.hypot(finalOffset.x, finalOffset.y)).toBeLessThan(allowed);
      expect(lean).toBeLessThan(2);

      // An increase in front and a decrease behind move the rows above by 2/pi of a stitch. That
      // takes a stitch to be a small part of the row, which one of five is not.
      const facing = (code: string) =>
        turnsOf(shape, code).reduce((sum, turn) => sum + Math.cos(2 * Math.PI * turn), 0);
      const moved = ((facing('INC') - facing('DEC')) * GAUGE.stitchWidth) / Math.PI;
      if (count > 5) expect(Math.abs(moved - shift)).toBeLessThan(2 * allowed + 0.02 * shift);
      const needed = (2 * shift) / GAUGE.stitchWidth;
      expect(codes.filter((code) => code === 'INC').length).toBeLessThan(3 * needed + 3);

      const end = pattern.stitches.slice(-pattern.taperStitches);
      const centre = end.reduce((sum, { approximated }) => sum + approximated.x / end.length, 0);
      expect(Math.abs(centre - (shift + finalOffset.x))).toBeLessThan(3);
      expect(diagnostics.filter(({ kind }) => kind === 'misplaced-shaping')).toEqual([]);
    });
  });

  describe.each([0, 1])('of a shifted tube of any size, ridge avoidance %d,', (ridgeAvoidance) => {
    // Shifting towards the marker puts the increases beside it, and shifting away the decreases.
    it.each([
      [12, 40, 300],
      [12, -40, 300],
      [24, 80, 800],
      [24, -80, 800],
    ])(
      'takes little more than the least shaping: %d stitches, %d mm in %d',
      (whole, shift, height) => {
        const least = (2 * Math.abs(shift)) / GAUGE.stitchWidth;
        for (const fraction of [0, 0.25, 0.45, 0.5, 0.55, 0.75]) {
          const shape = shiftedTube(whole + fraction, shift, height, { ridgeAvoidance });
          const { surface, ringStitches, codes } = made(shape);
          const increases = codes.filter((code) => code === 'INC').length;
          expect(increases).toBeLessThan(1.25 * least + 2);
          const { offCentreMm } = measurePlacement(surface, shape, ringStitches, codes);
          expect(offCentreMm).toBeLessThan(1.5 * GAUGE.stitchWidth);
        }
      },
    );
  });

  it('shows a tube as straight as its stitches make it', () => {
    // Three stitches cannot spare any for shaping.
    const { codes, pattern, diagnostics } = made(shiftedTube(3, 20, 400));
    expect(new Set(codes)).toEqual(new Set(['PLAIN']));
    expect(Math.abs(pattern.stitches.at(-1)!.intended.x - 20)).toBeLessThan(5);
    expect(Math.abs(pattern.stitches.at(-1)!.approximated.x)).toBeLessThan(GAUGE.stitchWidth * 1.5);
    const [found] = diagnostics.filter((diagnostic) => diagnostic.kind === 'misplaced-shaping');
    expect(found.offCentreMm).toBeGreaterThan(12);
  });
});

it.each([0, 1, 4])('shapes as much beside the marker as elsewhere, ridge avoidance %d', (t) => {
  const PARTS = 10;
  const shaped = Array<number>(PARTS).fill(0);
  const worked = Array<number>(PARTS).fill(0);
  for (let k = 0; k < 60; k++) {
    const { ringStitches, codes } = made(withAvoidance(cone(15 + 1.2 * k, 150 + k), t));
    const { consumed } = replay(ringStitches, codes);
    const passes = columnFrom(replay(ringStitches, codes), 0);
    let row = 0;
    codes.forEach((code, i) => {
      const into = i === 0 ? 0 : consumed[i - 1];
      while (row < passes.length - 2 && passes[row + 1] <= into) row++;
      const share = (into - passes[row]) / (passes[row + 1] - passes[row]);
      // In the first rows a tenth is less than a stitch.
      if (row < 3 || share >= 1) return;
      const part = Math.floor(share * PARTS);
      worked[part]++;
      if (code === 'INC') shaped[part]++;
    });
  }
  const densities = shaped.map((count, part) => count / worked[part]);
  const mean = densities.reduce((sum, density) => sum + density / PARTS, 0);
  for (const density of densities) expect(Math.abs(density / mean - 1)).toBeLessThan(0.1);
});

it('keeps shaping off the shaping of the turns before', () => {
  const share = (avoidance: number, turnsBefore: number) =>
    ROUND_SHAPES.reduce((sum, shape) => {
      const { ringStitches, codes } = made(withAvoidance(shape, avoidance));
      return sum + ridgeShare(ringStitches, codes, turnsBefore) / ROUND_SHAPES.length;
    }, 0);
  expect(share(1, 1)).toBeLessThan(share(0, 1) / 2);
  // Shaping must not merely line up with that of an earlier turn instead.
  for (const turnsBefore of [1, 2, 3]) {
    expect(share(2, turnsBefore)).toBeLessThan(share(0, turnsBefore));
  }
});
