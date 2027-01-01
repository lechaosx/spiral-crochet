import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Design, SideCurve } from '../src/design.ts';
import {
  type Join,
  type JoinObstacle,
  joinObstacle,
  type MeridianPoint,
  type SketchedSegment,
  sampleCurve,
  sketchShape,
} from '../src/index.ts';
import { cylinder, radius as toCircumference } from '../validation/shapes.ts';

interface Side {
  readonly curve: SideCurve;
  readonly rise: number;
  readonly radius: number;
  /** How it meets the next one. */
  readonly join?: Join;
  readonly isLocked?: boolean;
}

const STRAIGHT: SideCurve = { kind: 'straight' };
const FREE: SideCurve = { kind: 'free', out: null, in: null };
const OVAL: SideCurve = { kind: 'oval', bulges: 'outward' };
const round = (bend: number): SideCurve => ({ kind: 'round', bend });

function shapeOf(start: number, sides: readonly Side[]): Design['shape'] {
  const [tip] = [cylinder(12, 100).shape.tip];
  return {
    tip: { ...tip, circumferenceMm: toCircumference(start) },
    segments: sides.map(({ curve, rise, radius, join = 'corner', isLocked }) => ({
      name: null,
      placement: isLocked
        ? { kind: 'fabricLength', mm: Math.abs(rise) + 100, direction: 'forward' }
        : { kind: 'rise', mm: rise },
      curve,
      to: { ...tip, circumferenceMm: toCircumference(radius), join },
    })),
  };
}

const between = (min: number, max: number) =>
  fc.integer({ min: 0, max: 1000 }).map((part) => min + ((max - min) * part) / 1000);
const handle = fc.record({ angle: between(-90, 90), reach: between(0.15, 0.8) });
const anyCurve: fc.Arbitrary<SideCurve> = fc.oneof(
  fc.constant(STRAIGHT),
  between(-60, 60).map(round),
  fc.constantFrom('outward', 'inward').map((bulges) => ({ kind: 'oval', bulges }) as const),
  fc.record({ kind: fc.constant('free'), out: fc.option(handle), in: fc.option(handle) }),
);
const anySide: fc.Arbitrary<Side> = fc.record({
  curve: anyCurve,
  rise: between(-40, 100),
  radius: between(20, 120),
  join: fc.constantFrom('corner', 'smooth', 'extra-smooth'),
  isLocked: fc.boolean(),
});
const anyShape = fc
  .tuple(between(20, 120), fc.array(anySide, { minLength: 1, maxLength: 5 }))
  .map(([start, sides]) => shapeOf(start, sides));

const apart = (a: MeridianPoint, b: MeridianPoint) => Math.hypot(a.r - b.r, a.z - b.z);

/** Direction and curvature at an end of a side, from how its points move along. */
function measureEnd({ curve }: SketchedSegment, end: 'start' | 'end') {
  const step = end === 'start' ? 1e-4 : -1e-4;
  const [at, next, further] = [0, 1, 2].map((i) =>
    sampleCurve(curve, (end === 'start' ? 0 : 1) + i * step),
  );
  const change = (key: 'dr' | 'dz') => (4 * next[key] - 3 * at[key] - further[key]) / (2 * step);
  const { dr, dz } = at;
  return {
    direction: Math.atan2(dr, dz),
    curvature: (dr * change('dz') - dz * change('dr')) / Math.hypot(dr, dz) ** 3,
  };
}

const RANK = { corner: 0, smooth: 1, 'extra-smooth': 2 } as const;

describe('sides', () => {
  it('are drawn as what they are, whatever they are joined to', async () => {
    await fc.assert(
      fc.property(anyShape, (shape) => {
        const sketch = sketchShape({ shape });
        shape.segments.forEach(({ curve: { kind } }, i) => {
          const { curve } = sketch[i];
          const at = (u: number) => sampleCurve(curve, u);
          const [a, d] = [at(0), at(1)];
          const chord = apart(a, d);
          const inside = [0.1, 0.25, 0.5, 0.75, 0.9].map(at);
          const cross = (p: MeridianPoint, q: MeridianPoint) => p.r * q.z - p.z * q.r;
          const from = (o: MeridianPoint, p: MeridianPoint) => ({ r: p.r - o.r, z: p.z - o.z });
          if (kind === 'straight') {
            for (const p of inside) {
              expect(Math.abs(cross(from(a, p), from(a, d))) / chord).toBeLessThan(1e-6);
            }
          }
          if (kind === 'round') {
            // All see the line between the nodes under one angle, as points of a circle do.
            const middle = at(0.5);
            const height = cross(from(a, d), from(a, middle)) / chord;
            const bow = Math.abs(height);
            const radius = (chord ** 2 / 4 + bow ** 2) / (2 * bow);
            if (radius > 1e6) return;
            const centre = {
              r: (a.r + d.r) / 2 + ((middle.r - (a.r + d.r) / 2) * (bow - radius)) / bow,
              z: (a.z + d.z) / 2 + ((middle.z - (a.z + d.z) / 2) * (bow - radius)) / bow,
            };
            for (const p of inside) expect(apart(p, centre) / radius).toBeCloseTo(1, 2);
          }
          if (
            kind === 'oval' &&
            Math.min(Math.abs(d.r - a.r), Math.abs(d.z - a.z)) > 0.06 * chord
          ) {
            // In the axes given by its ends, a quarter of an ellipse is one of the unit circle.
            const [leave, arrive] = [at(0), at(1)].map(({ dr, dz }) => ({ r: dr, z: dz }));
            const reach = cross(from(a, d), arrive) / cross(leave, arrive);
            const crossing = { r: a.r + reach * leave.r, z: a.z + reach * leave.z };
            const centre = { r: a.r + d.r - crossing.r, z: a.z + d.z - crossing.z };
            const [u, v] = [from(centre, a), from(centre, d)];
            for (const p of inside) {
              const w = from(centre, p);
              const [x, y] = [cross(w, v) / cross(u, v), cross(u, w) / cross(u, v)];
              expect(Math.hypot(x, y)).toBeCloseTo(1, 2);
            }
          }
        });
      }),
      { numRuns: 300 },
    );
  });
});

describe('joins', () => {
  it('have one direction where they are smooth, and one curvature where extra smooth', async () => {
    const seen = { corner: 0, smooth: 0, 'extra-smooth': 0 };
    await fc.assert(
      fc.property(anyShape, (shape) => {
        const sketch = sketchShape({ shape });
        sketch.slice(0, -1).forEach((side, i) => {
          seen[side.join]++;
          const [before, after] = [measureEnd(side, 'end'), measureEnd(sketch[i + 1], 'start')];
          const size = Math.min(side.fabricMm, sketch[i + 1].fabricMm);
          const turned = Math.abs(Math.sin((after.direction - before.direction) / 2));
          if (side.join !== 'corner') expect(turned).toBeLessThan(1e-3);
          if (side.join === 'extra-smooth') {
            const largest = Math.max(1, size * Math.abs(before.curvature));
            const difference = Math.abs(after.curvature - before.curvature) * size;
            expect(difference / largest).toBeLessThan(0.01);
          }
        });
      }),
      { numRuns: 500 },
    );
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(50);
  });

  it('are always as asked at a free side, and never more than asked', async () => {
    await fc.assert(
      fc.property(anyShape, (shape) => {
        const sketch = sketchShape({ shape });
        shape.segments.slice(0, -1).forEach(({ curve, to: { join } }, i) => {
          const drawn = sketch[i].join;
          expect(RANK[drawn]).toBeLessThanOrEqual(RANK[join]);
          const { placement, curve: next } = shape.segments[i + 1];
          const isOpen = shape.segments[i].placement.kind === 'rise' && placement.kind === 'rise';
          if (isOpen && [curve.kind, next.kind].includes('free')) expect(drawn).toBe(join);
        });
      }),
      { numRuns: 300 },
    );
  });

  it('come back once the sides can make them again', () => {
    const tilted = (radius: number) =>
      shapeOf(0, [
        { curve: OVAL, rise: 85, radius: 85, join: 'smooth' },
        { curve: STRAIGHT, rise: 80, radius },
      ]);
    const drawn = (radius: number) => sketchShape({ shape: tilted(radius) })[0].join;
    expect([85, 60, 110, 300, 85].map(drawn)).toEqual([
      'smooth',
      'smooth',
      'smooth',
      'corner',
      'smooth',
    ]);
  });
});

describe('moving a node', () => {
  type Shape = Design['shape'];
  const shifted = fc.record({ x: between(-20, 20), fullness: between(0, 0.5) });
  const isPlaced = (sides: readonly Side[]) => sides.map((side) => ({ ...side, isLocked: false }));
  const anyMove = fc
    .record({
      start: between(20, 120),
      sides: fc.array(anySide, { minLength: 2, maxLength: 5 }).map(isPlaced),
      shifts: fc.array(shifted, { minLength: 6, maxLength: 6 }),
      place: fc.nat(),
      direction: between(0, 2 * Math.PI),
    })
    .map(({ start, sides, shifts, place, direction }) => {
      const { tip, segments } = shapeOf(start, sides);
      const withShift = (node: typeof tip, i: number) => {
        const { x, fullness } = shifts[i];
        return { ...node, offset: { x, y: 0 }, fullness };
      };
      const at = place % (segments.length + 1);
      /** The shape with one node moved by a distance, and all others in place. */
      return (mm: number): Shape => {
        const [outward, along] = [mm * Math.sin(direction), mm * Math.cos(direction)];
        const moved = (node: typeof tip, i: number) => {
          const wider = i === at ? toCircumference(outward) : 0;
          const circumferenceMm = Math.max(0, node.circumferenceMm + wider);
          return { ...withShift(node, i), circumferenceMm };
        };
        return {
          tip: moved(tip, 0),
          segments: segments.map((segment, i) => {
            const by = i === at - 1 ? along : i === at ? -along : 0;
            const { kind, mm: rise } = segment.placement;
            if (kind !== 'rise') throw new Error(kind);
            return { ...segment, placement: { kind, mm: rise + by }, to: moved(segment.to, i + 1) };
          }),
        };
      };
    });

  /** Points spread evenly along every side, with what else is drawn there. */
  const drawn = (shape: Shape): readonly number[][] =>
    sketchShape({ shape }).flatMap(({ rows }) => {
      const steps = rows
        .slice(1)
        .map((row, i) => Math.hypot(row.radius - rows[i].radius, row.z - rows[i].z));
      const total = steps.reduce((sum, step) => sum + step, 0);
      let [i, before] = [0, 0];
      return [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1].map((share) => {
        while (i < steps.length - 1 && before + steps[i] < share * total) before += steps[i++];
        const part = (share * total - before) / (steps[i] || 1);
        const mix = (from: number, to: number) => from + part * (to - from);
        const [a, b] = [rows[i], rows[i + 1]];
        const fullness = 100 * mix(a.fullness, b.fullness);
        return [mix(a.radius, b.radius), mix(a.z, b.z), mix(a.x, b.x), fullness];
      });
    });
  const change = (a: readonly number[][], b: readonly number[][]) =>
    Math.max(...a.map((point, i) => Math.hypot(...point.map((value, k) => value - b[i][k]))));

  /** The least distance between two neighbouring nodes. */
  const closest = (shape: Shape) =>
    Math.min(
      ...sketchShape({ shape }).map(({ curve }) => apart(curve[0], curve[curve.length - 1])),
    );

  it('changes the drawing gradually, whatever the sides are and however they are joined', async () => {
    await fc.assert(
      fc.property(anyMove, (moved) => {
        const at = (mm: number) => ({ mm, drawing: drawn(moved(mm)) });
        const places = Array.from({ length: 41 }, (_, i) => at(i));
        // Nodes that meet in one place have no direction between them.
        fc.pre(places.every(({ mm }) => closest(moved(mm)) > 5));
        const steps = places.slice(1).map((to, i) => ({ from: places[i], to }));
        const size = ({ from, to }: (typeof steps)[number]) => change(from.drawing, to.drawing);
        const larger = (a: (typeof steps)[number], b: (typeof steps)[number]) =>
          size(b) > size(a) ? b : a;
        // Closing in on the fastest change, a jump stays as large as it is.
        let step = steps.reduce(larger);
        while (step.to.mm - step.from.mm > 1e-6) {
          const middle = at((step.from.mm + step.to.mm) / 2);
          step = larger({ from: step.from, to: middle }, { from: middle, to: step.to });
        }
        // Less than a thousand times as far as the node, however near a side is to turning over.
        expect(size(step) / (step.to.mm - step.from.mm)).toBeLessThan(1000);
      }),
      { numRuns: 100, endOnFailure: true },
    );
  });

  it('leaves an arc or an oval at its limit while a corner opens', () => {
    // The wall leans in, further than either can follow.
    for (const curve of [round(45), OVAL]) {
      const corners = Array.from({ length: 8 }, (_, i) => 10 * i).map((lean) => {
        const radians = (lean * Math.PI) / 180;
        const [dome, wall] = sketchShape({
          shape: shapeOf(0, [
            { curve, rise: 90, radius: 90, join: 'smooth' },
            { curve: STRAIGHT, rise: 80 * Math.cos(radians), radius: 90 - 80 * Math.sin(radians) },
          ]),
        });
        const opened =
          ((measureEnd(dome, 'end').direction - measureEnd(wall, 'start').direction) * 180) /
          Math.PI;
        return Math.round(opened);
      });
      expect(corners[0]).toBe(0);
      expect(Math.max(...corners)).toBeGreaterThan(0);
      corners.slice(1).forEach((corner, i) => {
        expect(corner - corners[i]).toBeGreaterThanOrEqual(0);
        expect(corner - corners[i]).toBeLessThanOrEqual(10);
      });
    }
  });
});

describe('what keeps two sides from being joined', () => {
  const wall = { curve: STRAIGHT, rise: 60, radius: 40 };
  const cases: readonly [string, readonly Side[], number, Join, JoinObstacle | null][] = [
    ['a corner anywhere', [wall, { ...wall, radius: 70 }], 1, 'corner', null],
    ['a smooth wall in line', [wall, wall], 1, 'smooth', null],
    [
      'straight sides at an angle',
      [wall, { ...wall, radius: 70 }],
      1,
      'smooth',
      { kind: 'not-in-line' },
    ],
    [
      'an arc that can take up the wall',
      [wall, { curve: round(10), rise: 60, radius: 70 }],
      1,
      'smooth',
      null,
    ],
    [
      'curvature between a wall and an arc',
      [wall, { curve: round(10), rise: 60, radius: 70 }],
      1,
      'extra-smooth',
      { kind: 'no-free-side' },
    ],
    [
      'curvature between a wall and a free side',
      [wall, { curve: FREE, rise: 60, radius: 70 }],
      1,
      'extra-smooth',
      null,
    ],
    [
      'an arc that would bend too far',
      [wall, { curve: round(10), rise: 0, radius: 70 }],
      1,
      'smooth',
      { kind: 'too-far-to-turn' },
    ],
    [
      'an arc that follows the wall before it',
      [
        { ...wall, join: 'smooth' },
        { curve: round(10), rise: 60, radius: 70 },
        { curve: STRAIGHT, rise: 60, radius: 70 },
      ],
      2,
      'smooth',
      { kind: 'arc-is-taken', node: 1 },
    ],
    [
      'an arc that follows the wall after it',
      [
        wall,
        { curve: round(10), rise: 60, radius: 70, join: 'smooth' },
        { curve: STRAIGHT, rise: 60, radius: 70 },
      ],
      1,
      'smooth',
      { kind: 'arc-is-taken', node: 2 },
    ],
    [
      'an arc that leans on a wall beyond its reach, with a corner to an oval',
      [
        { ...wall, join: 'corner' },
        { curve: round(10), rise: 0, radius: 70 },
        { curve: OVAL, rise: 60, radius: 90 },
      ],
      1,
      'smooth',
      { kind: 'too-far-to-turn' },
    ],
    [
      'a side of fixed length that takes more to turn',
      [
        { curve: FREE, rise: 10, radius: 145, isLocked: true },
        { curve: STRAIGHT, rise: 60, radius: 145 },
      ],
      1,
      'smooth',
      { kind: 'length-is-fixed', segment: 0 },
    ],
    [
      'a side of fixed length that has enough to turn',
      [
        { curve: FREE, rise: 10, radius: 100, isLocked: true },
        { curve: STRAIGHT, rise: 60, radius: 100 },
      ],
      1,
      'smooth',
      null,
    ],
  ];

  it.each(cases)('is found for %s', (_, sides, node, join, obstacle) => {
    expect(joinObstacle({ shape: shapeOf(40, sides) }, node, join)).toEqual(obstacle);
  });
});
