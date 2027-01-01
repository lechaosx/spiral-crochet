import type { Join, SideCurve, Worked } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { stitchesOfParts } from '../src/object/parts.ts';
import { workOut } from '../src/pattern/summary.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { movesToStart } from '../src/projects/work.ts';
import {
  addNode,
  addPart,
  canAddPart,
  canBeOval,
  canRemoveNode,
  drawnHandle,
  letGo,
  makeEven,
  measurePlacement,
  moveHandle,
  moveNode,
  moveSection,
  removePart,
  resizeEven,
  resizeNode,
  setCurve,
  setFabricLength,
  setFullness,
  setJoin,
  setOffset,
  setSection,
  sizeOf,
  spaceNodes,
  turnOver,
  withPartsOf,
} from '../src/shape/edits.ts';
import { positionsOf, type Shape, sketchOf } from '../src/shape/nodes.ts';

const shapeOf = (id: string): Shape =>
  STARTING_SHAPES.find((shape) => shape.id === id)!.content.design.shape;
const HAT = shapeOf('mushroom-hat');
const ROUND_HAT = shapeOf('round-hat');

/** Repeatable numbers, evenly spread between two limits. */
function randomFrom(seed: number) {
  let state = seed;
  return (from: number, to: number) => {
    state = (state * 48271 + 11) % 2147483647;
    return from + ((to - from) * state) / 2147483647;
  };
}

/** How far the first parts of a shape are from how another has them, in mm, and in what is spread. */
function changeOf(before: Shape, after: Shape, begun: number) {
  let [mm, spread] = [0, 0];
  for (let part = 0; part < begun; part++) {
    const [rows, others] = [before, after].map((shape) => sketchOf(shape)[part].rows);
    const line = (all: typeof rows) => (z: number, radius: number) =>
      Math.min(
        ...all.slice(1).map((to, i) => {
          const from = all[i];
          const [dr, dz] = [to.radius - from.radius, to.z - from.z];
          const along =
            ((radius - from.radius) * dr + (z - from.z) * dz) / (dr ** 2 + dz ** 2 || 1);
          const t = Math.min(1, Math.max(0, along));
          return Math.hypot(radius - from.radius - t * dr, z - from.z - t * dz);
        }),
      );
    mm = Math.max(
      mm,
      ...rows.map(({ z, radius }) => line(others)(z, radius)),
      ...others.map(({ z, radius }) => line(rows)(z, radius)),
    );
    for (const at of [0, 0.5, 1]) {
      const [one, other] = [rows, others].map((all) => all[Math.round(at * (all.length - 1))]);
      mm = Math.max(mm, Math.abs(one.x - other.x), Math.abs(one.y - other.y));
      for (const key of ['aspect', 'squareness', 'lobeDepth', 'twist', 'fullness'] as const) {
        spread = Math.max(spread, Math.abs(one[key] - other[key]));
      }
    }
  }
  return { mm, spread };
}

/** One edit of every kind that the app offers for what lies after the parts that are begun. */
function editsOf(shape: Shape, begun: number, pick: (from: number, to: number) => number) {
  const count = shape.segments.length;
  const part = Math.min(count - 1, begun + Math.floor(pick(0, count - begun)));
  const node = part + 1;
  const { r, z } = positionsOf(shape)[node];
  const kind = (['straight', 'round', 'oval', 'free'] as const)[Math.floor(pick(0, 4))];
  const join: Join = (['corner', 'smooth', 'extra-smooth'] as const)[Math.floor(pick(0, 3))];
  const handle = drawnHandle(shape, part, 'out');
  const edits: Record<string, () => Shape> = {
    size: () => resizeEven(shape, node, sizeOf(shape, node) * pick(0.8, 1.3)),
    move: () => moveNode(shape, node, { r: Math.max(8, r + pick(-15, 15)), z: z + pick(-4, 15) }),
    'move by its side': () =>
      part > begun ? moveSection(shape, part, { r: pick(-4, 9), z: pick(-3, 9) }) : shape,
    height: () => spaceNodes(shape, part, shape.segments[part].placement.mm * pick(0.9, 1.4)),
    'fabric length': () =>
      setFabricLength(shape, part, sketchOf(shape)[part].fabricMm * pick(1, 1.3)),
    measure: () => measurePlacement(shape, part, pick(0, 1) < 0.5 ? 'rise' : 'fabricLength'),
    even: () => makeEven(shape, part),
    'let go': () => letGo(shape, part),
    type: () =>
      kind === 'oval' && !canBeOval(shape, part)
        ? shape
        : setCurve(shape, part, kind satisfies SideCurve['kind']),
    bulge: () => turnOver(shape, part),
    join: () => (node < count ? setJoin(shape, node, join) : shape),
    handle: () =>
      handle === null
        ? shape
        : moveHandle(shape, part, 'out', {
            r: handle.to.r + pick(-9, 9),
            z: handle.to.z + pick(-9, 9),
          }),
    outline: () => setSection(shape, node, { aspect: pick(0.8, 1.25) }),
    shift: () => setOffset(shape, node, { x: pick(-6, 6) }),
    'extra fabric': () => setFullness(shape, node, pick(0, 0.1)),
    split: () => addNode(shape, part, pick(0.3, 0.7)),
    remove: () => (canRemoveNode(shape) && count > begun + 1 ? removePart(shape, part) : shape),
    add: () => (canAddPart(shape) ? addPart(shape) : shape),
  };
  return edits;
}

const CASES = STARTING_SHAPES.flatMap(({ id, content }) =>
  content.design.shape.segments.slice(1).map((_, i) => [id, i + 1, content.design.shape] as const),
);

describe('parts that are begun', () => {
  it.each(CASES)(
    'of %s, the first %i, stay as they are drawn in any edit',
    (_, begun, accepted) => {
      const pick = randomFrom(7 * begun + accepted.segments.length);
      let refused = 0;
      let edited = 0;
      for (let run = 0; run < 12; run++) {
        let shape = accepted;
        for (let step = 0; step < 8; step++) {
          const kinds = Object.entries(editsOf(shape, begun, pick));
          const [kind, edit] = kinds[Math.floor(pick(0, kinds.length))];
          const wanted = edit();
          const what = `run ${run}, step ${step}, ${kind}`;
          const kept = withPartsOf(accepted, wanted, begun);
          if (wanted === shape) continue;
          edited++;
          if (kept === null) {
            refused++;
            continue;
          }
          const { mm, spread } = changeOf(accepted, kept, begun);
          expect(mm, what).toBeLessThan(0.51);
          expect(spread, what).toBeLessThan(0.021);
          // The rest is as the edit has it.
          expect(kept.segments.length, what).toBe(wanted.segments.length);
          const rest = (one: Shape) =>
            one.segments.slice(begun).map((segment) => ({ ...segment, curve: segment.curve.kind }));
          expect(rest(kept), what).toEqual(rest(wanted));
          shape = kept;
        }
      }
      expect(refused / edited).toBeLessThan(0.1);
    },
  );

  it.each(CASES)(
    'of %s, the first %i, are followed by a rest that ends as drawn',
    (id, begun, accepted) => {
      const pick = randomFrom(31 * begun + accepted.segments.length);
      const { content } = STARTING_SHAPES.find((shape) => shape.id === id)!;
      const first = workOut(content);
      const { record } = first.offer!;
      const [stretch] = stitchesOfParts(first.pattern!.object, accepted.segments.length).slice(
        begun - 1,
      );
      const at = stretch.first + Math.floor(stretch.count / 2);
      const kept = first.pattern!.object.stitches.operation[at];
      const work = {
        plans: [{ content, record, kept: null }],
        made: movesToStart(record) + kept,
        counted: null,
      };
      for (let run = 0; run < 3; run++) {
        let shape = accepted;
        for (let step = 0; step < 5; step++) {
          const edits = Object.values(editsOf(shape, begun, pick));
          shape = withPartsOf(accepted, edits[Math.floor(pick(0, edits.length))](), begun) ?? shape;
        }
        const asked = { ...content, design: { ...content.design, shape } };
        // An edit can lead to what nobody can crochet, begun or not.
        if (workOut(asked).pattern === null) continue;
        const { pattern, offer } = workOut({ ...asked, work });
        const codes = ({ steps }: Worked) =>
          steps.flatMap((step) =>
            'times' in step ? Array<string>(step.times).fill(step.code) : [],
          );
        expect(codes(offer!.record).slice(0, kept)).toEqual(codes(record).slice(0, kept));
        if (shape.end === 'closed') continue;
        const last = shape.segments.length;
        const drawn = sizeOf(shape, last) * (1 + shape.segments[last - 1].to.fullness);
        const stitches = drawn / content.design.gauge.stitchWidth;
        expect(Math.abs(pattern!.around[last]! - stitches), `run ${run}`).toBeLessThan(1.1);
      }
    },
  );

  it('lock what is drawn of them, and nothing after them', () => {
    const vase = shapeOf('vase');
    const last = vase.segments.length;
    const isLocked = (next: Shape, parts: number) => {
      const kept = withPartsOf(vase, next, parts)!;
      const isAsBefore = positionsOf(kept).every(({ r, z }, i) => {
        const at = positionsOf(vase)[i];
        return Math.hypot(r - at.r, z - at.z) < 0.01;
      });
      return isAsBefore;
    };
    expect(isLocked(resizeNode(vase, last, 300), last - 1)).toBe(false);
    expect(isLocked(resizeNode(vase, last, 300), last)).toBe(true);
    expect(isLocked(resizeNode(vase, 0, 20), 1)).toBe(true);
    expect(isLocked(resizeNode(vase, 0, 20), 0)).toBe(false);
    expect(isLocked(spaceNodes(vase, 1, 90), 1)).toBe(false);
    expect(isLocked(spaceNodes(vase, 1, 90), 2)).toBe(true);
  });

  it('do not follow a side that is tilted behind them', () => {
    const wider = withPartsOf(ROUND_HAT, resizeEven(letGo(ROUND_HAT, 1), 2, 560), 1)!;
    expect(sizeOf(wider, 2)).toBeCloseTo(560, 6);
    expect(changeOf(ROUND_HAT, wider, 1).mm).toBeLessThan(0.01);
    expect(sketchOf(wider)[0].join).toBe('corner');
  });

  it('still run on smoothly into a free side, which takes its direction from them', () => {
    const vase = shapeOf('vase');
    const { to } = drawnHandle(vase, 3, 'out')!;
    const pulled = moveHandle(vase, 3, 'out', { r: to.r + 15, z: to.z });
    expect(changeOf(vase, pulled, 3).mm).toBeGreaterThan(0.5);
    const kept = withPartsOf(vase, pulled, 3)!;
    expect(changeOf(vase, kept, 3).mm).toBeLessThan(0.01);
    expect(sketchOf(kept)[2].join).toBe('smooth');
  });

  it('do not creep, however often what follows is changed a little', () => {
    let shape = ROUND_HAT;
    for (let i = 0; i < 30; i++) {
      shape = withPartsOf(ROUND_HAT, resizeEven(letGo(shape, 1), 2, sizeOf(shape, 2) + 0.8), 1)!;
    }
    expect(sizeOf(shape, 2)).toBeCloseTo(sizeOf(ROUND_HAT, 2) + 24, 6);
    expect(changeOf(ROUND_HAT, shape, 1).mm).toBeLessThan(0.51);
  });

  it('are kept by refusing what would spread the extra fabric anew over them', () => {
    const full = [2, 3].reduce((next, node) => setFullness(next, node, 0.1 * node), HAT);
    expect(withPartsOf(full, setCurve(full, 2, 'straight'), 2)).toBeNull();
    expect(withPartsOf(full, setCurve(full, 3, 'free'), 2)).not.toBeNull();
  });
});
