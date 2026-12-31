import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type Design,
  formatInstruction,
  type Gauge,
  generate,
  type LearnedGauge,
  parseDesign,
  RECOUNT,
  replan,
  reviewPlan,
  roundCounts,
  rowAt,
  toInstructions,
  type Worked,
  workedSoFar,
} from '../src/index.ts';
import { MUSHROOM_HAT as HAT } from '../validation/examples.ts';
import { columnFrom, replay } from '../validation/replay.ts';
import {
  crown,
  cylinder,
  design,
  ellipsoid,
  node,
  radius,
  rise,
  SHAPES,
  shiftedTube,
} from '../validation/shapes.ts';

function made(shape: Design) {
  const generation = generate(shape);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  return generation;
}

type Made = ReturnType<typeof made>;

function planned(shape: Design, worked: Worked) {
  const resumed = replan(shape, worked);
  if (!resumed.ok) throw new Error(JSON.stringify(resumed.diagnostics));
  return resumed;
}

const withGauge = (shape: Design, width: number, height: number): Design => {
  const { stitchWidth, rowHeight } = shape.gauge;
  const gauge = { stitchWidth: width * stitchWidth, rowHeight: height * rowHeight };
  return { ...shape, gauge: { ...shape.gauge, ...gauge } };
};

interface Change {
  readonly width?: number;
  readonly height?: number;
  readonly miscounted?: number;
}

/** Works a share of a pattern and plans the rest, with another gauge or number of live stitches. */
function resume(shape: Design, share: number, change: Change = {}) {
  const { width = 1, height = 1, miscounted = 0 } = change;
  const before = made(shape);
  const { operations, ringStitches } = before.pattern;
  const done = Math.round(operations.length * share);
  const live = operations[done - 1]?.live ?? ringStitches;
  const target = withGauge(shape, width, height);
  const worked = workedSoFar(before, done, Math.max(3, live + miscounted));
  return { before, done, target, resumed: planned(target, worked) };
}

/** The part of the hat's pattern that is worked at the end of a round. */
const shareAt = (round: number) =>
  made(HAT).pattern.stitches.findIndex(({ turn }) => turn >= round) /
  made(HAT).pattern.stitches.length;

const stepsOf = ({ operations }: Made['pattern']) =>
  operations.map(({ code, consumes, produces }) =>
    code === RECOUNT ? ([consumes, produces] as const) : code,
  );

/** Live stitches after each round and rounds in all, by a stitch marker and the instructions alone. */
function byMarker({ pattern }: Made) {
  const worked = replay(pattern.ringStitches, stepsOf(pattern));
  const passes = columnFrom(worked, 0);
  const end = worked.consumed[worked.consumed.length - 1];
  const live = passes
    .filter((boundary) => boundary <= end)
    .map((boundary, row) =>
      row === 0
        ? pattern.ringStitches
        : worked.live[worked.consumed.findIndex((consumed) => consumed >= boundary)],
    );
  const last = passes.findLastIndex((boundary) => boundary <= end);
  const turns = last + (end - passes[last]) / ((passes[last + 1] ?? end + 1) - passes[last]);
  return { live, rows: turns + 0.5 };
}

describe('planning the rest of a piece', () => {
  const anyPiece = fc.record({
    shape: fc.constantFrom(...SHAPES.filter(({ name }) => !/horn|waving|750/.test(name)), HAT),
    share: fc.double({ min: 0, max: 1, noNaN: true }),
    width: fc.double({ min: 0.8, max: 1.25, noNaN: true }),
    height: fc.double({ min: 0.8, max: 1.25, noNaN: true }),
    miscounted: fc.integer({ min: -4, max: 6 }),
  });

  it('keeps what is worked and gives instructions that can be followed', async () => {
    await fc.assert(
      fc.property(anyPiece, ({ shape, share, ...change }) => {
        const { before, done, resumed } = resume(shape, share, change);
        const { operations, stitches, ringStitches } = resumed.pattern;
        const withoutTarget = (pattern: Made['pattern']) =>
          pattern.operations.slice(0, done).map(({ target: _, ...operation }) => operation);
        expect(withoutTarget(resumed.pattern)).toEqual(withoutTarget(before.pattern));
        const replayed = replay(ringStitches, stepsOf(resumed.pattern));
        expect(operations.map(({ live }) => live)).toEqual(replayed.live);
        expect(Math.min(...replayed.live)).toBeGreaterThanOrEqual(3);
        const positions = stitches.flatMap(({ intended, approximated }) => [
          ...Object.values(intended),
          ...Object.values(approximated),
        ]);
        expect(positions.every(Number.isFinite)).toBe(true);
      }),
      { numRuns: 60, seed: 1 },
    );
  }, 60_000);

  it('goes on from any plan, however often it was changed', async () => {
    const stops = fc.array(anyPiece, { minLength: 2, maxLength: 5 });
    const uneven = SHAPES.filter(({ name }) => /elliptical|pyramid|bent|shifted 40/.test(name));
    const chained = [HAT, ellipsoid(60, 60), crown(100), ...uneven];
    await fc.assert(
      fc.property(fc.constantFrom(...chained), stops, (shape, pieces) => {
        let current = made(shape);
        let done = 0;
        for (const { share, width, height, miscounted } of pieces) {
          const { operations, ringStitches } = current.pattern;
          done += Math.round((operations.length - done) * (0.5 + share / 2));
          const live = operations[done - 1]?.live ?? ringStitches;
          const worked = workedSoFar(current, done, Math.max(3, live + miscounted));
          const saved: Worked = JSON.parse(JSON.stringify(worked));
          const next = planned(withGauge(shape, width, height), saved);
          const { turns, distances } = next.path;
          expect(turns.every((turn, i) => i === 0 || turn > turns[i - 1])).toBe(true);
          expect(distances.every((mm, i) => i === 0 || mm >= distances[i - 1])).toBe(true);
          expect(stepsOf(next.pattern).slice(0, done)).toEqual(
            stepsOf(current.pattern).slice(0, done),
          );
          current = next;
        }
      }),
      { numRuns: 25, seed: 2 },
    );
  }, 60_000);

  it('goes on from a changed plan after a decrease that spans two rounds', () => {
    const bent = SHAPES.find(({ name }) => name === 'bent tube')!;
    const { resumed } = resume(bent, 0, { miscounted: 3 });
    const { pattern } = planned(bent, workedSoFar(resumed, 390));
    expect(pattern.stitches.every(({ approximated: { x } }) => Number.isFinite(x))).toBe(true);
  });

  it.each([0, 0.3, 0.77, 0.995, 1])(
    'changes nothing if nothing has changed, after %d of it',
    (share) => {
      const { before, resumed } = resume(HAT, share);
      expect(resumed.pattern).toEqual(before.pattern);
      expect(resumed.diagnostics).toEqual(before.diagnostics);
    },
  );
});

describe('a gauge that has changed', () => {
  const tube = design('tube', node(radius(40)), [[rise(300), node(radius(40))]]);

  it.each([
    [0.94, 1.06],
    [1.06, 0.94],
    [1.1, 1],
  ])('changes the counts and keeps the sizes, width x %d, height x %d', (width, height) => {
    for (const round of [30, 60, 68, 71]) {
      const { resumed, target } = resume(HAT, shareAt(round), { width, height });
      const { pattern, surface } = resumed;
      if (round <= 60) {
        // The opening is straight between these nodes.
        const [, , , from, to] = surface.nodeDistances;
        for (const { firstParent, live } of pattern.operations) {
          const { distance } = pattern.stitches[firstParent + Math.floor(live / 2)];
          if (distance < from || distance > to) continue;
          expect(Math.abs(live - 516 / target.gauge.stitchWidth)).toBeLessThan(1.5);
        }
      }
      const { fullness, radius: edge } = rowAt(surface, surface.length).value;
      const fitting = (2 * Math.PI * edge * (1 + fullness)) / target.gauge.stitchWidth;
      expect(Math.abs((pattern.operations.at(-1)?.live ?? 0) - fitting)).toBeLessThan(1.5);
    }
  });

  it.each([0.9, 1.1])('gives the length of the shape where it can, height x %d', (height) => {
    for (const [shape, length] of [
      [tube, 300],
      [HAT, 499.64],
    ] as const) {
      const { resumed, target } = resume(shape, 0.05, { height });
      expect(Math.abs(byMarker(resumed).rows * target.gauge.rowHeight - length)).toBeLessThan(2);
      expect(resumed.diagnostics.map(({ kind }) => kind)).not.toContain('left-over');
    }
  });

  it('says how much too long the piece gets where it cannot', () => {
    const { resumed, target } = resume(HAT, shareAt(74), { height: 1.1 });
    const [found] = resumed.diagnostics.filter((one) => one.kind === 'left-over');
    expect(found.lengthMm).toBeGreaterThan(20);
    expect(found.lengthMm).toBeLessThan(74 * 0.1 * HAT.gauge.rowHeight);
    const length = byMarker(resumed).rows * target.gauge.rowHeight;
    expect(Math.abs(length - 499.64 - found.lengthMm)).toBeLessThan(2);
    expect(found.stitches).toBe(0);
  });

  it('leaves a flat brim as wide as it is drawn, however long the wall got', () => {
    const hat = design('flat hat', node(radius(40)), [
      [rise(60), node(radius(40))],
      [rise(0), node(radius(90))],
    ]);
    const { resumed, target } = resume(hat, 0.45, { height: 1.2 });
    const { turns, distances } = resumed.path;
    const inBrim = distances.findIndex((distance) => distance > 60 + 1e-6);
    const [from, to] = [inBrim, distances.length - 1];
    const rows = (turns[to] - turns[from]) * target.gauge.rowHeight;
    expect(rows).toBeCloseTo(distances[to] - distances[from], 6);
  });

  it('makes a sphere rounder than it would have been', () => {
    const { before, done, resumed, target } = resume(ellipsoid(60, 60), 0.5, { height: 0.94 });
    const { rowHeight, stitchWidth } = target.gauge;
    const from = roundCounts(before, done).at(-1)!.round;
    const largestError = (generation: Made) =>
      byMarker(generation).live.reduce((largest, live, row) => {
        const height = (row + 1) * rowHeight;
        if (row < from || height > 60 * Math.PI - rowHeight) return largest;
        const fitting = (2 * Math.PI * 60 * Math.sin(height / 60)) / stitchWidth;
        return Math.max(largest, Math.abs(live - fitting));
      }, 0);
    expect(largestError(resumed)).toBeLessThan(largestError(before) / 2);
  });
});

describe('a wrong number of live stitches', () => {
  const tube = cylinder(60, 300);

  it.each([6, -6])('goes gradually: %d', (miscounted) => {
    const { resumed, done } = resume(tube, 0.4, { miscounted });
    const { operations } = resumed.pattern;
    const shaped = operations.slice(done + 1).filter(({ code }) => code !== 'PLAIN');
    expect(shaped.map(({ code }) => code)).toEqual(Array(6).fill(miscounted > 0 ? 'DEC' : 'INC'));
    const apart = shaped.slice(1).map((s, i) => s.firstParent - shaped[i].firstParent);
    expect(Math.min(...apart)).toBeGreaterThan(20);
    expect(operations.at(-1)?.live).toBe(60);
  });

  it('is never shaped away in a crowd, wherever it is found', async () => {
    const shapes = [HAT, tube, crown(100), ellipsoid(60, 60), ellipsoid(80, 35)];
    const somewhere = fc.oneof(
      fc.double({ min: 0.2, max: 1, noNaN: true }),
      fc.double({ min: 0.93, max: 1, noNaN: true }),
      fc.constant(shareAt(71.2)),
    );
    const property = fc.property(
      fc.constantFrom(...shapes),
      somewhere,
      fc.integer({ min: -8, max: 8 }),
      (shape, share, miscounted) => {
        const { resumed, done } = resume(shape, share, { miscounted });
        const { stitchWidth, rowHeight } = shape.gauge;
        const { operations, stitches } = resumed.pattern;
        const edges = operations
          .slice(done + 1)
          .map(({ firstParent, live, produces, consumes }) => ({
            turn: stitches[firstParent].turn,
            change: produces - consumes,
            live,
          }));
        const fitting = (turn: number) => {
          const end = resumed.path.turns.at(-1)!;
          const rows = Math.min(end, turn + 0.5) + 0.5;
          const { radius: size, fullness } = rowAt(resumed.surface, rows * rowHeight).value;
          return Math.max(3, (2 * Math.PI * size * (1 + fullness)) / stitchWidth);
        };
        // Added to what the shape asks for, a fifth of what lies flat, and what whole stitches and
        // staggering may put off.
        const allowed = (0.2 * 2 * Math.PI * rowHeight) / stitchWidth;
        edges.forEach(({ turn, live, change }, i) => {
          let j = i;
          while (j + 1 < edges.length && edges[j + 1].turn <= turn + 0.25) j++;
          const changed = edges[j].live - live + change;
          const asked = fitting(edges[j].turn) - fitting(turn);
          expect(Math.abs(changed - asked)).toBeLessThan(allowed * 0.25 + 2);
        });
        // What is not worked out by the end is said.
        const { live, target } = operations[operations.length - 1];
        const found = resumed.diagnostics.find((one) => one.kind === 'left-over');
        if (Math.abs(live - target) > 1.5) expect(found?.stitches).toBeCloseTo(live - target, 6);
        else expect(found).toBeUndefined();
      },
    );
    await fc.assert(property, { numRuns: 120, seed: 3 });
  }, 60_000);

  it('is kept if the shape grows to it soon', () => {
    const { resumed, done } = resume(HAT, shareAt(40), { miscounted: 1 });
    const codes = resumed.pattern.operations.slice(done).map(({ code }) => code);
    expect(codes).not.toContain('DEC');
  });

  it.each([
    ['6 stitches too many', { miscounted: 6 }, 6],
    ['6 stitches too few', { miscounted: -6 }, -6],
    ['stitches 6 % wider', { width: 1.06 }, 6],
    ['stitches 6 % narrower', { width: 0.94 }, -6],
  ])('names the sizes that come too soon to be met: %s', (_, change, off) => {
    const missed = (round: number) =>
      resume(HAT, shareAt(round), change).resumed.diagnostics.flatMap((one) =>
        one.kind === 'size-missed' ? [one] : [],
      );
    // The opening is straight from node 3 to node 4, two rounds on.
    const [begins, ends] = missed(70.5);
    expect([begins.node, ends.node]).toEqual([3, 4]);
    expect(begins.circumferenceMm * Math.sign(off)).toBeGreaterThan(20);
    expect(begins.circumferenceMm * Math.sign(off)).toBeLessThan(33);
    expect(Math.abs(ends.circumferenceMm)).toBeGreaterThan(1.5 * HAT.gauge.stitchWidth);
    expect(Math.abs(ends.circumferenceMm)).toBeLessThan(Math.abs(begins.circumferenceMm));
    expect(missed(40)).toEqual([]);
  });

  it('is part of the instructions', () => {
    const { resumed } = resume(tube, 0.5, { miscounted: -2 });
    expect(toInstructions(resumed.pattern).map((one) => formatInstruction(one, 'ST'))).toContain(
      'Counted: 58 live stitches',
    );
  });

  it('can be found right after the ring', () => {
    const { resumed } = resume(shiftedTube(24, 40, 300), 0, { miscounted: 1 });
    expect(resumed.pattern.operations[0]).toMatchObject({ code: RECOUNT, live: 25 });
  });
});

it.each([
  ['an unknown stitch', { steps: [{ code: 'DC', times: 1 }] }, 0],
  [
    'no stitches left',
    {
      steps: [
        { code: 'PLAIN', times: 3 },
        { code: 'DEC', times: 40 },
      ],
    },
    1,
  ],
  ['an impossible count', { steps: [{ liveStitches: Number.NaN }] }, 0],
  ['no record of its place', { path: { turns: [], distances: [] } }, null],
])('refuses work with %s', (_, change, step) => {
  const worked = workedSoFar(made(HAT), 0);
  expect(replan(HAT, { ...worked, ...change })).toEqual({
    ok: false,
    diagnostics: [{ kind: 'invalid-work', step }],
  });
});

describe('a review of the plan', () => {
  const learned = (width: number, height: number, uncertainty: number): LearnedGauge => {
    const of = (mm: number, factor: number) => ({ mm: factor * mm, sd: uncertainty * mm });
    const { stitchWidth, rowHeight, thickness }: Gauge = HAT.gauge;
    return {
      stitchWidth: of(stitchWidth, width),
      rowHeight: of(rowHeight, height),
      thickness: of(thickness, 1),
      betweenPieces: 0.03,
      betweenEdges: 0.03,
    };
  };
  const generation = made(HAT);
  const review = (gauge: LearnedGauge, operations = 1000) =>
    reviewPlan(HAT, generation, operations, gauge);

  it('keeps it while the measurements leave open whether it is off', () => {
    expect(review(learned(1.03, 0.97, 0.02)).isWorthReplanning).toBe(false);
    expect(review(learned(1.03, 1, 0.01)).isWorthReplanning).toBe(true);
    expect(review(learned(1, 0.97, 0.01)).isWorthReplanning).toBe(true);
  });

  it('keeps it if less than a stitch and a row are at stake', () => {
    expect(review(learned(1.004, 1.004, 0.0001)).isWorthReplanning).toBe(false);
  });

  it('gives the sizes it is about', () => {
    const { circumference, length } = review(learned(1.03, 0.97, 0.02));
    expect(circumference.plannedMm).toBeCloseTo(162 * 5.16, 6);
    expect(circumference.expected.mm).toBeCloseTo(1.03 * 162 * 5.16, 6);
    expect(length.plannedMm).toBeCloseTo(499.64, 1);
  });

  it('has nothing to change on a finished piece', () => {
    const all = generation.pattern.operations.length;
    expect(review(learned(1.1, 1.1, 0.001), all).isWorthReplanning).toBe(false);
  });
});

it('plans for a design that was changed after it was saved', () => {
  const worked = workedSoFar(made(HAT), 2000);
  const parsed = parseDesign(JSON.parse(JSON.stringify(withGauge(HAT, 1.05, 1))));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  expect(roundCounts(planned(parsed.design, worked)).at(-1)?.stitches).toBe(154);
});

it('goes on from the start that a piece has, whatever the gauge makes of its opening', () => {
  const tube = design('tube', node(radius(6.2)), [[rise(200), node(radius(20))]]);
  const worked = workedSoFar(made(tube), 60);
  const taller = withGauge(tube, 1, 1.1);
  expect([worked.start, made(taller).pattern.start]).toEqual(['chain', 'magic-ring']);
  const { pattern } = planned(taller, worked);
  expect(pattern.start).toBe('chain');
  expect(toInstructions(pattern)[0]).toEqual({ kind: 'chain', count: worked.ringStitches });
});
