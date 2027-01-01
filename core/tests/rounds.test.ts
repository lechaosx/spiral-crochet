import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Design } from '../src/design.ts';
import { generate, generateWith } from '../src/generate.ts';
import { formatInstruction, inRounds } from '../src/instructions.ts';
import { stackedShare } from '../src/measures.ts';
import type { Pattern, WorkedOperation } from '../src/pattern.ts';
import { MUSHROOM_HAT } from '../validation/examples.ts';
import { replay } from '../validation/replay.ts';
import { cone, cylinder, GAUGE, SHAPES, WALLED_HAT } from '../validation/shapes.ts';
import { anySmallDesign } from './any-design.ts';

const inEvenRounds = (shape: Design): Design => ({
  ...shape,
  generation: { ...shape.generation, method: 'even-rounds' },
});

function made(shape: Design, resolution = 1) {
  const generation = generateWith(inEvenRounds(shape), resolution);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  return generation;
}

const isShaping = ({ consumes, produces }: WorkedOperation) => consumes !== produces;

/** Operations of each round after the ring, the last of which may be a part of one. */
function roundsOf({ operations, ringStitches }: Pattern): WorkedOperation[][] {
  const rounds: WorkedOperation[][] = [];
  let [from, to] = [0, ringStitches];
  let live = ringStitches;
  for (const operation of operations) {
    if (operation.firstParent >= to) [from, to] = [to, to + live];
    if (operation.firstParent === from) rounds.push([]);
    rounds.at(-1)!.push(operation);
    live = operation.live;
  }
  return rounds;
}

function expectWorkable({ ringStitches, operations, stitches: placed }: Pattern) {
  const worked = replay(
    ringStitches,
    operations.map(({ code }) => code),
  );
  expect(placed.map(({ parents }) => parents)).toEqual(worked.parents);
  expect(operations.map(({ live }) => live)).toEqual(worked.live);
  expect(Math.min(ringStitches, ...worked.live)).toBeGreaterThanOrEqual(3);
}

/** Whole rounds have the count that fits, or come as close to it as shaping can bring them. */
function expectFittingCounts(pattern: Pattern) {
  for (const round of roundsOf(pattern).slice(0, -1)) {
    const { live, target } = round.at(-1)!;
    const plain = round.filter((operation) => !isShaping(operation)).length;
    if (Math.abs(live - target) <= 0.5 + 1e-3) continue;
    expect(plain).toBeLessThanOrEqual(1);
    expect(Math.sign(target - live)).toBe(round.at(-1)!.produces > 1 ? 1 : -1);
  }
}

/** Plain stitches between shaping differ by one at most, also across the marker. */
function expectEvenShaping(pattern: Pattern) {
  for (const round of roundsOf(pattern)) {
    const at = round.flatMap((operation, i) => (isShaping(operation) ? [i] : []));
    expect(new Set(at.map((i) => round[i].code)).size).toBeLessThanOrEqual(1);
    if (at.length === 0) continue;
    const gaps = at.map((i, k) => (k === 0 ? i + round.length - at.at(-1)! : i - at[k - 1]) - 1);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
  }
}

describe.each([...SHAPES, MUSHROOM_HAT, WALLED_HAT].map((shape) => [shape.name, shape] as const))(
  'even rounds of %s',
  (_, shape) => {
    it('can be worked, with evenly spread shaping and counts that fit', () => {
      const { pattern } = made(shape);
      expectWorkable(pattern);
      expectFittingCounts(pattern);
      expectEvenShaping(pattern);
    });

    it('do not depend on the numerical resolution', () => {
      const codes = (resolution: number) =>
        made(shape, resolution).pattern.operations.map(({ code }) => code);
      expect(codes(2)).toEqual(codes(1));
    });
  },
);

it('makes even rounds of any shape that a spiral can be made of', { timeout: 30_000 }, async () => {
  await fc.assert(
    fc.property(anySmallDesign, (shape) => {
      const [spiral, rounds] = [generate(shape), generate(inEvenRounds(shape))];
      expect(rounds.ok).toBe(spiral.ok);
      if (!rounds.ok || !spiral.ok) return;
      expect(rounds.pattern.start).toBe(spiral.pattern.start);
      expect(rounds.pattern.ringStitches).toBe(spiral.pattern.ringStitches);
      expectWorkable(rounds.pattern);
      expectFittingCounts(rounds.pattern);
      expectEvenShaping(rounds.pattern);
    }),
    { numRuns: 50 },
  );
});

it('works a tube of a single row as the ring that it is', () => {
  const { pattern } = made(cylinder(6, 1.2 * GAUGE.rowHeight));
  expect(pattern.operations).toEqual([]);
  expect(pattern.stitches).toHaveLength(pattern.ringStitches);
});

/** A flat disc that grows by a whole number of stitches in every row. */
const disc = (perRow: number, rows: number) => {
  const rowHeight = (perRow * GAUGE.stitchWidth) / (2 * Math.PI);
  return cone(90, rows * rowHeight, { gauge: { ...GAUGE, rowHeight } });
};

/** Middles of shaping, in turns, and how many turns one stitch takes there. */
const shapingOf = ({ operations, stitches: placed }: Pattern) =>
  operations.filter(isShaping).map(({ firstParent, consumes, live }) => ({
    turn: (placed[firstParent].turn + placed[firstParent + consumes - 1].turn) / 2,
    perStitch: 1 / live,
  }));

describe('shifting from round to round', () => {
  it.each([5, 6, 7, 8])('keeps a disc that grows by %d in one repeat a round', (perRow) => {
    const { pattern } = made(disc(perRow, 20));
    // The ring is doubled in the second round, and the last whole round begins to level off.
    const rounds = inRounds(pattern).slice(2, -2);
    expect(rounds).toHaveLength(17);
    const oneRepeat = new RegExp(
      `^(\\d* ?ST, )?((INC, )?\\[\\d* ?ST, INC\\] × ${perRow - 1}(, \\d* ?ST)?|\\[\\d* ?ST, INC\\] × ${perRow})$`,
    );
    for (const { instructions } of rounds) {
      expect(instructions.map((one) => formatInstruction(one, 'ST')).join(', ')).toMatch(oneRepeat);
    }
  });

  // By chance it would be up to 41 % of it, where a tip has a decrease in every second stitch.
  it.each(SHAPES.map((shape) => [shape.name, shape] as const))(
    'keeps shaping off that of the round below on %s',
    (_, shape) => {
      expect(stackedShare(made(shape).pattern) ?? 0).toBeLessThan(1 / 3);
    },
  );

  it('puts none above another where a round has as many as the one below, on any shape', async () => {
    const ROOM = 8;
    await fc.assert(
      fc.property(anySmallDesign, (shape) => {
        const generation = generate(inEvenRounds(shape));
        if (!generation.ok) return;
        const rounds = roundsOf(generation.pattern).slice(0, -1);
        const shaped = rounds.map((operations) => shapingOf({ ...generation.pattern, operations }));
        const isRoomy = (i: number) => shaped[i].length * ROOM <= rounds[i].length;
        shaped.forEach((above, i) => {
          const below = shaped[i - 1];
          if (above.length !== below?.length || !isRoomy(i) || !isRoomy(i - 1)) return;
          const stacked = above.filter(({ turn, perStitch }) =>
            below.some((other) => {
              const apart = Math.abs(turn - 1 - other.turn);
              return Math.min(apart, Math.abs(1 - apart)) <= perStitch;
            }),
          );
          expect(stacked).toEqual([]);
        });
      }),
      { numRuns: 50 },
    );
  });

  it.each([disc(6, 25), cone(90, 120), cone(45, 160)])('draws no lines on a cone, %#', (shape) => {
    const shaped = shapingOf(made(shape).pattern);
    const TOLERANCE = 0.75;
    // Continues a slant of up to three stitches a round that the two rounds below have as well.
    const isInLine = ({ turn, perStitch }: (typeof shaped)[number]) =>
      shaped.some((below) => {
        const slant = turn - 1 - below.turn;
        if (Math.abs(slant) > 3 * perStitch) return false;
        return shaped.some(
          (first) => Math.abs(below.turn - 1 - first.turn - slant) <= TOLERANCE * perStitch,
        );
      });
    // Lines straight up that skip every other round would show just as well.
    const isAboveNextButOne = ({ turn, perStitch }: (typeof shaped)[number]) =>
      shaped.some((other) => Math.abs(turn - 2 - other.turn) <= perStitch);
    for (const isDrawn of [isInLine, isAboveNextButOne]) {
      expect(shaped.filter(isDrawn).length / shaped.length).toBeLessThan(0.25);
    }
  });

  it('puts no more at the marker than elsewhere where only a few are needed', () => {
    const shaped = shapingOf(made(cone(12, 700)).pattern).filter(({ turn }) => turn > 15);
    const REACH = 1.5;
    const atMarker = shaped.filter(
      ({ turn, perStitch }) => Math.abs(turn - Math.round(turn)) <= REACH * perStitch,
    );
    const fair = shaped.reduce((sum, { perStitch }) => sum + 2 * REACH * perStitch, 0);
    expect(atMarker.length).toBeLessThan(2 * fair);
  });
});
