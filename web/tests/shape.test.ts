import {
  type Design,
  directionsOf,
  generate,
  type Join,
  joinObstacle,
  parseDesign,
  partNames,
  type SideCurve,
} from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import {
  addNode,
  addPart,
  arcOf,
  canBeOval,
  drawnHandle,
  fabricOf,
  hasRoomFor,
  hasRoomToTurn,
  measurePlacement,
  moveHandle,
  moveNode,
  moveSection,
  removeNode,
  removePart,
  reshaped,
  resizeEven,
  resizeNode,
  riseOf,
  setCurve,
  setFabricLength,
  setFullness,
  setJoin,
  setOffset,
  setRise,
  setSectionEverywhere,
  spaceNodes,
  turnOver,
  withPartsOf,
} from '../src/shape/edits.ts';
import { nodesOf, positionsOf, type Shape, sketchOf, withSegment } from '../src/shape/nodes.ts';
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

/** The furthest that a place on one shape is from the other. */
function largestMove(before: Shape, after: Shape): number {
  const places = (shape: Shape) =>
    sketchOf(shape).flatMap(({ rows }) => rows.map(({ radius, z }) => ({ r: radius, z })));
  const others = places(after);
  return Math.max(...places(before).map((at) => Math.min(...others.map((to) => close(at, to)))));
}

const kindsOf = (shape: Shape) => shape.segments.map(({ curve }) => curve.kind);
const joinsOf = (shape: Shape) => sketchOf(shape).map(({ join }) => join);

/** Direction in which a side arrives at a point, or leaves it. */
const directionAt = (shape: Shape, index: number, side: 'in' | 'out') =>
  directionsOf(sketchOf(shape)[side === 'in' ? index - 1 : index].curve)[side];

/** Repeatable numbers, evenly spread between two limits. */
function randomFrom(seed: number) {
  let state = seed;
  return (from: number, to: number) => {
    state = (state * 48271 + 11) % 2147483647;
    return from + ((to - from) * state) / 2147483647;
  };
}

/** How far places on the arcs of a shape are off the circles through their ends and middles. */
function offCircle(shape: Shape): number {
  const errors = sketchOf(shape).flatMap(({ curve, rows }, segment) => {
    if (shape.segments[segment].curve.kind !== 'round') return [];
    const chord = close(curve[0], curve[curve.length - 1]);
    const places = rows.map(({ radius, z }) => ({ x: radius, y: z }));
    const [a, b, c] = [places[0], places[places.length >> 1], places[places.length - 1]];
    const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
    // Without any bend it is a straight line.
    if (Math.abs(d) < 1e-3 * chord ** 2) return [];
    const q = (p: typeof a) => p.x ** 2 + p.y ** 2;
    const x = (q(a) * (b.y - c.y) + q(b) * (c.y - a.y) + q(c) * (a.y - b.y)) / d;
    const y = (q(a) * (c.x - b.x) + q(b) * (a.x - c.x) + q(c) * (b.x - a.x)) / d;
    const circle = Math.hypot(a.x - x, a.y - y);
    return places.map((p) => Math.abs(Math.hypot(p.x - x, p.y - y) / circle - 1));
  });
  return Math.max(0, ...errors);
}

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
    expect(kinds).toEqual([]);
  },
);

it.each([
  ['crown', 3, 560],
  ['shoulder', 2, 240],
  ['antenna', 1, 80],
])('keeps the opening of the hat upright when its %s ends wider', (_, node, mm) => {
  const wider = resizeNode(HAT, node, mm);
  expect(Math.abs(directionAt(wider, 3, 'in'))).toBeLessThan(2);
  expect(joinsOf(wider).slice(0, 3)).toEqual(['smooth', 'smooth', 'smooth']);
});

describe('moving a point', () => {
  it('takes what follows along and leaves what comes before', () => {
    const vase = shapeOf('vase');
    const before = positionsOf(vase);
    const [, , belly] = before;
    const after = positionsOf(moveNode(vase, 2, { r: belly.r + 15, z: belly.z + 8 }));
    expect(after).toEqual(
      before.map(({ r, z }, i) => ({
        r: expect.closeTo(i === 2 ? r + 15 : r, 6),
        z: expect.closeTo(i < 2 ? z : z + 8, 6),
      })),
    );
  });

  it('puts it where it is wanted also beside fixed lengths, and nothing before it moves', () => {
    const roundHat = measurePlacement(shapeOf('round-hat'), 0, 'fabricLength');
    const [, , rim] = positionsOf(roundHat);
    const to = { r: rim.r + 20, z: rim.z + 1 };
    const dragged = moveNode(roundHat, 2, to);
    expectSamePlaces(dragged, roundHat, [2]);
    expect(close(positionsOf(dragged)[2], to)).toBeLessThan(0.1);
    expect(dragged.segments[0].placement.kind).toBe('fabricLength');

    const pick = randomFrom(11);
    for (let run = 0; run < 120; run++) {
      const { shape } = STARTING_SHAPES[run % STARTING_SHAPES.length].content.design;
      const fixed = shape.segments.reduce(
        (next, _, i) => (pick(0, 1) < 0.6 ? measurePlacement(next, i, 'fabricLength') : next),
        shape,
      );
      const index = 1 + Math.floor(pick(0, shape.segments.length));
      const at = positionsOf(fixed)[index];
      const wanted = { r: Math.max(5, at.r + pick(-30, 30)), z: at.z + pick(-15, 15) };
      const places = positionsOf(moveNode(fixed, index, wanted));
      expect(close(places[index], wanted), `run ${run}`).toBeLessThan(0.3);
      places.slice(0, index).forEach((place, i) => {
        expect(close(place, positionsOf(fixed)[i]), `run ${run}, point ${i + 1}`).toBeLessThan(0.3);
      });
    }
  });

  it('sets a new fabric length where that is what is fixed', () => {
    const walled = [0, 1].reduce(
      (shape, part) => measurePlacement(shape, part, 'fabricLength'),
      addPart(shapeOf('round-hat')),
    );
    const wall = positionsOf(walled)[2];
    const moved = moveNode(walled, 2, { r: wall.r, z: wall.z + 20 });
    expect(moved.segments[1].placement.kind).toBe('fabricLength');
    expect(moved.segments[1].placement.mm).toBeCloseTo(100, 1);
    expect(moved.segments[2].placement).toEqual(walled.segments[2].placement);
  });

  it('keeps the rest where it is when the first point moves', () => {
    const cone = shapeOf('cone');
    const moved = moveNode(cone, 0, { r: 10, z: -30 });
    expect(positionsOf(moved)[1].z).toBeCloseTo(210, 6);
    expect(positionsOf(moved)[0]).toEqual({ r: 10, z: 0 });
  });

  it('keeps what the sides are and turns a dome with the wall that it runs into', () => {
    const moved = moveNode(shapeOf('round-hat'), 2, { r: 100, z: 165 });
    expect(kindsOf(moved)).toEqual(['oval', 'straight']);
    const slant = (Math.atan2(100 - 85, 165 - 85) * 180) / Math.PI;
    expect(directionAt(moved, 1, 'in')).toBeCloseTo(slant, 6);
    expect(directionAt(moved, 1, 'out')).toBeCloseTo(slant, 6);
  });

  it('draws a corner where a smooth join is out of reach, and joins again once it is not', () => {
    const roundHat = shapeOf('round-hat');
    // The wall runs outward at a flatter angle than an oval could end in.
    const spread = moveNode(roundHat, 2, { r: 300, z: 90 });
    expect(joinsOf(spread)[0]).toBe('corner');
    expect(kindsOf(spread)).toEqual(['oval', 'straight']);
    const back = moveNode(spread, 2, { r: 85, z: 165 });
    expect(joinsOf(back)[0]).toBe('smooth');
    expectSamePlaces(back, roundHat);
  });

  it('bends both halves of a straight side', () => {
    const split = addNode(shapeOf('cone'), 0, 0.5);
    const bent = moveNode(split, 1, { r: 60, z: 90 });
    expect(kindsOf(bent)).toEqual(['straight', 'straight']);
    expect(joinsOf(bent)[0]).toBe('corner');
  });

  it('keeps a quarter oval at right angles', () => {
    const wider = moveNode(shapeOf('ball'), 1, { r: 70, z: 40 });
    expect(kindsOf(wider)).toEqual(['oval', 'oval']);
    expect(directionAt(wider, 0, 'out')).toBeCloseTo(90, 6);
    expect(directionAt(wider, 1, 'in')).toBeCloseTo(0, 6);
    expect(directionAt(wider, 2, 'in')).toBeCloseTo(-90, 6);
  });

  it('widens a wall as a whole', () => {
    const roundHat = shapeOf('round-hat');
    const wider = moveSection(roundHat, 1, { r: 10, z: -5 });
    expect(positionsOf(wider).map(({ r }) => Math.round(r))).toEqual([0, 95, 95]);
    expect(positionsOf(wider).map(({ z }) => Math.round(z))).toEqual([0, 80, 160]);
    expect(kindsOf(wider)).toEqual(['oval', 'straight']);
  });

  it('does not go past the centre line', () => {
    expect(positionsOf(moveNode(shapeOf('cone'), 1, { r: -20, z: 100 }))[1].r).toBe(0);
  });
});

describe('typing sizes', () => {
  it('moves everything behind along when a distance changes', () => {
    const hat = measurePlacement(HAT, 0, 'fabricLength');
    const longer = spaceNodes(hat, 0, 350);
    const [before, after] = [positionsOf(hat), positionsOf(longer)];
    expect(sketchOf(longer)[0].fabricMm).toBeCloseTo(350, 0);
    const shift = after[1].z - before[1].z;
    expect(shift).toBeGreaterThan(45);
    expect(after[4].z - before[4].z).toBeCloseTo(shift, 1);
  });

  it('changes the size alone', () => {
    const wider = resizeNode(shapeOf('ball'), 1, 400);
    expect(positionsOf(wider)[1].r * 2 * Math.PI).toBeCloseTo(400, 9);
    expect(positionsOf(wider)[2].z).toBeCloseTo(100, 9);
    expect(kindsOf(wider)).toEqual(['oval', 'oval']);
  });

  it('keeps the length or the height that was set last when a size changes', () => {
    const long = setFabricLength(HAT, 2, 120);
    expect(fabricOf(long, 2)).toBeCloseTo(120, 1);
    expect(fabricOf(resizeNode(long, 3, 480), 2)).toBeCloseTo(120, 1);
    const high = setRise(long, 2, 90);
    expect(riseOf(high, 2)).toBeCloseTo(90, 9);
    expect(riseOf(resizeNode(high, 3, 480), 2)).toBeCloseTo(90, 9);
  });

  it('states a distance as fabric length or height without moving anything', () => {
    const measured = measurePlacement(shapeOf('ball'), 0, 'fabricLength');
    expect(measured.segments[0].placement.mm).toBeCloseTo((50 * Math.PI) / 2, 1);
    expectSamePlaces(measured, shapeOf('ball'));
    const back = measurePlacement(measured, 0, 'rise');
    expect(back.segments[0].placement).toEqual({ kind: 'rise', mm: expect.closeTo(50, 1) });
    expectSamePlaces(back, measured);
  });
});

describe('a length that is fixed', () => {
  const KINDS: readonly SideCurve['kind'][] = ['straight', 'round', 'oval', 'free'];
  const JOINS: readonly Join[] = ['corner', 'smooth', 'extra-smooth'];

  it.each(STARTING_SHAPES)('stays what it is when a curve or a join of $id changes', (starting) => {
    const { shape } = starting.content.design;
    const fixed = shape.segments.reduce(
      (next, _, segment) => measurePlacement(next, segment, 'fabricLength'),
      shape,
    );
    const changed = fixed.segments.flatMap((_, segment) => {
      const curved = KINDS.filter((kind) => kind !== 'oval' || canBeOval(fixed, segment))
        .filter((kind) => hasRoomFor(fixed, segment, kind))
        .map((kind) => setCurve(fixed, segment, kind));
      const turned = curved.filter((next) => hasRoomToTurn(next, segment));
      const joined = segment === 0 ? [] : JOINS.map((join) => setJoin(fixed, segment, join));
      return [...curved, ...turned.map((next) => turnOver(next, segment)), ...joined];
    });
    for (const next of changed) {
      next.segments.forEach(({ placement }, segment) => {
        const { mm } = fixed.segments[segment].placement;
        const [from, to] = positionsOf(fixed).slice(segment);
        // A flat part with an edge as far out can only become a curve that is longer.
        const isFlat = Math.abs(to.r - from.r) >= mm - 0.01;
        const { fabricMm } = sketchOf(next)[segment];
        if (placement.kind === 'fabricLength') {
          expect(placement.mm).toBe(mm);
          expect(Math.abs(fabricMm - mm)).toBeLessThan(0.02);
        } else {
          expect(isFlat).toBe(true);
          expect(fabricMm).toBeGreaterThan(mm);
          expect(placement.mm).toBeCloseTo(riseOf(fixed, segment), 6);
        }
      });
    }
  });

  it.each(STARTING_SHAPES)('is back once all curves of a part of $id were tried', (starting) => {
    const { shape } = starting.content.design;
    shape.segments.forEach((_, segment) => {
      for (const kind of ['fabricLength', 'rise'] as const) {
        const straight = setCurve(measurePlacement(shape, segment, kind), segment, 'straight');
        const tried = KINDS.filter((curve) => curve !== 'oval' || canBeOval(straight, segment))
          .filter((curve) => hasRoomFor(straight, segment, curve))
          .reduce((next, curve) => setCurve(next, segment, curve), straight);
        const back = setCurve(tried, segment, 'straight');
        expect(fabricOf(back, segment)).toBeCloseTo(fabricOf(straight, segment), 1);
        expect(riseOf(back, segment)).toBeCloseTo(riseOf(straight, segment), 1);
      }
    });
  });

  it('gives way to the height where an arc is bent too far for it', () => {
    const basket = setCurve(shapeOf('basket'), 0, 'round');
    const fixed = measurePlacement(basket, 0, 'fabricLength');
    const end = drawnHandle(fixed, 1, 'in')?.to ?? { r: 0, z: 0 };
    const bent = moveHandle(fixed, 1, 'in', { r: end.r, z: end.z + 20 });
    expect(bent.segments[0].placement).toEqual({ kind: 'rise', mm: riseOf(fixed, 0) });
  });

  it('stays what it is when an arc is bent by its handle', () => {
    const ball = measurePlacement(shapeOf('ball'), 1, 'fabricLength');
    const arc = setCurve(setJoin(ball, 1, 'corner'), 1, 'round');
    const end = drawnHandle(arc, 2, 'in')?.to ?? { r: 0, z: 0 };
    const bent = moveHandle(arc, 2, 'in', { r: end.r, z: end.z - 5 });
    expect(arcOf(bent, 1)?.bend).not.toBeCloseTo(arcOf(arc, 1)?.bend ?? 0, 0);
    expect(sketchOf(bent)[1].fabricMm).toBeCloseTo(fabricOf(ball, 1), 1);
  });
});

describe('a part whose ends are equally wide', () => {
  const roundHat = shapeOf('round-hat');
  const across = (shape: Shape) => positionsOf(shape).map(({ r }) => Math.round(2 * r));

  it('stays so when the point where it begins is sized or dragged', () => {
    expect(across(resizeEven(roundHat, 1, 200 * Math.PI))).toEqual([0, 200, 200]);
    expect(across(moveNode(roundHat, 1, { r: 100, z: 85 }))).toEqual([0, 200, 200]);
    const split = addNode(roundHat, 1, 0.5);
    expect(across(resizeEven(split, 1, 200 * Math.PI))).toEqual([0, 200, 200, 200]);
  });

  it('has its end sized and dragged on its own', () => {
    expect(across(resizeEven(roundHat, 2, 200 * Math.PI))).toEqual([0, 170, 200]);
    expect(across(moveNode(roundHat, 2, { r: 100, z: 165 }))).toEqual([0, 170, 200]);
  });

  it('keeps its end where the point where it begins closes', () => {
    const closed = resizeEven(roundHat, 1, 0);
    expect(across(closed)).toEqual([0, 0, 170]);
    expect(across(resizeEven(closed, 1, 170 * Math.PI))).toEqual([0, 170, 170]);
    expect(across(moveNode(roundHat, 1, { r: 0, z: 85 }))).toEqual([0, 0, 170]);
  });

  it('stays so when its side is dragged', () => {
    expect(across(moveSection(roundHat, 1, { r: 15, z: 0 }))).toEqual([0, 200, 200]);
  });
});

const KINDS = ['straight', 'round', 'oval', 'free'] as const;

/** How far each side is from where it was, both in place. */
const sideMoves = (before: Shape, after: Shape): number[] =>
  sketchOf(before).map(({ rows }, segment) => {
    const lines = [rows, sketchOf(after)[segment].rows].map((side) =>
      side.map(({ radius, z }) => ({ r: radius, z })),
    );
    const furthest = ([from, to]: typeof lines) =>
      Math.max(...from.map((at) => Math.min(...to.map((other) => close(at, other)))));
    return Math.max(furthest(lines), furthest(lines.toReversed()));
  });

/** How often the side of a shape crosses itself. */
function crossings(shape: Shape): number {
  const places = sketchOf(shape).flatMap(({ rows }) => rows.map(({ radius, z }) => [radius, z]));
  const turns = (a: number[], b: number[], c: number[]) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let count = 0;
  for (let i = 1; i < places.length; i++) {
    for (let k = i + 2; k < places.length; k++) {
      const [a, b, c, d] = [places[i - 1], places[i], places[k - 1], places[k]];
      if (turns(a, b, c) * turns(a, b, d) < 0 && turns(c, d, a) * turns(c, d, b) < 0) count++;
    }
  }
  return count;
}

const isWorkable = (design: Design) => generate(design).ok;

describe('the kind of a side', () => {
  const round = reshaped(shapeOf('cone'), 0, { kind: 'round', bend: 40 });

  it.each(['straight', 'round', 'oval', 'free'] as const)('stays %s in any edit', (kind) => {
    const pick = randomFrom(kind.length);
    for (let run = 0; run < 40; run++) {
      const { shape } = STARTING_SHAPES[run % STARTING_SHAPES.length].content.design;
      const segment = Math.floor(pick(0, shape.segments.length));
      let edited = setCurve(shape, segment, kind);
      const kinds = kindsOf(edited);
      const joins = nodesOf(edited).map(({ join }) => join);
      for (let step = 0; step < 10; step++) {
        const index = Math.floor(pick(0, shape.segments.length + 1));
        const section = Math.floor(pick(0, shape.segments.length));
        const at = positionsOf(edited)[index];
        const edits = [
          () => moveNode(edited, index, { r: at.r + pick(-60, 60), z: at.z + pick(-60, 60) }),
          () => moveSection(edited, section, { r: pick(-40, 40), z: pick(-40, 40) }),
          () => resizeNode(edited, index, pick(0, 900)),
          () => spaceNodes(edited, section, pick(5, 200)),
          () => measurePlacement(edited, section, step % 2 === 0 ? 'rise' : 'fabricLength'),
        ];
        edited = edits[Math.floor(pick(0, edits.length))]();
      }
      expect(kindsOf(edited)).toEqual(kinds);
      expect(nodesOf(edited).map(({ join }) => join)).toEqual(joins);
      expect(offCircle(edited)).toBeLessThan(4e-3);
    }
  });

  it.each(STARTING_SHAPES)('changes nothing else of $id when it is chosen', ({ content }) => {
    const { design } = content;
    const choose = (before: Shape, segment: number, kind: SideCurve['kind'], what: string) => {
      const chosen = setCurve(before, segment, kind);
      expect(chosen.segments[segment].curve.kind, what).toBe(kind);
      expect(sideMoves(design.shape, chosen).with(segment, 0), what).toEqual(
        design.shape.segments.map(() => expect.closeTo(0, 1)),
      );
      expect(isWorkable({ ...design, shape: chosen }), what).toBe(true);
      return chosen;
    };
    design.shape.segments.forEach((_, segment) => {
      const kinds = KINDS.filter((kind) => kind !== 'oval' || canBeOval(design.shape, segment));
      for (const first of kinds) {
        const once = choose(design.shape, segment, first, `side ${segment + 1} ${first}`);
        for (const then of kinds) {
          choose(once, segment, then, `side ${segment + 1} ${first}, then ${then}`);
        }
      }
    });
  });

  it.each(STARTING_SHAPES)('leaves the parts of $id that are begun', ({ content }) => {
    const { shape } = content.design;
    for (let begun = 1; begun < shape.segments.length; begun++) {
      for (let segment = begun; segment < shape.segments.length; segment++) {
        for (const kind of KINDS) {
          if (kind === 'oval' && !canBeOval(shape, segment)) continue;
          const what = `side ${segment + 1} ${kind} after ${begun}`;
          expect(hasRoomFor(shape, segment, kind), what).toBe(true);
          const chosen = withPartsOf(shape, setCurve(shape, segment, kind), begun)!;
          expect(chosen.segments[segment].curve.kind, what).toBe(kind);
          expect(sideMoves(shape, chosen).with(segment, 0), what).toEqual(
            shape.segments.map(() => expect.closeTo(0, 1)),
          );
        }
      }
    }
  });

  it('is not offered where the side would run through another or the centre line', () => {
    const antenna = setCurve(HAT, 0, 'oval');
    expect(antenna.segments[0].curve).toEqual({ kind: 'oval', bulges: 'outward' });
    expect(hasRoomToTurn(antenna, 0)).toBe(false);
    expect(turnOver(antenna, 0)).toBe(antenna);
    expect(hasRoomToTurn(setCurve(HAT, 1, 'oval'), 1)).toBe(true);
  });

  it('never makes the side of a shape cross itself or the centre line', () => {
    const pick = randomFrom(11);
    for (let run = 0; run < 300; run++) {
      let shape = shapeOf('vase');
      for (let index = 1; index < 5; index++) {
        shape = moveNode(shape, index, {
          r: pick(5, 90),
          z: positionsOf(shape)[index].z + pick(-60, 60),
        });
      }
      shape = shape.segments.reduce(
        (next, _, i) => withSegment(next, i, { curve: { kind: 'straight' } }),
        shape,
      );
      if (crossings(shape) > 0) continue;
      const segment = run % 4;
      for (const kind of ['round', 'oval'] as const) {
        if (kind === 'oval' && !canBeOval(shape, segment)) continue;
        const chosen = setCurve(shape, segment, kind);
        const what = `run ${run}, ${kind}`;
        expect(chosen === shape, what).toBe(!hasRoomFor(shape, segment, kind));
        for (const made of [chosen, turnOver(chosen, segment)]) {
          expect(crossings(made), what).toBe(0);
          expect(
            Math.min(...sketchOf(made)[segment].rows.map(({ radius }) => radius)),
            what,
          ).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('is smooth again at a point where the sides run on as before', () => {
    const ball = shapeOf('ball');
    for (const segment of [0, 1]) {
      const back = setCurve(setCurve(ball, segment, 'straight'), segment, 'oval');
      expect(joinsOf(back)[0]).toBe('smooth');
      expect(sideMoves(ball, back)).toEqual([expect.closeTo(0, 6), expect.closeTo(0, 6)]);
    }
  });

  it('keeps a corner that was chosen where the sides run on', () => {
    const cornered = setJoin(shapeOf('ball'), 1, 'corner');
    expect(joinsOf(setCurve(cornered, 0, 'free'))[0]).toBe('corner');
  });

  it('joins a side to a wall again when it returns to a type that can', () => {
    const straight = setCurve(shapeOf('round-hat'), 0, 'straight');
    expect(joinsOf(straight)[0]).toBe('corner');
    expect(joinsOf(setCurve(straight, 0, 'free'))[0]).toBe('smooth');
  });

  it('bulges to the side where the corners are gentler when a straight side is bent', () => {
    const back = setCurve(setCurve(HAT, 1, 'straight'), 1, 'oval');
    expect(back.segments[1].curve).toEqual({ kind: 'oval', bulges: 'inward' });
  });

  it('bulges the other way without moving the sides beside it', () => {
    const oval = setCurve(HAT, 1, 'oval');
    const over = turnOver(oval, 1);
    expect(over.segments[1].curve).toEqual({ kind: 'oval', bulges: 'outward' });
    expect(sideMoves(HAT, over).with(1, 0)).toEqual(HAT.segments.map(() => expect.closeTo(0, 1)));
  });

  it('keeps the curve of a side that is set free', () => {
    for (const shape of [round, shapeOf('ball'), shapeOf('round-hat')]) {
      const free = setCurve(shape, 0, 'free');
      sketchOf(free)[0].rows.forEach(({ radius, z }, i) => {
        const row = sketchOf(shape)[0].rows[i];
        expect(close({ r: radius, z }, { r: row.radius, z: row.z })).toBeLessThan(1e-6);
      });
    }
  });

  it('says whether an arc has a bend of its own', () => {
    expect(arcOf(round, 0)).toEqual({ bend: expect.closeTo(40, 6), isOwn: true });
    const dome = setCurve(shapeOf('round-hat'), 0, 'round');
    expect(arcOf(dome, 0)).toEqual({ bend: expect.closeTo(45, 6), isOwn: false });
  });
});

describe('joining two sides', () => {
  it('continues a straight wall without a corner', () => {
    const free = setCurve(shapeOf('basket'), 0, 'free');
    expect(joinsOf(free)[0]).toBe('corner');
    const joined = setJoin(free, 1, 'smooth');
    expect(joinsOf(joined)[0]).toBe('smooth');
    expect(directionAt(joined, 1, 'in')).toBeCloseTo(directionAt(free, 1, 'out'), 6);
  });

  /** A long slender side whose handles are long enough to swing through the centre line. */
  const swinging = withSegment(HAT, 0, {
    curve: { kind: 'free', out: { angle: 0.6, reach: 0.4 }, in: { angle: 3, reach: 0.35 } },
  });

  it.each([
    ...STARTING_SHAPES.map(({ id, content }) => [id, content.design.shape] as const),
    ['a hat with a swinging antenna', swinging] as const,
  ])('keeps %s workable and free of loops after any choice of sides', (id, shape) => {
    const design = STARTING_SHAPES.find((one) => one.id === id)?.content.design ?? designOf('cone');
    shape.segments.forEach((_, segment) => {
      for (const kind of KINDS) {
        if (kind === 'oval' && !canBeOval(shape, segment)) continue;
        const chosen = setCurve(shape, segment, kind);
        for (const node of [segment, segment + 1]) {
          for (const join of ['smooth', 'extra-smooth'] as const) {
            if (joinObstacle({ shape: chosen }, node, join) !== null) continue;
            const joined = setJoin(chosen, node, join);
            const what = `side ${segment + 1} ${kind}, point ${node + 1} ${join}`;
            expect(isWorkable({ ...design, shape: joined }), what).toBe(true);
            expect(crossings(joined), what).toBe(0);
          }
        }
      }
    });
  });

  it('pulls a handle in where the side would swing through the centre line', () => {
    const cornered = setCurve(swinging, 1, 'straight');
    const joined = setJoin(cornered, 1, 'smooth');
    expect(joinsOf(joined)[0]).toBe('smooth');
    expect(Math.min(...sketchOf(joined)[0].rows.map(({ radius }) => radius))).toBeGreaterThan(2);
  });

  it('leaves everything as it is where an arc could only follow through the centre line', () => {
    const round = setCurve(setCurve(HAT, 1, 'straight'), 0, 'round');
    expect(setJoin(round, 1, 'smooth')).toBe(round);
  });

  it('leaves the curves as they are when a point becomes a corner', () => {
    const { shape } = designOf('vase');
    const cornered = setJoin(shape, 3, 'corner');
    expect(joinsOf(cornered)[2]).toBe('corner');
    for (const side of ['in', 'out'] as const) {
      expect(directionAt(cornered, 3, side)).toBeCloseTo(directionAt(shape, 3, side), 6);
    }
    const bent = moveHandle(cornered, 3, 'out', { r: 60, z: 150 });
    expect(directionAt(bent, 3, 'in')).toBeCloseTo(directionAt(shape, 3, 'in'), 6);
  });
});

describe('bending with a handle', () => {
  it('turns both sides of a smooth point', () => {
    const vase = shapeOf('vase');
    const [, , , neck] = positionsOf(vase);
    const bent = moveHandle(vase, 3, 'out', { r: neck.r + 10, z: neck.z + 10 });
    expect(directionAt(bent, 3, 'in')).toBeCloseTo(45, 6);
    expect(directionAt(bent, 3, 'out')).toBeCloseTo(45, 6);
    expectSamePlaces(bent, vase);
  });

  it('stays in line with a straight wall next to it', () => {
    const free = setCurve(shapeOf('round-hat'), 0, 'free');
    const [, edge] = positionsOf(free);
    const bent = moveHandle(free, 1, 'in', { r: edge.r + 30, z: edge.z - 30 });
    expect(kindsOf(bent)).toEqual(['free', 'straight']);
    expect(drawnHandle(bent, 1, 'in')!.to).toEqual({
      r: expect.closeTo(edge.r, 6),
      z: expect.closeTo(edge.z - 30, 6),
    });
  });

  it('is not for straight sides', () => {
    const cone = shapeOf('cone');
    expect(drawnHandle(cone, 0, 'out')).toBeNull();
    expect(moveHandle(cone, 0, 'out', { r: 30, z: 20 })).toBe(cone);
  });

  it.each(['in', 'out'] as const)(
    'gives a round side the bend that its %s end is pulled to',
    (end) => {
      const round = setCurve(shapeOf('cone'), 0, 'round');
      const node = end === 'out' ? 0 : 1;
      const { from, to } = drawnHandle(round, node, end)!;
      // Left alone it stays as it is.
      expect(directionAt(moveHandle(round, node, end, to), node, end)).toBeCloseTo(
        directionAt(round, node, end),
        6,
      );
      const sign = end === 'out' ? 1 : -1;
      const bent = moveHandle(round, node, end, { r: from.r + sign * 30, z: from.z + sign * 30 });
      expect(directionAt(bent, node, end)).toBeCloseTo(45, 6);
      expect(kindsOf(bent)).toEqual(['round']);
      expectSamePlaces(bent, round);
    },
  );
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

  it('adds no point beyond the centre line', () => {
    const free = setCurve(shapeOf('cone'), 0, 'free');
    const crossing = moveHandle(free, 0, 'out', { r: -200, z: 60 });
    expect(Math.min(...sketchOf(crossing)[0].rows.map(({ radius }) => radius))).toBeLessThan(-10);
    const design = { ...designOf('cone'), shape: addNode(crossing, 0, 0.3) };
    expect(parseDesign(design)).toEqual({ ok: true, design });
  });

  /** A dome that cannot turn as far as the wall behind it leans in. */
  const tooSteep = (kind: 'round' | 'oval') => {
    const hat = setCurve(shapeOf('round-hat'), 0, kind);
    const [, , end] = positionsOf(hat);
    const leaning = moveNode(hat, 2, { r: 5, z: end.z - 78 });
    expect(joinsOf(leaning)[0]).toBe('corner');
    return leaning;
  };

  it.each(['round', 'oval'] as const)('keeps a %s side whose join is out of reach', (kind) => {
    const leaning = tooSteep(kind);
    expect(largestMove(leaning, addNode(leaning, 0, 0.5))).toBeLessThan(1);
    if (kind === 'round') {
      expect(largestMove(leaning, setJoin(leaning, 1, 'corner'))).toBeLessThan(1e-6);
    }
  });

  it.each(['round', 'oval'] as const)(
    'leaves a %s side at its limit when the wall that it cannot follow is split',
    (kind) => {
      const leaning = tooSteep(kind);
      const split = addNode(leaning, 1, 0.5);
      expect(largestMove(leaning, split)).toBeLessThan(1e-6);
      expect(nodesOf(split)[1].join).toBe('smooth');
    },
  );

  it('leaves the sides beyond as they are when a point is removed', () => {
    // Free sides that meet halfway between their handles.
    const bent = [0, 1, 2].reduce(
      (shape, segment) =>
        withSegment(shape, segment, {
          curve: {
            kind: 'free',
            out: { angle: 20 + 30 * segment, reach: 0.4 },
            in: { angle: -30 - 20 * segment, reach: 0.4 },
          },
        }),
      shapeOf('vase'),
    );
    const shape = setJoin(bent, 1, 'smooth');
    const removed = removeNode(shape, 2);
    sketchOf(removed)[0].rows.forEach(({ radius, z }, i) => {
      const row = sketchOf(shape)[0].rows[i];
      expect(close({ r: radius, z }, { r: row.radius, z: row.z })).toBeLessThan(1e-6);
    });
  });

  it('puts a removed point back in line', () => {
    const cone = shapeOf('cone');
    const back = removeNode(addNode(cone, 0, 0.5), 1);
    expectSamePlaces(back, cone);
    expect(kindsOf(back)).toEqual(['straight']);
  });

  it('leaves ovals beside it as they are drawn when a point is added', () => {
    const pick = randomFrom(5);
    let changed = 0;
    for (let run = 0; run < 150; run++) {
      const { shape } = STARTING_SHAPES[[0, 2, 3, 4][run % 4]].content.design;
      const kinds = ['round', 'oval', 'straight', 'free'] as const;
      let edited = shape;
      for (const i of shape.segments.keys()) {
        edited = setCurve(edited, i, kinds[Math.floor(pick(0, 4))]);
      }
      const segment = Math.floor(pick(0, shape.segments.length));
      // Rows on the wrong side of the centre line cannot be kept.
      if (sketchOf(edited).some(({ rows }) => rows.some(({ radius }) => radius < 0))) continue;
      if (largestMove(edited, addNode(edited, segment, 0.5)) > edited.segments.length) changed++;
    }
    expect(changed).toBe(0);
  });

  it('makes two arcs of one circle from an arc, and one from two', () => {
    const arc = reshaped(shapeOf('cone'), 0, { kind: 'round', bend: 40 });
    const split = addNode(arc, 0, 0.3);
    expect(kindsOf(split)).toEqual(['round', 'round']);
    expect(joinsOf(split)[0]).toBe('smooth');
    const back = removeNode(split, 1);
    expect(back.segments[0].curve).toEqual({ kind: 'round', bend: expect.closeTo(40, 6) });
    expectSamePlaces(back, arc);
  });

  it('keeps the names of the parts', () => {
    const vase = shapeOf('vase');
    const split = addNode(vase, 1, 0.5);
    expect(partNames(split)).toEqual(['Bottom', 'Belly', 'Part 3', 'Neck', 'Rim']);
    expect(partNames(removeNode(split, 2))).toEqual(partNames(vase));
  });

  it('leaves the next part in the place of one that is removed', () => {
    const vase = shapeOf('vase');
    const without = removePart(vase, 1);
    expect(partNames(without)).toEqual(['Bottom', 'Neck', 'Rim']);
    expect(partNames(removePart(vase, 0))).toEqual(['Belly', 'Neck', 'Rim']);
    expect(partNames(removePart(vase, 3))).toEqual(['Bottom', 'Belly', 'Neck']);
    const [bottom, , ...rest] = positionsOf(vase).slice(1);
    expect(positionsOf(without).slice(1)).toEqual(
      [bottom, ...rest].map(({ r, z }) => ({ r: expect.closeTo(r, 6), z: expect.closeTo(z, 6) })),
    );
  });

  it('can remove the first and the last point', () => {
    const vase = shapeOf('vase');
    expect(positionsOf(removeNode(vase, 0))[0].r).toBeCloseTo(30, 6);
    expect(removeNode(vase, 4).segments).toHaveLength(3);
  });
});

describe('adding a part at the end', () => {
  it.each(['mushroom-hat', 'round-hat', 'basket', 'vase', 'cone'])(
    'goes on from the %s and leaves it as it is',
    (id) => {
      const before = shapeOf(id);
      const after = addPart(before);
      const last = before.segments.length;
      expect(after.segments).toHaveLength(last + 1);
      expect(largestMove(before, after)).toBeLessThan(0.1);
      expect(directionAt(after, last, 'out')).toBeCloseTo(directionAt(before, last, 'in'), 1);
      expect(generate({ ...designOf(id), shape: after }).ok).toBe(true);
    },
  );

  it('leaves a side as it is that ran on into a part before', () => {
    for (const join of ['smooth', 'extra-smooth'] as const) {
      const before = removePart(setJoin(shapeOf('vase'), 3, join), 3);
      expect(largestMove(before, addPart(before)), join).toBeLessThan(0.1);
    }
  });

  it('ends without the extra fabric of the part before', () => {
    const waved = setFullness(HAT, 4, 0.06);
    expect(nodesOf(waved).at(-1)?.fullness).toBe(0.06);
    expect(nodesOf(addPart(waved)).at(-1)?.fullness).toBe(0);
  });

  it('does not close an object that narrows', () => {
    const cap = setCurve(moveNode(shapeOf('cone'), 1, { r: 10, z: 20 }), 0, 'straight');
    const narrow = resizeNode(cap, 0, 200 * Math.PI);
    expect(positionsOf(addPart(narrow))[2].r).toBeGreaterThan(0);
  });
});

describe('a shape', () => {
  const vase = shapeOf('vase');
  const shifted = (shape: Shape, ...by: readonly [number, number][]) =>
    by.reduce((next, [x, y], i) => setOffset(next, i + 1, { x, y }), shape);
  const oval = setSectionEverywhere(vase, { aspect: 1.5 });
  const square = setSectionEverywhere(vase, { squareness: 0.8 });

  it.each([
    ['round', vase],
    ['round and shifted in one direction', shifted(vase, [5, 10], [-10, -20])],
    ['oval', oval],
    ['oval and shifted along it', shifted(oval, [20, 0])],
    ['square and shifted towards a corner', shifted(square, [20, 20])],
  ])('that is %s is its own mirror image', (_, shape) => {
    expect(isMirrorSymmetric(shape)).toBe(true);
  });

  it.each([
    ['round and shifted in two directions', shifted(vase, [10, 0], [0, 10])],
    ['oval and shifted at a slant to it', shifted(oval, [20, 20])],
    ['square and shifted at a slant to it', shifted(square, [20, 10])],
  ])('that is %s is not its own mirror image', (_, shape) => {
    expect(isMirrorSymmetric(shape)).toBe(false);
  });
});
