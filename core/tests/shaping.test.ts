import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { planShaping } from '../src/shaping.ts';
import { type Operation, STITCHES } from '../src/stitches.ts';

const OPERATIONS: readonly Operation[] = [STITCHES.hdc.plain, ...STITCHES.hdc.shaping];

/** `ideal[c]` is the ideal number of produced stitches once `c` are consumed. */
function run(ideal: readonly number[], growth = 0, minimumLive = Number.NEGATIVE_INFINITY) {
  const until = ideal.length - 1;
  let consumed = 0;
  let produced = Math.round(ideal[0]);
  const plan = planShaping(consumed, produced, until, {
    stitch: STITCHES.hdc,
    goal: (at) => ideal[at] - at,
    growth: () => growth,
    minimumLive,
    shapingCost: () => 0,
  });
  const live: number[] = [];
  const deviations = plan.map(({ consumes, produces }) => {
    consumed += consumes;
    produced += produces;
    live.push(produced - consumed);
    return Math.abs(produced - ideal[consumed]);
  });
  expect(consumed).toBe(until);
  return { codes: plan.map(({ code }) => code), live, largest: Math.max(...deviations) };
}

/** Smallest achievable value of the largest deviation, over every possible sequence. */
function optimum(ideal: readonly number[]): number {
  const best = ideal.map(() => new Map<number, number>());
  best[0].set(Math.round(ideal[0]), 0);
  best.forEach((states, consumed) => {
    for (const [produced, worst] of states) {
      for (const operation of OPERATIONS) {
        const next = best[consumed + operation.consumes];
        if (next === undefined) continue;
        const count = produced + operation.produces;
        const deviation = Math.abs(count - ideal[consumed + operation.consumes]);
        const value = Math.max(worst, deviation);
        if (value < (next.get(count) ?? Number.POSITIVE_INFINITY)) next.set(count, value);
      }
    }
  });
  return Math.min(...best[best.length - 1].values());
}

const idealFrom = (min: number, max: number) =>
  fc
    .tuple(
      fc.double({ min: 9.51, max: 10.49, noNaN: true }),
      fc.array(fc.double({ min, max, noNaN: true }), { minLength: 1, maxLength: 24 }),
    )
    .map(([start, ratios]) => {
      const ideal = [start];
      for (const ratio of ratios) ideal.push(ideal[ideal.length - 1] + ratio);
      return ideal;
    });

const RUNS = { numRuns: 2000 };

describe('half a stitch', () => {
  it('is kept while the edge only grows, by at most double', async () => {
    await fc.assert(
      fc.property(idealFrom(1, 2), (ideal) => {
        expect(run(ideal, 1).largest).toBeLessThanOrEqual(0.5 + 1e-9);
      }),
      RUNS,
    );
  });

  it('is possible while the edge only shrinks, by at most half, and then has a stitch to join', async () => {
    await fc.assert(
      fc.property(idealFrom(0.5, 1), (ideal) => {
        const last = ideal[ideal.length - 1];
        expect(optimum([...ideal, last + 1])).toBeLessThanOrEqual(0.5 + 1e-9);
      }),
      RUNS,
    );
  });

  it('is nearly kept while the edge only shrinks', async () => {
    await fc.assert(
      fc.property(idealFrom(0.5, 1), (ideal) => {
        const last = ideal[ideal.length - 1];
        expect(run([...ideal, last + 1, last + 2], -1).largest).toBeLessThanOrEqual(0.55);
      }),
      RUNS,
    );
  });

  it('can be impossible where shrinking ends the piece or jumps to growing', () => {
    expect(optimum([9.8, 10.4])).toBeGreaterThan(0.5);
    expect(optimum([9.9, 10.45, 12.45, 13.45])).toBeGreaterThan(0.5);
  });
});

it('finds the cheapest of all sequences', async () => {
  const growing = fc.constantFrom(-1, 0, 1);
  const anyPlan = fc
    .record({
      ring: fc.integer({ min: 4, max: 10 }),
      start: fc.double({ min: -4, max: 4, noNaN: true }),
      steps: fc.array(
        fc.record({
          change: fc.double({ min: -1, max: 1, noNaN: true }),
          growth: growing,
          crowding: fc.double({ min: 0, max: 6, noNaN: true }),
        }),
        { minLength: 1, maxLength: 9 },
      ),
    })
    .map(({ ring, start, steps }) => {
      const goals = [ring + start];
      for (const { change } of steps) goals.push(goals[goals.length - 1] + change);
      return { ring, goals, steps };
    });
  await fc.assert(
    fc.property(anyPlan, ({ ring, goals, steps }) => {
      const costOf = (plan: readonly Operation[]) => {
        let [step, live, cost] = [0, ring, 0];
        for (const { consumes, produces } of plan) {
          const change = produces - consumes;
          const before = (live - goals[step]) ** 2;
          if (change !== 0) {
            const { growth, crowding } = steps[step];
            cost += crowding + ((1 - change * growth) / 2) * 0.25 * ring;
          }
          step += consumes;
          live += change;
          const after = (live - goals[step]) ** 2;
          cost += consumes === 1 ? after : after + (before + after) / 2;
        }
        return cost;
      };
      const cheapest = (step: number, live: number, plan: Operation[]): number =>
        step === steps.length
          ? costOf(plan)
          : Math.min(
              ...OPERATIONS.filter(
                ({ consumes, produces }) =>
                  step + consumes <= steps.length && live + produces - consumes >= 3,
              ).map((operation) =>
                cheapest(
                  step + operation.consumes,
                  live + operation.produces - operation.consumes,
                  [...plan, operation],
                ),
              ),
            );
      const plan = planShaping(0, ring, steps.length, {
        stitch: STITCHES.hdc,
        goal: (at) => goals[at],
        growth: (at) => steps[at].growth,
        minimumLive: 3,
        shapingCost: (at) => steps[at].crowding,
      });
      expect(costOf(plan)).toBeCloseTo(cheapest(0, ring, []), 9);
    }),
    { numRuns: 300 },
  );
});

it('puts off shaping past a crowded place, even if two stitches are due there', () => {
  const plan = planShaping(0, 10, 6, {
    stitch: STITCHES.hdc,
    goal: (consumed) => Math.min(12, 10 + consumed),
    growth: () => 1,
    minimumLive: 3,
    shapingCost: (consumed) => (consumed < 2 ? 8 : 0),
  });
  expect(plan.map(({ code }) => code)).toEqual(['HDC', 'HDC', 'INC', 'INC', 'HDC', 'HDC']);
});

it('halves the edge with decreases alone', () => {
  const ideal = Array.from({ length: 13 }, (_, i) => 10 + i / 2);
  expect(run(ideal, -1).codes).toEqual(Array(6).fill('DEC'));
});

it('falls behind with the strongest operation where the edge would have to triple', () => {
  const ideal = Array.from({ length: 6 }, (_, i) => 10 + 3 * i);
  expect(run(ideal, 1).codes).toEqual(Array(5).fill('INC'));
});

describe('a stitch that is needed only for a while', () => {
  const bump = (length: number) =>
    Array.from({ length: 60 }, (_, i) => 20 + i + (i >= 20 && i < 20 + length ? 0.7 : 0));

  it('is left out if that is short', () => {
    expect(new Set(run(bump(3)).codes)).toEqual(new Set(['HDC']));
  });

  it('is added and taken back if that is long', () => {
    const { codes } = run(bump(30));
    expect(codes.filter((code) => code !== 'HDC')).toEqual(['INC', 'DEC']);
  });
});

it('never leaves fewer live stitches than allowed', () => {
  const ideal = Array.from({ length: 20 }, (_, i) => 5 + i / 2);
  expect(Math.min(...run(ideal, -1, 3).live)).toBe(3);
});
