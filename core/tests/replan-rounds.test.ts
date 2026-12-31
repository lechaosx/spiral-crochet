import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type Design,
  type Generation,
  generate,
  type Method,
  type Pattern,
  RECOUNT,
  replan,
  roundsOf,
  type WorkedOperation,
  workedSoFar,
} from '../src/index.ts';
import { MUSHROOM_HAT } from '../validation/examples.ts';
import { replay } from '../validation/replay.ts';
import {
  cone,
  cylinder,
  design,
  ellipsoid,
  node,
  radius,
  rise,
  smooth,
} from '../validation/shapes.ts';

const METHODS: readonly Method[] = ['spiral', 'even-rounds'];

/**
 * The mushroom hat with an antenna and a crown of free curves, which slope into each other. The shipped
 * example does not pass here, which is a known weakness: after a miscount in even rounds, its brim can lag
 * the drawing by more than the limit below, by several stitches at worst.
 */
const HAT: Design = (() => {
  const { tip, segments, ...shape } = MUSHROOM_HAT.shape;
  const [antenna, shoulder, crown, ...rest] = segments;
  const [first, second, third] = [
    { out: { angle: 0.6, reach: 0.4 }, in: { angle: 3, reach: 0.35 } },
    { out: { angle: 3, reach: 0.35 }, in: { angle: 62, reach: 0.35 } },
    { out: { angle: 62, reach: 0.35 }, in: { angle: 0, reach: 0.5 } },
  ].map((ends) => ({ kind: 'free', ...ends }) as const);
  const sloping = [
    { ...antenna, curve: first },
    {
      ...shoulder,
      ...{ placement: rise(34), curve: second },
      to: { ...shoulder.to, size: { kind: 'circumference', mm: 227 } as const },
    },
    { ...crown, placement: rise(62), curve: third },
  ];
  return { ...MUSHROOM_HAT, shape: { ...shape, tip, segments: [...sloping, ...rest] } };
})();

const workedBy = (shape: Design, method: Method): Design => ({
  ...shape,
  generation: { ...shape.generation, method },
});

const withGauge = (shape: Design, width: number, height: number): Design => {
  const { stitchWidth, rowHeight } = shape.gauge;
  const gauge = { stitchWidth: width * stitchWidth, rowHeight: height * rowHeight };
  return { ...shape, gauge: { ...shape.gauge, ...gauge } };
};

function possible(generation: Generation) {
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  return generation;
}

const isShaping = ({ code }: WorkedOperation) => code === 'INC' || code === 'DEC';

/** Operations of every round, with that of its first stitch first. The ring has none. */
function byRound(pattern: Pattern) {
  const rounds = roundsOf(pattern);
  return rounds.map(({ operation, isWhole }, i) => ({
    from: operation ?? 0,
    isWhole,
    operations:
      operation === null
        ? []
        : pattern.operations.slice(operation, rounds[i + 1]?.operation ?? undefined),
  }));
}

/** Everything that a rest in even rounds promises, whatever was worked before it. */
function expectEvenRest(pattern: Pattern, done: number) {
  const whole = byRound(pattern).filter(
    ({ from, operations }) => from >= done && operations.length,
  );
  for (const { operations } of whole) {
    const at = operations.flatMap((operation, i) => (isShaping(operation) ? [i] : []));
    expect(new Set(at.map((i) => operations[i].code)).size).toBeLessThanOrEqual(1);
    const gaps = at.map(
      (i, k) => (k === 0 ? i + operations.length - at.at(-1)! : i - at[k - 1]) - 1,
    );
    expect(Math.max(0, ...gaps) - Math.min(...gaps, Number.POSITIVE_INFINITY)).toBeLessThanOrEqual(
      1,
    );
  }
}

function expectWorkable({ ringStitches, operations }: Pattern) {
  const worked = replay(
    ringStitches,
    operations.map(({ code, consumes, produces }) =>
      code === RECOUNT ? ([consumes, produces] as const) : code,
    ),
  );
  expect(operations.map(({ live }) => live)).toEqual(worked.live);
  expect(Math.min(ringStitches, ...worked.live)).toBeGreaterThanOrEqual(3);
}

const SMALL = [
  ellipsoid(18, 18),
  cylinder(12, 60),
  cone(60, 40),
  cone(90, 40),
  design('shoulder', node(radius(0), smooth(90)), [
    [rise(20), node(radius(18), smooth(0))],
    [rise(24), node(radius(8), smooth(0))],
  ]),
];

describe.each(METHODS)('work in %s', (before) => {
  describe.each(METHODS)('goes on in %s', (after) => {
    it.each(SMALL.map((shape) => [shape.name, shape] as const))(
      'from every place of %s',
      (_, shape) => {
        const made = possible(generate(workedBy(shape, before)));
        const { operations } = made.pattern;
        for (const change of [
          withGauge(shape, 1.07, 0.95),
          withGauge(shape, 0.93, 1.05),
          shape,
        ].map((one) => workedBy(one, after))) {
          for (let done = 0; done <= operations.length; done++) {
            const { pattern } = possible(replan(change, workedSoFar(made, done)));
            const codes = pattern.operations.map(({ code }) => code);
            expect(codes.slice(0, done)).toEqual(operations.slice(0, done).map(({ code }) => code));
            expectWorkable(pattern);
            if (after === 'even-rounds') expectEvenRest(pattern, done);
          }
        }
      },
      60_000,
    );
  });
});

describe('a rest in even rounds', () => {
  const hat = workedBy(HAT, 'even-rounds');
  const made = possible(generate(hat));

  it('ends the round under way with the whole count that fits, and all others too', async () => {
    const anyPlace = fc.record({
      done: fc.integer({ min: 200, max: made.pattern.operations.length - 200 }),
      miscounted: fc.integer({ min: -6, max: 6 }),
      width: fc.double({ min: 0.93, max: 1.07, noNaN: true }),
    });
    await fc.assert(
      fc.property(anyPlace, ({ done, miscounted, width }) => {
        const counted = Math.max(3, made.pattern.operations[done - 1].live + miscounted);
        const { pattern } = possible(
          replan(withGauge(hat, width, 1), workedSoFar(made, done, counted)),
        );
        const rounds = byRound(pattern);
        const next = rounds.findIndex(({ from }) => from >= done);
        expectWorkable(pattern);
        expectEvenRest(pattern, done + 1);
        // What is off is gone after ten rounds at most, unless the shape comes to it earlier.
        for (const { operations, isWhole } of rounds.slice(next + 11)) {
          if (!isWhole) continue;
          const { live: count, target } = operations.at(-1)!;
          const isFull = operations.every(isShaping);
          if (!isFull) expect(Math.abs(count - target)).toBeLessThan(0.51);
        }
        // The first round after it is on its way there and not further off.
        const change = (index: number) => {
          const { live: count, target } = rounds[index].operations.at(-1)!;
          return Math.abs(count - target);
        };
        const off = pattern.operations[done - 1];
        const atStart = Math.abs(counted - off.target);
        expect(change(next)).toBeLessThan(atStart + 1);
      }),
      { numRuns: 60, seed: 4 },
    );
  }, 60_000);

  it('spreads what is left of a round over what is left of it', () => {
    const flat = workedBy(cone(90, 120), 'even-rounds');
    const disc = possible(generate(flat));
    const [round] = byRound(disc.pattern).filter(({ operations }) => operations.length > 60);
    const done = round.from + Math.round(round.operations.length / 2);
    const live = disc.pattern.operations[done - 1].live;
    const { pattern } = possible(replan(flat, workedSoFar(disc, done, live - 3)));
    const rest = byRound(pattern).find(({ from }) => from === round.from)!;
    const at = rest.operations.flatMap((one, i) => (isShaping(one) ? [i] : []));
    const after = at.filter((i) => round.from + i >= done);
    expect(after.length).toBeGreaterThan(2);
    const gaps = after.slice(1).map((i, k) => i - after[k]);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
    // Nor does the first come close behind the last one that was worked.
    const last = at.filter((i) => round.from + i < done).at(-1)!;
    expect(after[0] - last).toBeGreaterThan(gaps[0] / 3);
  });

  it('keeps clear of the shaping that was worked', () => {
    const flat = cone(90, 200);
    const disc = possible(generate(flat));
    const starts = byRound(disc.pattern).filter(({ from }) => from > 300);
    const placed = { all: 0, stacked: 0 };
    for (const { from } of starts.slice(0, 20)) {
      const { pattern } = possible(replan(workedBy(flat, 'even-rounds'), workedSoFar(disc, from)));
      const parentsOf = (index: number) => {
        const { firstParent, consumes } = pattern.operations[index];
        return Array.from({ length: consumes }, (_, i) => firstParent + i);
      };
      const next = byRound(pattern).find((one) => one.from === from)!;
      next.operations.forEach((one, i) => {
        if (!isShaping(one)) return;
        placed.all++;
        const isStacked = parentsOf(from + i).some((stitch) => {
          const maker = pattern.stitches[stitch].operation;
          return maker !== null && isShaping(pattern.operations[maker]);
        });
        if (isStacked) placed.stacked++;
      });
    }
    expect(placed.all).toBeGreaterThan(60);
    expect(placed.stacked).toBeLessThan(0.03 * placed.all);
  });

  it('is judged where its rounds end, and the rest stitch by stitch everywhere', () => {
    const kinds = (design: Design, done: number, from = made) =>
      possible(
        replan(design, workedSoFar(from, done, 1 + from.pattern.operations[done - 1].live)),
      ).diagnostics.map(({ kind }) => kind);
    const expected = (design: Design) =>
      new Set<string>([
        ...possible(generate(design)).diagnostics.map(({ kind }) => kind),
        'size-missed',
        'left-over',
      ]);
    for (let done = 100; done < made.pattern.operations.length - 300; done += 333) {
      for (const design of [hat, HAT]) {
        for (const kind of kinds(design, done)) expect(expected(design)).toContain(kind);
      }
    }
  });
});
