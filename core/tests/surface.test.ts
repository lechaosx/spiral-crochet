import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Design } from '../src/design.ts';
import { generate } from '../src/generate.ts';
import { parseDesign } from '../src/saved.ts';
import {
  buildSurface,
  followColumn,
  pointAt,
  rowAt,
  rowPoint,
  sketchShape,
  tangentsAt,
} from '../src/surface.ts';
import {
  cone,
  corner,
  cylinder,
  design,
  ellipsoid,
  fabric,
  hemmed,
  node,
  peaked,
  radius,
  rise,
  smooth,
  stitches,
} from '../validation/shapes.ts';
import { anyDesign } from './any-design.ts';

function surfaceOf(shape: Design) {
  const built = buildSurface(shape);
  if (!built.ok) throw new Error(JSON.stringify(built.problems));
  return built.surface;
}

function problemsOf(shape: Design, resolution = 1) {
  const built = buildSurface(shape, resolution);
  return built.ok ? [] : built.problems;
}

/** Circumference of a row measured on points of the surface. */
function measureRow(shape: Design, distance: number): number {
  const surface = surfaceOf(shape);
  const count = 20_000;
  const points = Array.from({ length: count + 1 }, (_, i) =>
    pointAt(surface, distance, (2 * Math.PI * i) / count),
  );
  return points
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(p.x - points[i].x, p.y - points[i].y), 0);
}

describe('fabric distance', () => {
  it('is the length of the side of a cone', () => {
    expect(surfaceOf(cone(30, 200)).length).toBeCloseTo(200, 9);
  });

  it('follows the meridian of a sphere', () => {
    const surface = surfaceOf(ellipsoid(60, 60));
    expect(surface.length).toBeCloseTo(60 * Math.PI, 3);
    for (const distance of [6, 50, 94, 150]) {
      expect(rowAt(surface, distance).value.radius).toBeCloseTo(60 * Math.sin(distance / 60), 2);
    }
  });

  it('spans the area of the surface together with the circumference', () => {
    const surface = surfaceOf(
      design('oblong', node(stitches(20), corner, { aspect: 3, squareness: 0.7 }), [
        [rise(80), node(stitches(60), corner, { aspect: 1.5, squareness: 0.9, x: 50 })],
      ]),
    );
    const [rows, columns] = [200, 400];
    const mesh = Array.from({ length: rows + 1 }, (_, i) =>
      Array.from({ length: columns + 1 }, (_, j) =>
        pointAt(surface, (surface.length * i) / rows, (2 * Math.PI * j) / columns),
      ),
    );
    let area = 0;
    let fabricArea = 0;
    for (let i = 0; i < rows; i++) {
      const middle = (surface.length * (i + 0.5)) / rows;
      fabricArea += (2 * Math.PI * rowAt(surface, middle).value.radius * surface.length) / rows;
      for (let j = 0; j < columns; j++) {
        const [p, q, r, s] = [mesh[i][j], mesh[i + 1][j + 1], mesh[i][j + 1], mesh[i + 1][j]];
        const d = { x: q.x - p.x, y: q.y - p.y, z: q.z - p.z };
        const e = { x: s.x - r.x, y: s.y - r.y, z: s.z - r.z };
        area += Math.hypot(d.y * e.z - d.z * e.y, d.z * e.x - d.x * e.z, d.x * e.y - d.y * e.x) / 2;
      }
    }
    expect(fabricArea / area).toBeCloseTo(1, 3);
  });
});

describe('rows', () => {
  it('have the circumference of their size whatever their outline', () => {
    const outline = { aspect: 2.2, squareness: 0.9, lobeDepth: 0.2, twist: 30 };
    const shape = design('odd tube', node(stitches(30), corner, outline), [
      [rise(100), node(stitches(30), corner, outline)],
    ]);
    expect(measureRow(shape, 40)).toBeCloseTo(30 * 5.2, 4);
  });
});

describe('what nodes add', () => {
  const change = { x: 30, aspect: 1.8, squareness: 0.5, lobeDepth: 0.3, twist: 50, fullness: 0.4 };
  const { x, twist, ...others } = change;
  const changed = { ...others, x, twist: (twist * Math.PI) / 180 };
  const wall = (joint: typeof corner | ReturnType<typeof smooth>) =>
    surfaceOf(
      design('wall', node(radius(40)), [
        [rise(60), node(radius(40), joint)],
        [rise(60), node(radius(40), joint, change)],
        [rise(60), node(radius(40), corner, change)],
      ]),
    );

  it('changes evenly from one corner to the next', () => {
    const { rows } = wall(corner).segments[1];
    for (const { value } of rows) {
      for (const [key, to] of Object.entries(changed)) {
        const from = key === 'aspect' ? 1 : 0;
        const expected = from + ((to - from) * (value.z - 60)) / 60;
        expect(value[key as keyof typeof changed]).toBeCloseTo(expected, 9);
      }
    }
  });

  it('eases in and out at smooth nodes', () => {
    const { rows } = wall(smooth(0)).segments[1];
    for (const { slope } of [rows[0], rows[rows.length - 1]]) {
      for (const key of Object.keys(changed)) {
        expect(slope[key as keyof typeof changed]).toBeCloseTo(0, 9);
      }
    }
  });

  it('keeps the rows of a brim in order that turns smoothly into a hem', async () => {
    const mm = (min: number, max: number) => fc.double({ min, max, noNaN: true });
    const peak = fc.tuple(mm(10, 120), mm(0, 150), mm(0.5, 30), mm(5, 60), mm(0, 90));
    await fc.assert(
      fc.property(peak, ([tube, shift, behind, hem, angle]) => {
        const { segments } = surfaceOf(hemmed(tube, shift, behind, hem, angle));
        const { rows } = segments[1];
        for (let i = 1; i < rows.length; i++) {
          const [inner, outer] = [rows[i - 1].value, rows[i].value];
          expect(outer.x - inner.x).toBeLessThan(outer.radius - inner.radius + 1e-9);
        }
        // Smooth all around: what a row is shifted by goes on at the same rate behind the rim.
        const [rim, next] = [rows[rows.length - 1].slope, segments[2].rows[0].slope];
        expect(next.x).toBeCloseTo(rim.x, 6);
      }),
      { numRuns: 100 },
    );
  });

  it('keeps the rows of a flat brim in order, however far it is shifted', async () => {
    const mm = (min: number, max: number) => fc.double({ min, max, noNaN: true });
    await fc.assert(
      fc.property(mm(10, 120), mm(0, 150), mm(0.5, 30), (tube, x, behind) => {
        const surface = surfaceOf(peaked(tube, x, behind));
        const rows = surface.segments[1].rows.map(({ value }) => value);
        // Each row lies within the next one.
        for (let i = 1; i < rows.length; i++) {
          const [inner, outer] = [rows[i - 1], rows[i]];
          expect(outer.x - inner.x).toBeLessThan(outer.radius - inner.radius);
        }
      }),
      { numRuns: 100 },
    );
  });
});

describe('fabric columns', () => {
  it('turn at a corner without losing accuracy', () => {
    const surface = surfaceOf(
      design('bent square', node(radius(40), corner, { squareness: 0.6 }), [
        [rise(60), node(radius(40), corner, { squareness: 0.6 })],
        [rise(30), node(radius(50), corner, { x: 30, squareness: 0.9, twist: 30 })],
      ]),
    );
    for (const [from, to] of [
      [56, 63],
      [63, 56],
    ]) {
      const exact = followColumn(surface, from, to, 0.7, 0.01);
      expect(followColumn(surface, from, to, 0.7, 3)).toBeCloseTo(exact, 4);
    }
  });

  it('cross every row at a right angle', () => {
    const surface = surfaceOf(
      design('twisting cone', node(radius(20), corner, { aspect: 1.5, squareness: 0.6 }), [
        [rise(90), node(radius(70), corner, { aspect: 1.2, squareness: 0.9, twist: 40, x: 30 })],
      ]),
    );
    const step = 1e-3;
    for (const angle of [0.3, 1.1, 2.9, 4.4]) {
      const [from, to] = [40, 40 + step].map((distance) =>
        pointAt(surface, distance, followColumn(surface, 40, distance, angle, 1)),
      );
      const { along } = tangentsAt(surface, 40, angle);
      const cosine =
        ((to.x - from.x) * along.x + (to.y - from.y) * along.y) /
        (Math.hypot(along.x, along.y) * Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z));
      expect(cosine).toBeCloseTo(0, 4);
    }
  });

  it('lead back to where they came from', () => {
    const surface = surfaceOf(
      design('square cone', node(radius(20), corner, { squareness: 0.9 }), [
        [rise(90), node(radius(70), corner, { squareness: 0.9, x: 20 })],
      ]),
    );
    const angle = followColumn(surface, 30, 36, 0.7, 1);
    expect(followColumn(surface, 36, 30, angle, 1)).toBeCloseTo(0.7, 6);
  });
});

describe('locked fabric length', () => {
  it('is met on a strongly curved segment', () => {
    const shape = design('curl', node(radius(20), smooth(-80, 0.3)), [
      [fabric(40), node(radius(30), smooth(-80, 0.3))],
    ]);
    expect(surfaceOf(shape).length).toBeCloseTo(40, 5);
  });

  it('moves the node until the segment has the length', () => {
    const surface = surfaceOf(
      design('horn', node(stitches(5), smooth(0)), [
        [fabric(300), node(stitches(40), smooth(15))],
        [rise(40), node(stitches(100), smooth(0))],
      ]),
    );
    expect(surface.nodeDistances[1]).toBeCloseTo(300, 6);
  });

  it('counts average row spacing on a shape that is not round', () => {
    const surface = surfaceOf(
      design('shifted square', node(stitches(30), corner, { squareness: 0.8 }), [
        [fabric(120), node(stitches(60), corner, { aspect: 1.6, x: 40 })],
      ]),
    );
    expect(surface.length).toBeCloseTo(120, 4);
  });

  it('is reported when the change of size alone needs more fabric', () => {
    const [problem] = problemsOf(
      design('impossible', node(radius(10)), [[fabric(30), node(radius(60))]]),
    );
    expect(problem).toMatchObject({ problem: 'fabric-length-too-short', segment: 0, mm: 30 });
    expect(problem).toHaveProperty('shortestMm', expect.closeTo(50, 6));
  });

  const wall = (mm: number, options: Parameters<typeof node>[2]) =>
    design('wall', node(radius(20)), [
      [rise(60), node(radius(80), corner, options)],
      [fabric(mm), node(radius(80))],
      [rise(40), node(radius(80))],
    ]);

  it.each([
    ['a sideways shift', { x: 40 }],
    ['lobes', { lobeDepth: 0.4 }],
    ['another outline', { aspect: 3 }],
  ])('counts what %s needs, also where nothing else changes', (_, options) => {
    const [problem, ...others] = problemsOf(wall(12, options));
    expect(others).toEqual([]);
    if (problem?.problem !== 'fabric-length-too-short') throw new Error(problem?.problem);
    expect(problem.segment).toBe(1);
    expect(problem.shortestMm).toBeGreaterThan(12);
    const { nodeDistances } = surfaceOf(wall(problem.shortestMm * 1.001, options));
    expect(nodeDistances[2] - nodeDistances[1]).toBeCloseTo(problem.shortestMm * 1.001, 4);
  });

  it('can be set to the shortest one that is named', async () => {
    await fc.assert(
      fc.property(anyDesign({ isExtreme: false }), (shape) => {
        const short = problemsOf(shape, 0.25).find((p) => p.problem === 'fabric-length-too-short');
        if (short === undefined) return;
        const mm = short.shortestMm * 1.001;
        const segments = shape.shape.segments.map((segment, i) =>
          i === short.segment ? { ...segment, placement: { ...segment.placement, mm } } : segment,
        );
        const longer = problemsOf({ ...shape, shape: { ...shape.shape, segments } }, 0.25);
        const lengths = longer.filter((p) => p.problem.startsWith('fabric-length'));
        expect(lengths.filter((p) => 'segment' in p && p.segment === short.segment)).toEqual([]);
      }),
      { numRuns: 60, seed: 1 },
    );
  });
});

describe('invalid geometry', () => {
  it('reports a meridian that crosses the axis', () => {
    const shape = design('crossing', node(radius(20), smooth(-90, 2)), [
      [rise(20), node(radius(20), smooth(90, 2))],
    ]);
    expect(problemsOf(shape)).toMatchObject([{ problem: 'negative-radius', segment: 0 }]);
  });

  it('reports nodes in the same place', () => {
    const shape = design('empty', node(radius(20)), [[rise(0), node(radius(20))]]);
    expect(problemsOf(shape)).toEqual([{ problem: 'coincident-nodes', segment: 0 }]);
  });

  it('reports a node that leaves no room for a stitch', () => {
    const shape = design('hourglass', node(radius(20)), [
      [rise(20), node(radius(0))],
      [rise(20), node(radius(20))],
    ]);
    expect(problemsOf(shape)).toEqual([{ problem: 'pinched', node: 1 }]);
  });

  it('accepts a cylinder', () => {
    expect(problemsOf(cylinder(12, 100))).toEqual([]);
  });
});

describe('sketch', () => {
  const oblong = design('oblong', node(stitches(20), corner, { aspect: 3, squareness: 0.7 }), [
    [rise(80), node(stitches(60), smooth(20), { aspect: 1.5, squareness: 0.9, x: 50 })],
    [fabric(70), node(stitches(50), corner, { lobeDepth: 0.4 })],
  ]);

  it('is the shape that patterns are made for', () => {
    const surface = surfaceOf(oblong);
    const sketch = sketchShape(oblong);
    sketch.forEach(({ rows, fabricMm }, segment) => {
      const [from, to] = [surface.nodeDistances[segment], surface.nodeDistances[segment + 1]];
      expect(fabricMm).toBeCloseTo(to - from, 1);
      for (const [row, distance] of [
        [rows[0], from],
        [rows[rows.length - 1], to],
      ] as const) {
        const drawn = rowPoint(row, oblong.shape.lobes, 0.7);
        const made = pointAt(surface, distance, 0.7);
        expect(Math.hypot(drawn.x - made.x, drawn.y - made.y, drawn.z - made.z)).toBeLessThan(0.05);
      }
    });
  });

  it('is there for every design that can be read', async () => {
    await fc.assert(
      fc.property(anyDesign({ isExtreme: true }), (shape) => {
        expect(parseDesign(shape).ok).toBe(true);
        const sketch = sketchShape(shape);
        expect(sketch).toHaveLength(shape.shape.segments.length);
        for (const { rows, fabricMm } of sketch) {
          expect(Number.isFinite(fabricMm)).toBe(true);
          for (const row of rows) expect(Object.values(row).every(Number.isFinite)).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });

  it.each([
    [
      'nodes in the same place',
      design('', node(radius(20)), [
        [rise(0), node(radius(20))],
        [rise(9), node(radius(5), corner, { x: 4 })],
      ]),
    ],
    ['too little fabric', design('', node(radius(10)), [[fabric(30), node(radius(60))]])],
    [
      'a side beyond the axis',
      design('', node(radius(20), smooth(-90, 2)), [[rise(20), node(radius(20), smooth(90, 2))]]),
    ],
    ['absurd size', cylinder(5000, 1e9)],
  ])('is there for a shape refused for %s', (_, shape) => {
    expect(generate(shape).ok).toBe(false);
    const sketch = sketchShape(shape);
    expect(sketch).toHaveLength(shape.shape.segments.length);
    for (const row of sketch.flatMap(({ rows }) => rows)) {
      expect(Object.values(row).every(Number.isFinite)).toBe(true);
    }
  });
});
