import { type Design, generate } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import {
  addNode,
  measurePlacement,
  moveHandle,
  moveNode,
  moveSection,
  removeNode,
  resizeNode,
  setForm,
  setJoint,
  setOffset,
  setSection,
  setSectionEverywhere,
  spaceNodes,
} from '../src/shape/edits.ts';
import { nodesOf, positionsOf, type Shape, sketchOf } from '../src/shape/nodes.ts';
import { formOf } from '../src/shape/sections.ts';
import { isMirrorSymmetric } from '../src/shape/view.ts';

const designOf = (id: string): Design => {
  const found = STARTING_SHAPES.find((shape) => shape.id === id);
  if (found === undefined) throw new Error(id);
  return found.content.design;
};
const shapeOf = (id: string): Shape => designOf(id).shape;
const HAT = shapeOf('mushroom-hat');

const close = (a: { r: number; z: number }, b: { r: number; z: number }) =>
  Math.hypot(a.r - b.r, a.z - b.z);

function expectSamePlaces(actual: Shape, expected: Shape, except: readonly number[] = []) {
  const wanted = positionsOf(expected);
  positionsOf(actual).forEach((at, i) => {
    if (!except.includes(i)) expect(close(at, wanted[i]), `point ${i + 1}`).toBeLessThan(0.1);
  });
}

it.each(STARTING_SHAPES)(
  'gives a pattern without anything to worry about for $id',
  ({ content }) => {
    const generation = generate(content.design);
    const kinds = generation.diagnostics.map(({ kind }) => kind);
    expect(generation.ok).toBe(true);
    // Soft edges of a flat bottom and the wave of the brim are meant.
    expect(kinds.filter((kind) => kind !== 'crease' && kind !== 'ruffle')).toEqual([]);
  },
);

describe('moving a point', () => {
  it('leaves the others in place', () => {
    const vase = shapeOf('vase');
    const [, , belly] = positionsOf(vase);
    const moved = moveNode(vase, 2, { r: belly.r + 15, z: belly.z + 8 });
    expect(close(positionsOf(moved)[2], { r: belly.r + 15, z: belly.z + 8 })).toBeLessThan(0.1);
    expectSamePlaces(moved, vase, [2]);
  });

  it('sets a new fabric length where that is what is fixed', () => {
    const crown = positionsOf(HAT)[4];
    const moved = moveNode(HAT, 4, { r: crown.r, z: crown.z + 20 });
    expect(moved.segments[3].placement.kind).toBe('fabricLength');
    expect(moved.segments[3].placement.mm).toBeCloseTo(32, 1);
    // The brim keeps its fixed length, so it moves along.
    expect(moved.segments[4].placement).toEqual(HAT.segments[4].placement);
  });

  it('keeps the rest where it is when the first point moves', () => {
    const cone = shapeOf('cone');
    const moved = moveNode(cone, 0, { r: 10, z: -30 });
    expect(positionsOf(moved)[1].z).toBeCloseTo(210, 6);
    expect(positionsOf(moved)[0]).toEqual({ r: 10, z: 0 });
  });

  it('keeps straight sides straight and smooth points smooth', () => {
    const roundHat = shapeOf('round-hat');
    const moved = moveNode(roundHat, 1, { r: 70, z: 110 });
    expect(formOf(moved, 1).kind).toBe('straight');
    const slant = (Math.atan2(85 - 70, 165 - 110) * 180) / Math.PI;
    expect(nodesOf(moved)[1].tangent).toMatchObject({
      kind: 'tangent',
      angle: expect.closeTo(slant, 6),
    });
    const split = addNode(shapeOf('cone'), 0, 0.5);
    const bent = moveNode(split, 1, { r: 60, z: 90 });
    expect([formOf(bent, 0).kind, formOf(bent, 1).kind]).toEqual(['straight', 'straight']);
    expect(nodesOf(bent)[1].tangent.kind).toBe('corner');
  });

  it('keeps a quarter oval at right angles', () => {
    const wider = moveNode(shapeOf('ball'), 1, { r: 70, z: 40 });
    expect(formOf(wider, 0)).toMatchObject({ kind: 'oval', bulges: 'outward' });
    expect(formOf(wider, 1)).toMatchObject({ kind: 'oval', bulges: 'outward' });
    expect(nodesOf(wider)[1].tangent.kind).toBe('tangent');
  });

  it('widens a wall as a whole', () => {
    const roundHat = shapeOf('round-hat');
    const wider = moveSection(roundHat, 1, { r: 10, z: -5 });
    expect(positionsOf(wider).map(({ r }) => Math.round(r))).toEqual([0, 95, 95]);
    expect(positionsOf(wider).map(({ z }) => Math.round(z))).toEqual([0, 80, 160]);
    expect(formOf(wider, 0)).toMatchObject({ kind: 'oval', bulges: 'outward' });
    expect(formOf(wider, 1).kind).toBe('straight');
  });

  it('does not go past the centre line', () => {
    expect(positionsOf(moveNode(shapeOf('cone'), 1, { r: -20, z: 100 }))[1].r).toBe(0);
  });
});

describe('typing sizes', () => {
  it('moves everything behind along when a distance changes', () => {
    const longer = spaceNodes(HAT, 0, 350);
    const [before, after] = [positionsOf(HAT), positionsOf(longer)];
    expect(sketchOf(longer)[0].fabricMm).toBeCloseTo(350, 0);
    const shift = after[1].z - before[1].z;
    expect(shift).toBeGreaterThan(45);
    expect(after[6].z - before[6].z).toBeCloseTo(shift, 1);
  });

  it('changes the size alone', () => {
    const wider = resizeNode(shapeOf('ball'), 1, 400);
    expect(positionsOf(wider)[1].r * 2 * Math.PI).toBeCloseTo(400, 9);
    expect(positionsOf(wider)[2].z).toBeCloseTo(100, 9);
    expect(formOf(wider, 0)).toMatchObject({ kind: 'oval' });
  });

  it('states a distance as fabric length or height without moving anything', () => {
    const measured = measurePlacement(shapeOf('ball'), 0, 'fabricLength');
    expect(measured.segments[0].placement.mm).toBeCloseTo((50 * Math.PI) / 2, 1);
    expectSamePlaces(measured, shapeOf('ball'));
    expectSamePlaces(measurePlacement(HAT, 0, 'rise'), HAT);
  });
});

describe('forms of a section', () => {
  const cone = shapeOf('cone');

  it.each([
    { kind: 'round', bend: 30 },
    { kind: 'round', bend: -20 },
    { kind: 'oval', bulges: 'outward', isCircle: false },
    { kind: 'oval', bulges: 'inward', isCircle: false },
  ] as const)('are recognised after being chosen: %o', (form) => {
    const formed = setForm(cone, 0, form);
    const found = formOf(formed, 0);
    expect(found).toMatchObject(form.kind === 'round' ? { kind: 'round' } : form);
    if (found.kind === 'round' && form.kind === 'round')
      expect(found.bend).toBeCloseTo(form.bend, 6);
    expect(formOf(setForm(formed, 0, { kind: 'straight' }), 0).kind).toBe('straight');
  });

  it('puts every row of an arc on one circle', () => {
    const formed = setForm(cone, 0, { kind: 'round', bend: 40 });
    const { rows } = sketchOf(formed)[0];
    const at = (i: number) => ({ x: rows[i].radius, y: rows[i].z });
    const [a, b, c] = [at(0), at(16), at(32)];
    // Centre of the circle through three points.
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    const q = (p: typeof a) => p.x ** 2 + p.y ** 2;
    const x = (q(a) * (b.y - c.y) + q(b) * (c.y - a.y) + q(c) * (a.y - b.y)) / d;
    const y = (q(a) * (c.x - b.x) + q(b) * (a.x - c.x) + q(c) * (b.x - a.x)) / d;
    const radius = Math.hypot(a.x - x, a.y - y);
    for (let i = 0; i <= 32; i++) {
      expect(Math.hypot(at(i).x - x, at(i).y - y) / radius).toBeCloseTo(1, 3);
    }
  });

  it('continues a straight wall without a corner', () => {
    const joined = setJoint(shapeOf('basket'), 1, 'smooth');
    const hat = setForm(shapeOf('round-hat'), 0, { kind: 'round', bend: 10 });
    expect(nodesOf(joined)[1].tangent.kind).toBe('tangent');
    expect(formOf(hat, 1).kind).toBe('straight');
    expect(nodesOf(hat)[1].tangent).toMatchObject({ kind: 'tangent', angle: 0 });
  });
});

describe('bending with a handle', () => {
  it('turns both sides of a smooth point', () => {
    const vase = shapeOf('vase');
    const [, , , neck] = positionsOf(vase);
    const bent = moveHandle(vase, 3, 'out', { r: neck.r + 10, z: neck.z + 10 });
    expect(nodesOf(bent)[3].tangent).toMatchObject({ kind: 'tangent', angle: 45 });
    expectSamePlaces(bent, vase);
  });

  it('stays in line with a straight wall next to it', () => {
    const roundHat = shapeOf('round-hat');
    const [, edge] = positionsOf(roundHat);
    const bent = moveHandle(roundHat, 1, 'in', { r: edge.r + 30, z: edge.z - 30 });
    expect(formOf(bent, 1).kind).toBe('straight');
    expect(sketchOf(bent)[0].curve[2].r).toBeCloseTo(edge.r, 6);
    expect(sketchOf(bent)[0].curve[2].z).toBeCloseTo(edge.z - 30, 6);
  });

  it('makes a corner of a point in the middle of a straight side', () => {
    const split = addNode(shapeOf('cone'), 0, 0.5);
    const [, middle] = positionsOf(split);
    const bent = moveHandle(split, 1, 'out', { r: middle.r + 30, z: middle.z + 20 });
    expect(nodesOf(bent)[1].tangent.kind).toBe('corner');
    expect(formOf(bent, 0).kind).toBe('straight');
    expect(formOf(bent, 1).kind).toBe('free');
  });
});

describe('adding and removing points', () => {
  it.each(STARTING_SHAPES)('keeps the shape of $id when a point is added', ({ content }) => {
    const { shape } = content.design;
    shape.segments.forEach((_, segment) => {
      const split = addNode(shape, segment, 0.3);
      expect(split.segments).toHaveLength(shape.segments.length + 1);
      const before = sketchOf(shape)[segment];
      const after = [...sketchOf(split)[segment].rows, ...sketchOf(split)[segment + 1].rows];
      for (const { radius, z } of before.rows) {
        const nearest = Math.min(
          ...after.map((row) => close({ r: row.radius, z: row.z }, { r: radius, z })),
        );
        expect(nearest).toBeLessThan(before.fabricMm / 30);
      }
      const total = (made: Shape) =>
        sketchOf(made).reduce((sum, { fabricMm }) => sum + fabricMm, 0);
      expect(total(split)).toBeCloseTo(total(shape), 0);
    });
  });

  it('puts a removed point back in line', () => {
    const cone = shapeOf('cone');
    const back = removeNode(addNode(cone, 0, 0.5), 1);
    expectSamePlaces(back, cone);
    expect(formOf(back, 0).kind).toBe('straight');
  });

  it('can remove the first and the last point', () => {
    const vase = shapeOf('vase');
    expect(positionsOf(removeNode(vase, 0))[0].r).toBeCloseTo(30, 6);
    expect(removeNode(vase, 4).segments).toHaveLength(3);
  });
});

describe('a shape', () => {
  const vase = shapeOf('vase');
  const shifted = (shape: Shape, ...by: readonly [number, number][]) =>
    by.reduce((next, [x, y], i) => setOffset(next, i + 1, { x, y }), shape);
  const oval = setSectionEverywhere(vase, { aspect: 1.5, twist: 30 });
  const lobed = setSectionEverywhere({ ...vase, lobes: 5 }, { lobeDepth: 0.2 });
  const slope = Math.tan(Math.PI / 6);

  it.each([
    ['round', vase],
    ['round and shifted in one direction', shifted(vase, [5, 10], [-10, -20])],
    ['oval and turned', oval],
    ['oval and shifted along it', shifted(oval, [20, 20 * slope])],
    ['lobed and shifted along a lobe', shifted(lobed, [20, 0])],
  ])('that is %s is its own mirror image', (_, shape) => {
    expect(isMirrorSymmetric(shape)).toBe(true);
  });

  it.each([
    ['round and shifted in two directions', shifted(vase, [10, 0], [0, 10])],
    ['twisted', setSection(oval, 2, { twist: 60 })],
    ['oval and shifted at a slant to it', shifted(oval, [20, 0])],
    ['of five lobes and shifted at a right angle to one', shifted(lobed, [0, 20])],
  ])('that is %s is not its own mirror image', (_, shape) => {
    expect(isMirrorSymmetric(shape)).toBe(false);
  });
});
