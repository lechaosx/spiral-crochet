import { describe, expect, it } from 'vitest';
import type { Design, DesignNode } from '../src/design.ts';
import type { Diagnostic } from '../src/diagnostics.ts';
import { generate } from '../src/generate.ts';
import { rowAt } from '../src/surface.ts';
import { MUSHROOM_HAT } from '../validation/examples.ts';
import {
  cone,
  corner,
  cylinder,
  design,
  ellipsoid,
  GAUGE,
  node,
  peaked,
  radius,
  rise,
  SHAPES,
  smooth,
  stitches,
  WALLED_HAT,
} from '../validation/shapes.ts';

function made(shape: Design) {
  const generation = generate(shape);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  return generation;
}

function find<K extends Diagnostic['kind']>(shape: Design, kind: K) {
  return generate(shape).diagnostics.filter(
    (diagnostic): diagnostic is Extract<Diagnostic, { kind: K }> => diagnostic.kind === kind,
  );
}

const FLAT_GROWTH = (2 * Math.PI * GAUGE.rowHeight) / GAUGE.stitchWidth;

it.each([cylinder(8, 240), cone(90, 120), ellipsoid(60, 60)])(
  'finds nothing wrong with a $name',
  (shape) => {
    expect(generate(shape).diagnostics).toEqual([]);
  },
);

describe('shaping-too-fast', () => {
  it('says how much faster a narrow tube would have to grow into a flat disc', () => {
    const shape = design('nail', node(stitches(3)), [
      [rise(60), node(stitches(3))],
      [rise(0), node(radius(70))],
    ]);
    const [found, ...others] = find(shape, 'shaping-too-fast');
    expect(others).toEqual([]);
    expect(found.direction).toBe('increase');
    expect(found.possibleRatio).toBe(2);
    expect(found.requiredRatio).toBeGreaterThan(2);
    expect(found.requiredRatio).toBeLessThanOrEqual((3 + FLAT_GROWTH) / 3);
    expect(found.stitches).toBeGreaterThan(1);
    expect(found.region.from).toBeGreaterThan(50);
    expect(found.region.to).toBeLessThan(80);
  });

  it('says how much faster gathered fabric would have to be taken in', () => {
    const shape = design('cuff', node(radius(40), corner, { fullness: 2 }), [
      [rise(40), node(radius(40), corner, { fullness: 2 })],
      [rise(6), node(radius(40))],
      [rise(40), node(radius(40))],
    ]);
    const [found] = find(shape, 'shaping-too-fast');
    expect(found).toMatchObject({ direction: 'decrease', possibleRatio: 0.5 });
    expect(found.requiredRatio).toBeLessThan(0.5);
    expect(found.requiredRatio).toBeGreaterThanOrEqual(1 / 3);
  });

  it('says what the surface asks for, however few stitches are left to do it in', () => {
    const shape = design('gathers', node(radius(40), corner, { fullness: 3 }), [
      [rise(40), node(radius(40), corner, { fullness: 3 })],
      [rise(1), node(radius(40))],
      [rise(40), node(radius(40))],
    ]);
    const [found] = find(shape, 'shaping-too-fast');
    expect(found.requiredRatio).toBeCloseTo(1 / 4, 2);
  });

  it('sees a drop too steep for decreases alone within a part of a turn', () => {
    // Smooth nodes ease the drop, so it is steepest half way.
    const shape = design('band', node(radius(100), corner, { fullness: 0.8 }), [
      [rise(40), node(radius(100), smooth(0), { fullness: 0.8 })],
      [rise(4), node(radius(100), smooth(0))],
      [rise(40), node(radius(100))],
    ]);
    const [found] = find(shape, 'shaping-too-fast');
    expect(found.direction).toBe('decrease');
    expect(found.stitches).toBeGreaterThan(1.5);
    // Any whole turn asks for no more than decreasing by the fullness.
    expect(1 / 1.8).toBeGreaterThan(found.possibleRatio);
  });
});

it('reports an outline that whole stitches cannot follow, even where it stays centred', () => {
  const star = { lobeDepth: 0.4 };
  const shape = design('star', node(radius(0), corner, star), [
    [rise(5), node(radius(120), corner, star)],
  ]);
  const [found] = find(shape, 'misplaced-shaping');
  expect(found.stitches).toBeGreaterThan(5);
  // Its points ask for too much in every row, which is one problem.
  expect(find(shape, 'shaping-too-fast')).toHaveLength(1);
  expect(found.offCentreMm).toBeLessThan(2 * GAUGE.stitchWidth);
});

it('says where the count was given up for placement', () => {
  const shape = design('star into a circle', node(stitches(30), corner, { lobeDepth: 0.3 }), [
    [rise(40), node(stitches(80))],
  ]);
  const found = find(shape, 'count-given-up').at(-1)!;
  expect(found.fitting).toBeCloseTo(80, 0);
  expect(Math.abs(found.live - found.fitting)).toBeGreaterThan(1.5);
  expect(find(shape, 'shaping-too-fast')).toEqual([]);
});

describe('even rounds', () => {
  const inEvenRounds = (shape: Design, rowHeight = GAUGE.rowHeight): Design => ({
    ...shape,
    gauge: { ...shape.gauge, rowHeight },
    generation: { ...shape.generation, method: 'even-rounds' },
  });

  // The taller the stitches, the more of them a round adds, and the further it is off half way.
  it.each([6, 12, 20])('are right by their ends, with rows of %d mm', (rowHeight) => {
    for (const shape of [...SHAPES, MUSHROOM_HAT, WALLED_HAT, cone(90, 150)]) {
      const design = inEvenRounds(shape, rowHeight);
      expect(find(design, 'count-given-up'), shape.name).toEqual([]);
      expect(find(design, 'shaping-too-fast'), shape.name).toEqual([]);
    }
  });

  it('are reported where even increasing in every stitch is not enough', () => {
    const nail = design('nail', node(stitches(3)), [
      [rise(60), node(stitches(3))],
      [rise(0), node(radius(70))],
    ]);
    const [found, ...others] = find(inEvenRounds(nail), 'shaping-too-fast');
    expect(others).toEqual([]);
    expect(found).toMatchObject({ direction: 'increase', possibleRatio: 2 });
    expect(found.requiredRatio).toBeGreaterThan(2);
    expect(found.stitches).toBeGreaterThan(1.5);
    expect(found.region.from).toBeGreaterThan(50);
    expect(found.region.to).toBeLessThan(80);
    expect(find(inEvenRounds(nail), 'count-given-up')).toEqual([]);
  });
});

it('reports a tube with room for fewer than three stitches', () => {
  const [found] = find(cylinder(2, 60), 'too-narrow');
  expect(found.stitches).toBeCloseTo(2, 9);
  expect(found.minimum).toBe(3);
});

describe('ruffle', () => {
  const disc = (fullness: number) =>
    design('disc', node(radius(0)), [
      [rise(0), node(radius(60))],
      [rise(0), node(radius(100), corner, { fullness })],
    ]);

  it('is reported from where fullness starts, against the growth of a flat disc', () => {
    const [found] = find(disc(0.2), 'ruffle');
    expect(found.region.from).toBeGreaterThanOrEqual(60);
    expect(found.region.from).toBeLessThan(65);
    expect(found.flatStitchesPerTurn).toBeCloseTo(FLAT_GROWTH, 6);
    expect(found.stitchesPerTurn).toBeGreaterThan(FLAT_GROWTH);
  });

  it('is not reported for a flat square, whose rows grow faster than circles', () => {
    const square = design('square', node(radius(0), corner, { squareness: 0.95 }), [
      [rise(0), node(radius(100), corner, { squareness: 0.95 })],
    ]);
    expect(find(square, 'ruffle')).toEqual([]);
  });
});

it('measures the row spacing that a sideways shift needs', () => {
  const shape = design('slanted', node(stitches(40)), [
    [rise(100), node(stitches(40), corner, { x: 100 })],
  ]);
  const [found] = find(shape, 'row-stretch');
  // Facing the shift the surface leans by 45 degrees; at the sides it stays upright.
  expect(found.widest / found.closest).toBeCloseTo(Math.SQRT2, 3);
});

describe('tight-curvature', () => {
  it('finds a rim bent tighter than the fabric is thick', () => {
    const rim = design('rim', node(radius(50)), [
      [rise(40), node(radius(50), smooth(0, 1 / 3, 0.39))],
      [rise(3), node(radius(47), smooth(-90, 0.39, 1 / 3))],
      [rise(0), node(radius(10))],
    ]);
    const [found] = find(rim, 'tight-curvature');
    expect(found.direction).toBe('along-column');
    expect(found.radiusMm).toBeCloseTo(3, 0);
    expect(found.region.peak).toBeGreaterThan(39);
    expect(found.region.peak).toBeLessThan(46);
  });

  it('finds a sphere smaller than the fabric is thick, but not a larger one', () => {
    const gauge = { stitchWidth: 1, rowHeight: 1, thickness: 11 };
    expect(find(ellipsoid(10, 10, { gauge }), 'tight-curvature')).toHaveLength(2);
    expect(find(ellipsoid(12, 12, { gauge }), 'tight-curvature')).toEqual([]);
  });
});

it('measures the angle of a crease', () => {
  const lid = design('lid', node(radius(30)), [
    [rise(50), node(radius(30))],
    [rise(0), node(radius(80))],
  ]);
  const [found] = find(lid, 'crease');
  expect(found.node).toBe(1);
  expect(found.distance).toBeCloseTo(50, 9);
  expect(found.degrees).toBeCloseTo(90, 9);
});

it('locates where the meridian crosses itself', () => {
  const loop = design('loop', node(radius(40)), [
    [rise(60), node(radius(40))],
    [rise(0), node(radius(80))],
    [rise(-30), node(radius(80))],
    [rise(0), node(radius(20))],
  ]);
  const [found, ...others] = find(loop, 'self-intersection');
  expect(others).toEqual([]);
  expect(found.distances[0]).toBeCloseTo(30, 6);
  expect(found.distances[1]).toBeCloseTo(60 + 40 + 30 + 40, 6);
});

describe('layers of fabric', () => {
  /** A tube whose upper 40 mm of fabric hang down again on its outside, at a distance. */
  const cuff = (gap: number, change: Partial<DesignNode> = {}) =>
    design('cuff', node(radius(40)), [
      [rise(60), node(radius(40))],
      [rise(0), { ...node(radius(40 + gap)), ...change }],
      [rise(-40), { ...node(radius(40 + gap)), ...change }],
    ]);
  /** The same outline as a circle for all that can be measured, but not taken for one. */
  const nearlyRound = { section: { aspect: 1 + 1e-9, squareness: 0, lobeDepth: 0, twist: 0 } };

  it.each([
    [2, {}],
    [3.5, {}],
    [2, nearlyRound],
    [3.5, nearlyRound],
  ])('touch where they are drawn %d mm apart', (gap, change) => {
    const [found, ...others] = find(cuff(gap, change), 'layers-touch');
    expect(others).toEqual([]);
    expect(found.gapMm).toBeCloseTo(gap, 3);
    expect(found.thicknessMm).toBe(GAUGE.thickness);
    // The two places are as far below the fold as each other.
    const [wall, hanging] = found.distances;
    expect(60 - wall).toBeCloseTo(hanging - 60 - gap, 3);
    expect(find(cuff(gap, change), 'self-intersection')).toEqual([]);
  });

  it.each([
    [5, {}],
    [30, {}],
    [5, nearlyRound],
    [30, nearlyRound],
  ])('do not touch at %d mm', (gap, change) => {
    expect(find(cuff(gap, change), 'layers-touch')).toEqual([]);
  });

  it('touch where a flat brim is folded back over itself', () => {
    const brim = design('brim', node(radius(0)), [
      [rise(0), node(radius(80))],
      [rise(3), node(radius(80))],
      [rise(0), node(radius(50))],
    ]);
    const [found, ...others] = find(brim, 'layers-touch');
    expect(others).toEqual([]);
    expect(found.gapMm).toBeCloseTo(3, 3);
  });

  it('touch where a tube is drawn flat', () => {
    const flat = { aspect: 12 };
    const [found, ...others] = find(
      design('pouch', node(radius(12), corner, flat), [[rise(60), node(radius(12), corner, flat)]]),
      'layers-touch',
    );
    expect(others).toEqual([]);
    expect(found.gapMm).toBeLessThan(GAUGE.thickness);
    // Both sides are in the same row.
    expect(found.distances[0]).toBeCloseTo(found.distances[1], 1);
  });

  it('cross where a sideways shift pushes one through the other', () => {
    const shape = cuff(8);
    const [wall, step, skirt] = shape.shape.segments;
    const shifted = {
      ...shape,
      shape: {
        ...shape.shape,
        segments: [wall, step, { ...skirt, to: { ...skirt.to, offset: { x: 12, y: 0 } } }],
      },
    };
    const [found, ...others] = find(shifted, 'self-intersection');
    expect(others).toEqual([]);
    expect(find(shifted, 'layers-touch')).toEqual([]);
    // The skirt leans in by 12 mm over its height, and meets the wall after 8 of them.
    const [below, above] = found.distances.map((distance) => {
      const { surface } = made(shifted);
      return rowAt(surface, distance).value;
    });
    expect(below.z).toBeCloseTo(above.z, 1);
    expect(below.z).toBeLessThan(60 - (40 * 8) / 12 + 0.5);
  });

  const THICK = { stitchWidth: 4, rowHeight: 3, thickness: 6 };
  const star = { lobeDepth: 0.6 };
  it.each([
    ...SHAPES,
    MUSHROOM_HAT,
    WALLED_HAT,
    cylinder(5, 200),
    cylinder(40, 100, { gauge: THICK }),
    ellipsoid(60, 60, { gauge: THICK }),
    ellipsoid(8, 40),
    cone(5, 200),
    design('flat star', node(radius(0), corner, star), [[rise(0), node(radius(80), corner, star)]]),
    design('flat cone', node(radius(0), corner, { aspect: 5 }), [
      [rise(100), node(radius(60), corner, { aspect: 5 })],
    ]),
    design('twisted square', node(radius(30), corner, { squareness: 0.95 }), [
      [rise(80), node(radius(30), corner, { squareness: 0.95, twist: 180 })],
    ]),
    design('zigzag', node(radius(40)), [
      [rise(10), node(radius(50))],
      [rise(10), node(radius(40))],
      [rise(10), node(radius(50))],
      [rise(10), node(radius(40))],
    ]),
    ...[10, 35, 45, 60, 80, 110].flatMap((shift) =>
      [1, 2, 5, 15].map((behind) => peaked(80, shift, behind)),
    ),
    // Behind the tube all rows of the peak lie within 7 mm, and in front they spread over 122.
    design('cap with a drooping peak', node(radius(80)), [
      [rise(60), node(radius(80))],
      [rise(-5), node(radius(144), corner, { x: 59 })],
    ]),
    design('sharp rim', node(radius(40)), [
      [rise(60), node(radius(40))],
      [rise(-30), node(radius(60))],
    ]),
  ])('are not reported for $name', (shape) => {
    expect(find(shape, 'layers-touch')).toEqual([]);
    expect(find(shape, 'self-intersection')).toEqual([]);
  });
});

it.each([
  [60, 80],
  [60, 0],
  [5, 80],
])('reports a side that runs back along its own line once', (size, height) => {
  const back = 180 + (Math.atan2(size - 5, height) * 180) / Math.PI;
  const end = node(radius(size));
  const folded = design('folded', node(radius(5)), [
    [
      rise(height),
      { ...end, tangent: { join: 'corner', in: { angle: back, reach: 0.5 }, out: null } },
    ],
    [rise(50), end],
  ]);
  expect(find(folded, 'self-intersection')).toHaveLength(1);
});

it('refuses a shape without room for a row, and one of absurd size', () => {
  const problemOf = (shape: Design) => {
    const generation = generate(shape);
    expect(generation.ok).toBe(false);
    return generation.diagnostics;
  };
  expect(problemOf(cone(45, 5))).toMatchObject([
    { kind: 'invalid-geometry', problem: 'shorter-than-a-row', shortestMm: 6 },
  ]);
  // Each of these would exhaust memory if it were evaluated first.
  const sideways = design('sideways', node(radius(20)), [
    [rise(20), node(radius(20), corner, { x: 1e9 })],
  ]);
  for (const huge of [cylinder(5000, 5000), cylinder(12, 1e9), cone(45, 1e300), sideways]) {
    expect(problemOf(huge)).toMatchObject([
      { kind: 'invalid-geometry', problem: 'too-many-stitches' },
    ]);
  }
});
