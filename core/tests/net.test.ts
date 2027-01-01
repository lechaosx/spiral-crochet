import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Design } from '../src/design.ts';
import { type Generation, generate } from '../src/generate.ts';
import { layNet, type Net, placeNet, TILES } from '../src/net.ts';
import type { Pattern } from '../src/pattern.ts';
import type { Vec3 } from '../src/surface.ts';
import { MUSHROOM_HAT } from '../validation/examples.ts';
import { cone, cylinder, SHAPES, WALLED_HAT } from '../validation/shapes.ts';
import { anySmallDesign } from './any-design.ts';
import { handMade, steps } from './hand-made.ts';

/** The corners of every tile, in order around it. */
const tilesOf = ({ corners, kinds }: Net) =>
  Array.from(kinds, (_, i) => {
    const [a, b, c, d] = corners.subarray(4 * i, 4 * i + 4);
    return c === d ? [a, b, c] : [a, b, c, d];
  });

const sidesOf = (tile: readonly number[]) =>
  tile.map((corner, i) => [corner, tile[(i + 1) % tile.length]] as const);

const keyOf = (a: number, b: number) => a * 1e7 + b;

/**
 * The edges of the fabric, each as the corners along it. Throws where more than two tiles meet at a
 * side, or two that face opposite ways.
 */
function rimsOf(net: Net): number[][] {
  const sides = new Set<number>();
  const all = tilesOf(net).flatMap(sidesOf);
  for (const [a, b] of all) {
    if (a === b || sides.has(keyOf(a, b))) throw new Error(`side ${a}–${b} is there twice`);
    sides.add(keyOf(a, b));
  }
  const next = new Map<number, number>();
  for (const [a, b] of all) {
    if (sides.has(keyOf(b, a))) continue;
    if (next.has(a)) throw new Error(`two edges meet at ${a}`);
    next.set(a, b);
  }
  const rims: number[][] = [];
  while (next.size > 0) {
    const rim: number[] = [];
    let at: number | undefined = next.keys().next().value;
    while (at !== undefined && next.has(at)) {
      rim.push(at);
      const after: number = next.get(at)!;
      next.delete(at);
      at = after;
    }
    rims.push(rim);
  }
  return rims;
}

function expectFabric(pattern: Pattern) {
  const net = layNet(pattern);
  const { operations, stitches, ringStitches, start, end } = pattern;
  const tiles = tilesOf(net);
  const rims = rimsOf(net);
  const consumed = operations.reduce((sum, { consumes }) => sum + consumes, 0);
  expect(rims.length).toBe((start === 'chain' ? 1 : 0) + (end === 'open' ? 1 : 0));
  if (end === 'open') {
    // The live edge, and the last stitch that was worked into, where the edge began.
    const live = stitches.length - consumed;
    const edge = rims.find((rim) => rim.every((corner) => corner < stitches.length));
    expect(edge?.length).toBe(live + (consumed > 0 ? 1 : 0));
  }
  // One piece without holes: a sphere with as many openings as there are edges.
  const used = new Set(net.corners);
  expect(used.size).toBe(net.places);
  const sides = tiles.reduce((sum, { length }) => sum + length, 0);
  const onRims = rims.reduce((sum, { length }) => sum + length, 0);
  expect(net.places - (sides + onRims) / 2 + tiles.length).toBe(2 - rims.length);

  // Every stitch is there, in working order.
  const steps = net.stitches.filter((stitch, i) => stitch !== net.stitches[i - 1]);
  const isGathered = end === 'closed' ? 1 : 0;
  expect(steps.length).toBe(stitches.length + isGathered);
  expect(steps.findIndex((stitch, i) => stitch !== i)).toBe(-1);
  const ofKind = (kind: number) => net.kinds.filter((one) => one === kind).length;
  const shaped = (code: string) => operations.filter((one) => one.code === code).length;
  if (shaped('RECOUNT') === 0) {
    expect(ofKind(TILES.increase)).toBe(shaped('INC'));
    expect(ofKind(TILES.decrease)).toBe(shaped('DEC'));
    expect(ofKind(TILES.plain)).toBe(ringStitches + operations.length);
  }

  // Tiles meet along every line from a stitch to one that it is worked into.
  const joined = new Set(tiles.flatMap(sidesOf).map(([a, b]) => keyOf(a, b)));
  const loose = stitches.filter(({ parents }, i) =>
    parents.some((parent) => !joined.has(keyOf(parent, i)) && !joined.has(keyOf(i, parent))),
  );
  expect(loose).toEqual([]);
}

function made(design: Design): Extract<Generation, { ok: true }> {
  const generation = generate(design);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  return generation;
}

describe('squares and triangles', () => {
  it.each([...SHAPES, MUSHROOM_HAT])('cover $name once and leave no gap', (shape) => {
    expectFabric(made(shape).pattern);
  });

  it('cover any shape that has a pattern', async () => {
    await fc.assert(
      fc.property(anySmallDesign, (shape) => {
        const generation = generate(shape);
        if (generation.ok) expectFabric(generation.pattern);
      }),
      { numRuns: 50 },
    );
  });

  it.each([
    ['nothing after the ring', []],
    ['an increase first', steps('INC 4 PLAIN')],
    ['a decrease first', steps('DEC 3 PLAIN')],
    ['increases next to each other', steps('5 INC 10 INC 3 PLAIN')],
    ['decreases next to each other', steps('5 INC 5 DEC 2 PLAIN')],
    ['an increase over an increase', steps('INC 4 PLAIN INC INC 3 PLAIN')],
    ['a decrease over a decrease', steps('5 INC DEC 8 PLAIN DEC 2 PLAIN')],
    ['a decrease between increases', steps('5 INC INC DEC INC 6 PLAIN')],
    ['a decrease across the marker', steps('4 PLAIN DEC 3 PLAIN')],
    ['fewer stitches than expected', [...steps('5 PLAIN'), [2, 0] as const, ...steps('3 PLAIN')]],
    ['more stitches than expected', [...steps('5 PLAIN'), [0, 3] as const, ...steps('9 PLAIN')]],
  ])('join where there is %s', (_, operations) => {
    const pattern = handMade(5, operations);
    for (const start of ['magic-ring', 'chain'] as const) {
      for (const end of ['open', 'closed'] as const) expectFabric({ ...pattern, start, end });
    }
  });
});

it('gives an increase one corner below and a side above, and a decrease the reverse', () => {
  // The ring is 0 to 4; the increase works 5 and 6 into 0, and the decrease 7 into 1 and 2.
  const net = layNet(handMade(5, steps('INC DEC')));
  const ofKind = (kind: number) => tilesOf(net).filter((_, i) => net.kinds[i] === kind);
  expect(ofKind(TILES.increase)).toEqual([[0, 5, 6]]);
  expect(ofKind(TILES.decrease)).toEqual([[1, 7, 2]]);
  // The squares lead from the stitch before to each of them.
  expect(tilesOf(net).filter((tile) => tile.length === 4)).toEqual([[0, 6, 7, 1]]);
});

describe('corners', () => {
  it('are where the stitches come out', () => {
    const generation = made(MUSHROOM_HAT);
    const places = placeNet(generation, layNet(generation.pattern));
    generation.pattern.stitches.forEach(({ approximated }, i) => {
      expect(places[i]).toEqual(approximated);
    });
  });

  it('put a chain on the edge that is drawn', () => {
    const generation = made(cylinder(40, 60));
    const { pattern } = generation;
    const net = layNet(pattern);
    const chain = placeNet(generation, net).slice(pattern.stitches.length);
    expect(chain).toHaveLength(40);
    for (const { x, y, z } of chain) {
      expect(Math.hypot(x, y)).toBeCloseTo((40 * 5.2) / (2 * Math.PI), 6);
      expect(z).toBeCloseTo(0, 9);
    }
  });

  const generations = [...SHAPES, MUSHROOM_HAT, WALLED_HAT].map(
    (shape) => [shape.name, shape] as const,
  );

  it.each(generations)('never turn a tile of %s over', (_, shape) => {
    const generation = made(shape);
    const net = layNet(generation.pattern);
    const places = placeNet(generation, net);
    const tiles = tilesOf(net);
    const facing = tiles.map((tile) => sizeAndFacing(tile.map((corner) => places[corner])));
    const around = places.map((): Mutable => [0, 0, 0]);
    tiles.forEach((tile, i) => {
      for (const corner of tile) for (const k of AXES) around[corner][k] += facing[i][k];
    });
    const { stitchWidth, rowHeight } = shape.gauge;
    const against = tiles.map((tile, i) => {
      const out: Mutable = [0, 0, 0];
      for (const corner of tile) for (const k of AXES) out[k] += around[corner][k];
      const [x, y, z] = facing[i];
      return -(out[0] * x + out[1] * y + out[2] * z) / Math.hypot(...out);
    });
    expect(Math.max(...against)).toBeLessThan(0.02 * stitchWidth * rowHeight);
  });

  // Seen along the axis these shapes cover every place once, and so do their tiles.
  it.each([
    cone(90, 120),
    cone(45, 160),
    ...SHAPES.filter(({ name }) => /square pyramid|growth/.test(name)),
  ])('never put one tile over another on $name', (shape) => {
    const generation = made(shape);
    const net = layNet(generation.pattern);
    const places = placeNet(generation, net).map((place) => ({ ...place, z: 0 }));
    const area = (ring: readonly number[]) =>
      sizeAndFacing(ring.map((corner) => places[corner]))[2];
    const areas = tilesOf(net).map(area);
    const all = areas.reduce((sum, one) => sum + one, 0);
    const [rim] = rimsOf(net);
    expect(Math.abs(all)).toBeCloseTo(Math.abs(area(rim)), 3);
    const { stitchWidth, rowHeight } = shape.gauge;
    const against = areas.map((one) => -Math.sign(all) * one);
    expect(Math.max(...against)).toBeLessThan(0.02 * stitchWidth * rowHeight);
  });
});

type Mutable = [number, number, number];
const AXES = [0, 1, 2] as const;

/** Half of the sum of cross products around it: as long as its area, at a right angle to it. */
function sizeAndFacing(corners: readonly Vec3[]): Mutable {
  const sum: Mutable = [0, 0, 0];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    sum[0] += (a.y * b.z - a.z * b.y) / 2;
    sum[1] += (a.z * b.x - a.x * b.z) / 2;
    sum[2] += (a.x * b.y - a.y * b.x) / 2;
  });
  return sum;
}
