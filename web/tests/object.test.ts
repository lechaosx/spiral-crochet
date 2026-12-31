import { type Design, generate, OPERATIONS } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { cutThrough } from '../src/object/cut.ts';
import { CORNERS, type ObjectModel, radiusOfStitch } from '../src/object/model.ts';
import { partOfStitch, stitchesOfParts } from '../src/object/parts.ts';
import { type PatternSummary, workOut } from '../src/pattern/summary.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { resizeNode, setFullness, setOffset, setSection, spaceNodes } from '../src/shape/edits.ts';
import { nodesOf } from '../src/shape/nodes.ts';
import type { StartsAt } from '../src/shape/view.ts';

const contentOf = (id: string) => STARTING_SHAPES.find((shape) => shape.id === id)!.content;

function patternOf(design: Design, startsAt: StartsAt): PatternSummary {
  const { pattern } = workOut({ design, startsAt });
  if (pattern === null) throw new Error('refused');
  return pattern;
}

type Place = readonly [number, number, number];

const apart = (a: Place, b: Place) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The two edges of a stitch as they are drawn, each by its start, middle and end. */
function edgesOf({ fabric: { positions } }: ObjectModel, stitch: number) {
  const corner = (k: number): Place => {
    const [x, y, z] = positions.subarray(3 * (stitch * CORNERS + k));
    return [x, y, z];
  };
  return { lower: [0, 1, 2].map(corner), upper: [3, 4, 5].map(corner) };
}

const twisted = (design: Design): Design => ({
  ...design,
  shape: nodesOf(design.shape).reduce(
    (shape, _, i) => setSection(shape, i, { squareness: 0.8, twist: 40 * i }),
    design.shape,
  ),
});

/** Open at its start, which is oval. */
const tube = ((design: Design): Design => ({
  ...design,
  shape: setSection(resizeNode(design.shape, 0, 400), 0, { aspect: 1.6 }),
}))(contentOf('cone').design);

describe.each([
  ...STARTING_SHAPES.map(({ id, content }) => [id, content.design] as const),
  ['twisted square vase', twisted(contentOf('vase').design)] as const,
  ['tube', tube] as const,
])('the %s that is shown', (_, design) => {
  const { object, lines, rounds, stitches } = patternOf(design, 'top');
  const generation = generate(design);
  if (!generation.ok) throw new Error('refused');
  const { pattern } = generation;

  it('has every stitch of the pattern where core puts it', () => {
    expect(object.stitches.count).toBe(pattern.stitches.length);
    pattern.stitches.forEach(({ approximated: { x, y, z } }, i) => {
      expect(apart(edgesOf(object, i).upper[1], [x, -z, -y])).toBeLessThan(1e-3);
    });
  });

  it('joins every stitch to those that the instructions work it into', () => {
    // Works the lines one after another, knowing nothing else.
    let [used, made] = [0, 0];
    for (const { instruction } of lines) {
      if (instruction.kind === 'ring') made += instruction.count;
      if (instruction.kind !== 'run') continue;
      const { consumes, produces } = OPERATIONS.find(({ code }) => code === instruction.code)!;
      for (let n = 0; n < instruction.count; n++) {
        const below = Array.from({ length: consumes }, (_, k) => edgesOf(object, used + k).upper);
        const above = Array.from({ length: produces }, (_, k) => edgesOf(object, made + k).lower);
        expect(apart(above[0][0], below[0][0])).toBeLessThan(1e-3);
        expect(apart(above.at(-1)![2], below.at(-1)![2])).toBeLessThan(1e-3);
        for (let k = 1; k < produces; k++) {
          expect(apart(above[k - 1][2], above[k][0])).toBeLessThan(1e-3);
        }
        for (let k = 0; k < produces; k++) {
          expect(object.stitches.firstParent[made + k]).toBe(used);
          expect(object.stitches.parents[made + k]).toBe(consumes);
        }
        [used, made] = [used + consumes, made + produces];
      }
    }
    expect(made).toBe(stitches);
  });

  it('is off by what the stitch counts are off', () => {
    if (!generation.surface.isRevolution) return;
    const { outside, surplus } = object.stitches;
    const off = pattern.stitches.map(({ intended, approximated, live, target }, i) => {
      const radius = Math.hypot(intended.x, intended.y);
      expect(outside[i]).toBeCloseTo((live / target - 1) * radius, 3);
      expect(surplus[i]).toBeCloseTo(live - target, 3);
      return Math.hypot(approximated.x - intended.x, approximated.y - intended.y);
    });
    expect(off[object.furthest]).toBeCloseTo(Math.max(...off), 4);
    const close = off.filter((mm) => mm <= radiusOfStitch(design.gauge.stitchWidth));
    expect(object.closeShare).toBeCloseTo(close.length / off.length, 2);
  });

  it('has every stitch in one line of the pattern and in one round', () => {
    for (const shown of [lines, rounds.flatMap((group) => group.lines)]) {
      let next = 0;
      for (const { instruction, stitches: own } of shown) {
        if (instruction.kind !== 'ring' && instruction.kind !== 'run') continue;
        expect(own.first).toBe(next);
        next += own.count;
      }
      expect(next).toBe(stitches);
    }
  });
});

describe('a shape drawn with its start %s', () => {
  it.each(['top', 'bottom'] as const)('at the %s is worked by a right hand', (startsAt) => {
    const { object } = patternOf(contentOf('round-hat').design, startsAt);
    const first = object.rounds[object.rounds.length - 6];
    const { spiral } = object;
    // Seen from the front, upside down if the live edge is at the bottom.
    for (let i = first; i < first + 100; i++) {
      const isInFront = spiral[6 * i + 5] > 40;
      const toTheRight = spiral[6 * i + 6] - spiral[6 * i];
      if (isInFront) expect(Math.sign(toTheRight)).toBe(startsAt === 'top' ? 1 : -1);
    }
  });

  it.each(['top', 'bottom'] as const)('at the %s keeps its right and its back', (startsAt) => {
    const { design } = contentOf('cone');
    const shape = setOffset(design.shape, 1, { x: 20, y: 30 });
    const { object } = patternOf({ ...design, shape }, startsAt);
    const { spiral, stitches, drawn } = object;
    const end = [...drawn.points[1]];
    const middle = (axis: number, line: readonly number[]) => {
      const values = line.filter((_, i) => i % 3 === axis);
      return (Math.min(...values) + Math.max(...values)) / 2;
    };
    expect(middle(0, end)).toBeCloseTo(20, 1);
    expect(middle(2, end)).toBeCloseTo(-30, 1);
    const last = [...spiral.subarray(6 * (stitches.count - 50))];
    expect(Math.abs(middle(0, last) - 20)).toBeLessThan(2 * design.gauge.stitchWidth);
    expect(Math.abs(middle(2, last) + 30)).toBeLessThan(2 * design.gauge.stitchWidth);
  });
});

describe('a cut', () => {
  const ball = patternOf(contentOf('ball').design, 'bottom').object;
  const reach = (segments: Float32Array, axis: number) => {
    const values = [...segments].filter((_, i) => i % 3 === axis);
    return Math.max(...values) - Math.min(...values);
  };

  it.each([20, 50, 80])('across a ball %s mm up is as wide as the ball is there', (height) => {
    const cut = cutThrough(ball, { normal: { x: 0, y: 1, z: 0 }, at: height });
    const width = 2 * Math.sqrt(50 ** 2 - (height - 50) ** 2);
    for (const axis of [0, 2]) {
      expect(reach(cut.drawn, axis)).toBeCloseTo(width, 0);
      expect(Math.abs(reach(cut.fabric, axis) - width)).toBeLessThan(2);
    }
    for (let i = 1; i < cut.fabric.length; i += 3) expect(cut.fabric[i]).toBeCloseTo(height, 3);
  });

  it('along the axis shows the whole side, with a line for every row', () => {
    const cut = cutThrough(ball, { normal: { x: 0, y: 0, z: 1 }, at: 0 });
    expect(reach(cut.drawn, 0)).toBeCloseTo(100, 0);
    expect(reach(cut.drawn, 1)).toBeCloseTo(100, 0);
    expect(Math.abs(reach(cut.fabric, 1) - 100)).toBeLessThan(7);
  });
});

it('stands the first round of a tube on the edge that is drawn', () => {
  const { object, start, around } = patternOf(tube, 'top');
  expect(start).toBe('chain');
  const [edge] = object.drawn.points;
  const drawn = Array.from({ length: edge.length / 3 }, (_, i): Place => {
    const [x, y, z] = edge.subarray(3 * i);
    return [x, y, z];
  });
  let length = 0;
  for (let i = 0; i < around[0]!; i++) {
    const { lower, upper } = edgesOf(object, i);
    for (const place of lower) {
      expect(Math.min(...drawn.map((one) => apart(one, place)))).toBeLessThan(3);
    }
    length += apart(lower[0], lower[1]) + apart(lower[1], lower[2]);
    expect(apart(lower[1], upper[1])).toBeLessThan(2 * tube.gauge.rowHeight);
  }
  expect(length).toBeCloseTo(400, -1);
});

it('does not hide how far a shape that stitches cannot follow is off', () => {
  const { design } = contentOf('basket');
  const shape = spaceNodes(setFullness(design.shape, 2, 3), 1, 10);
  const { object } = patternOf({ ...design, shape }, 'bottom');
  const { outside, surplus } = object.stitches;
  expect(outside[object.furthest]).toBeLessThan(-5);
  expect(surplus[object.furthest]).toBeLessThan(-20);
  expect(object.closeShare).toBeLessThan(0.95);
});

describe('the parts of an object', () => {
  const withPlaces = (...places: number[]) =>
    ({
      stitches: { place: Float32Array.from(places), count: places.length },
    }) as unknown as ObjectModel;

  it.each([
    ['from where one begins', withPlaces(0, 0.5, 1, 1.5, 2, 2.5), [2, 2, 2]],
    ['up to the very end', withPlaces(0.5, 1.5, 2.5, 3), [1, 1, 2]],
    ['also where a part is too short for one', withPlaces(0.5, 0.9, 2.1), [2, 0, 1]],
    ['also where the last one is', withPlaces(0.5, 1.5), [1, 1, 0]],
  ])('have the stitches %s', (_, model, counts) => {
    const parts = stitchesOfParts(model, 3);
    expect(parts.map(({ count }) => count)).toEqual(counts);
    parts.forEach(({ first, count }, part) => {
      for (let i = first; i < first + count; i++) expect(partOfStitch(model, i, 3)).toBe(part);
    });
  });
});
