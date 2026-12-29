import { describe, expect, it } from 'vitest';
import type { Design } from '../src/design.ts';
import { buildSurface, followColumn, pointAt, rowAt, tangentsAt } from '../src/surface.ts';
import {
  cone,
  corner,
  cylinder,
  design,
  ellipsoid,
  fabric,
  node,
  radius,
  rise,
  smooth,
  stitches,
} from '../validation/shapes.ts';

function surfaceOf(shape: Design) {
  const built = buildSurface(shape);
  if (!built.ok) throw new Error(JSON.stringify(built.problems));
  return built.surface;
}

function problemsOf(shape: Design) {
  const built = buildSurface(shape);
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

  it('fit their stitches after fullness is added', () => {
    const shape = design('full tube', node(stitches(30), corner, { fullness: 0.25 }), [
      [rise(100), node(stitches(30), corner, { fullness: 0.25 })],
    ]);
    expect(measureRow(shape, 40) * 1.25).toBeCloseTo(30 * 5.2, 4);
  });
});

describe('fabric columns', () => {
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
