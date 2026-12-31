import { type Design, generate, OPERATIONS, type Phrase, type Run } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { planeOf, startingCut } from '../src/object/CutControls.tsx';
import { cutThrough, isCutAway, workedPairs } from '../src/object/cut.ts';
import { bandsOf, colouredFrom } from '../src/object/difference.ts';
import { CORNERS, middleOf, type ObjectModel, radiusOfStitch } from '../src/object/model.ts';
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

const placeOf = (values: Float32Array, i: number): Place => {
  const [x, y, z] = values.subarray(3 * i);
  return [x, y, z];
};

/** The pairs of stitches that lie at the two ends of a side of a tile. */
function sidesOf({ net: { corners } }: ObjectModel): Set<string> {
  const sides = new Set<string>();
  for (let i = 0; i < corners.length; i++) {
    const next = i % CORNERS === CORNERS - 1 ? i + 1 - CORNERS : i + 1;
    sides.add(`${corners[i]} ${corners[next]}`).add(`${corners[next]} ${corners[i]}`);
  }
  return sides;
}

/** The runs that phrases stand for, one after another. */
const runsOf = (phrases: readonly Phrase[]): Run[] =>
  phrases.flatMap((phrase) =>
    'code' in phrase ? [phrase] : Array(phrase.times).fill(runsOf(phrase.body)).flat(),
  );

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
  const { object, sections, byRound, stitches } = patternOf(design, 'top');
  const generation = generate(design);
  if (!generation.ok) throw new Error('refused');
  const { pattern } = generation;

  it('has every stitch of the pattern where core puts it', () => {
    expect(object.stitches.count).toBe(pattern.stitches.length);
    pattern.stitches.forEach(({ approximated: { x, y, z } }, i) => {
      expect(apart(placeOf(object.places, i), [x, -z, -y])).toBeLessThan(1e-3);
    });
    object.net.corners.forEach((corner, i) => {
      const drawn = placeOf(object.tiles.positions, i);
      expect(apart(drawn, placeOf(object.places, corner))).toBe(0);
    });
  });

  it('joins every stitch to those that the instructions work it into', () => {
    const sides = sidesOf(object);
    // Works the lines one after another, knowing nothing else.
    let [used, made] = [0, 0];
    for (const { instruction } of sections.flatMap(({ lines }) => lines)) {
      if (instruction.kind === 'ring') made += instruction.count;
      if (instruction.kind !== 'work') continue;
      for (const { code, count } of runsOf(instruction.phrases)) {
        const { consumes, produces } = OPERATIONS.find((one) => one.code === code)!;
        for (let n = 0; n < count; n++) {
          for (let k = 0; k < produces; k++) {
            expect(object.stitches.firstParent[made + k]).toBe(used);
            expect(object.stitches.parents[made + k]).toBe(consumes);
            for (let below = used; below < used + consumes; below++) {
              expect(sides.has(`${below} ${made + k}`)).toBe(true);
            }
          }
          [used, made] = [used + consumes, made + produces];
        }
      }
    }
    expect(made).toBe(stitches);
  });

  it('shows its outside to whoever looks at it', () => {
    const { places, outward, net } = object;
    // Its first and last tiles are smaller, and can lie at an angle.
    const [first, last] = [pattern.ringStitches, net.kinds.length - 200];
    for (let tile = first; tile < last; tile++) {
      const [a, b, c] = Array.from(net.corners.subarray(CORNERS * tile, CORNERS * tile + 3), (k) =>
        placeOf(places, k),
      );
      const [u, v] = [b, c].map((one) => one.map((value, k) => value - a[k]));
      const out = placeOf(outward, net.corners[CORNERS * tile]);
      const facing = [0, 1, 2].map((k) => {
        const [i, j] = [(k + 1) % 3, (k + 2) % 3];
        return u[i] * v[j] - u[j] * v[i];
      });
      expect(facing.reduce((sum, value, k) => sum + value * out[k], 0)).toBeGreaterThan(0);
    }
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
    for (const shown of [sections, byRound]) {
      let next = 0;
      for (const { instruction, stitches: own } of shown.flatMap(({ lines }) => lines)) {
        if (instruction.kind !== 'ring' && instruction.kind !== 'work') continue;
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
    const { places } = object;
    // Seen from the front, upside down if the live edge is at the bottom.
    for (let i = first; i < first + 100; i++) {
      const isInFront = places[3 * i + 2] > 40;
      const toTheRight = places[3 * i + 3] - places[3 * i];
      if (isInFront) expect(Math.sign(toTheRight)).toBe(startsAt === 'top' ? 1 : -1);
    }
  });

  it.each(['top', 'bottom'] as const)('at the %s keeps its right and its back', (startsAt) => {
    const { design } = contentOf('cone');
    const shape = setOffset(design.shape, 1, { x: 20, y: 30 });
    const { object } = patternOf({ ...design, shape }, startsAt);
    const { places, stitches, drawn } = object;
    const end = [...drawn.points[1]];
    const middle = (axis: number, line: readonly number[]) => {
      const values = line.filter((_, i) => i % 3 === axis);
      return (Math.min(...values) + Math.max(...values)) / 2;
    };
    expect(middle(0, end)).toBeCloseTo(20, 1);
    expect(middle(2, end)).toBeCloseTo(-30, 1);
    const last = [...places.subarray(3 * (stitches.count - 50), 3 * stitches.count)];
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

  it('reaches as far as the work has come', () => {
    const cut = cutThrough(ball, { normal: { x: 0, y: 0, z: 1 }, at: 0 });
    const topOf = (stitch: number) => {
      const worked = cut.fabric.subarray(0, 6 * workedPairs(cut, stitch));
      return Math.max(...worked.filter((_, i) => i % 3 === 1));
    };
    for (const stitch of [200, 500, 800]) {
      const { y } = middleOf(ball, stitch);
      expect(Math.abs(topOf(stitch) - y)).toBeLessThan(7);
    }
    expect(workedPairs(cut, ball.stitches.count)).toBe(cut.fabric.length / 6);
  });

  it.each(['ball', 'cone'])('across the chosen stitch of the %s leaves it whole', (id) => {
    const { design, startsAt } = contentOf(id);
    const { object } = patternOf(design, startsAt);
    for (let stitch = 0; stitch < object.stitches.count; stitch += 97) {
      const plane = planeOf(startingCut('across', object, startsAt, stitch, null), startsAt);
      expect(isCutAway(plane, middleOf(object, stitch))).toBe(false);
    }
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
  const chain = Array.from({ length: around[0]! }, (_, i) =>
    placeOf(object.places, object.stitches.count + i),
  );
  let length = 0;
  chain.forEach((place, i) => {
    expect(Math.min(...drawn.map((one) => apart(one, place)))).toBeLessThan(3);
    length += apart(place, chain[(i + 1) % chain.length]);
    expect(apart(place, placeOf(object.places, i))).toBeLessThan(2 * tube.gauge.rowHeight);
  });
  expect(length).toBeCloseTo(400, -1);
});

it('has its outside where a ball is round', () => {
  const { places, outward, stitches } = patternOf(contentOf('ball').design, 'bottom').object;
  for (let i = 0; i < stitches.count; i++) {
    const [x, y, z] = placeOf(places, i);
    const [u, v, w] = placeOf(outward, i);
    expect((x * u + (y - 50) * v + z * w) / Math.hypot(x, y - 50, z)).toBeGreaterThan(0.8);
  }
});

it('does not hide how far a shape that stitches cannot follow is off', () => {
  const { design } = contentOf('basket');
  const shape = spaceNodes(setFullness(design.shape, 2, 3), 1, 10);
  const { object } = patternOf({ ...design, shape }, 'bottom');
  const { outside, surplus } = object.stitches;
  expect(outside[object.furthest]).toBeLessThan(-5);
  expect(surplus[object.furthest]).toBeLessThan(-20);
  expect(object.closeShare).toBeLessThan(0.95);
  // What the colours mean is only said for those that there are.
  const bands = bandsOf(object);
  expect(bands.map(({ name }) => name)).toEqual(['outside-1', 'inside-1', 'inside-2', 'inside-3']);
  expect(bands[1].from).toBeCloseTo(colouredFrom(object), 6);
  expect(bandsOf(patternOf(contentOf('ball').design, 'bottom').object)).toEqual([]);
});

describe('the parts of an object', () => {
  const withPlaces = (...places: number[]) =>
    ({
      stitches: {
        place: Float32Array.from(places),
        operation: Int32Array.from(places, (_, i) => i),
        count: places.length,
      },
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

  it('begin with a whole operation', () => {
    const { stitches } = withPlaces(0, 0.5, 0.9, 1.1, 1.2);
    // The fourth stitch is the second one of an increase.
    const model = { stitches: { ...stitches, operation: Int32Array.from([-1, 0, 1, 1, 2]) } };
    const parts = stitchesOfParts(model as unknown as ObjectModel, 2);
    expect(parts.map(({ first }) => first)).toEqual([0, 4]);
    expect(partOfStitch(model as unknown as ObjectModel, 3, 2)).toBe(0);
  });
});
