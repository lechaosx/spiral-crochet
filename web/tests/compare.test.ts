import { type Design, formatInstruction, type Method } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { middleOf } from '../src/object/model.ts';
import { samePlace } from '../src/pattern/chosen.ts';
import { type Comparison, compare } from '../src/pattern/compare.ts';
import { type PatternMeasures, type Section, workOut } from '../src/pattern/summary.ts';
import { verdictOn } from '../src/pattern/wording.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { resizeNode, setOffset, setSection, spaceNodes } from '../src/shape/edits.ts';

const designOf = (id: string): Design =>
  STARTING_SHAPES.find((shape) => shape.id === id)!.content.design;
const by = (design: Design, method: Method): Design => ({
  ...design,
  generation: { ...design.generation, method },
});
const patternOf = (design: Design) => {
  const { pattern } = workOut({ design, startsAt: 'top' });
  if (pattern === null) throw new Error('refused');
  return pattern;
};
const compared = (design: Design) => {
  const comparison = compare({ design, startsAt: 'top' });
  if (comparison === null) throw new Error('refused');
  return comparison;
};
const verdict = (design: Design, hasRounds = true) =>
  verdictOn(compared(design), design, 'cm', hasRounds);
/** What is said of two patterns that are alike but for what is given. */
const said = (
  design: Design,
  spiral: Partial<PatternMeasures>,
  rounds: Partial<PatternMeasures>,
  hasRounds = true,
) => {
  const alike: PatternMeasures = {
    furthest: 1,
    typical: 0.5,
    stitches: 1000,
    steps: 100,
    stepsByRound: 100,
    stacked: 0.1,
    lean: 0,
  };
  const comparison: Comparison = {
    spiral: { ...alike, ...spiral },
    'even-rounds': { ...alike, ...rounds },
  };
  return verdictOn(comparison, design, 'cm', hasRounds);
};

const cone = designOf('cone');
const tube: Design = { ...cone, shape: resizeNode(cone.shape, 0, 100 * Math.PI) };
const shifted: Design = { ...tube, shape: setOffset(tube.shape, 1, { x: 60 }) };
const square: Design = { ...cone, shape: setSection(cone.shape, 1, { squareness: 0.95 }) };

describe('the two ways compared', () => {
  it('are measured alike, whichever of them the object has', () => {
    for (const { content } of STARTING_SHAPES) {
      const { design } = content;
      const comparison = compared(design);
      expect(compared(by(design, 'even-rounds'))).toEqual(comparison);
      for (const method of ['spiral', 'even-rounds'] as const) {
        const { object, stitches } = patternOf(by(design, method));
        const off = Math.abs(object.stitches.outside[object.furthest]);
        expect(comparison[method]).toMatchObject({ furthest: off, stitches });
        expect(comparison[method].typical).toBeLessThan(off);
      }
    }
  });

  it('are nothing for a shape that cannot be crocheted', () => {
    const nothing: Design = { ...tube, shape: spaceNodes(tube.shape, 0, 0) };
    expect(compare({ design: nothing, startsAt: 'top' })).toBeNull();
  });

  it('count the steps that there are to read, split by round and not', () => {
    // Such as “5 HDC, INC”, “2 INC” or “12 HDC”.
    const STEP = /(?:(?:\d+ )?HDC, )?(?:\d+ )?(?:INC|DEC)|(?:\d+ )?HDC/g;
    const written = (sections: readonly Section[]) =>
      sections
        .flatMap(({ lines }) => lines)
        .reduce((sum, { instruction }) => {
          const text = formatInstruction(instruction, 'HDC').replaceAll('\u00a0', ' ');
          return sum + (instruction.kind === 'work' ? (text.match(STEP) ?? []).length : 1);
        }, 0);
    for (const { content } of STARTING_SHAPES) {
      for (const method of ['spiral', 'even-rounds'] as const) {
        const { sections, byRound, measures } = patternOf(by(content.design, method));
        expect(measures.steps).toBe(written(sections));
        expect(measures.stepsByRound).toBe(written(byRound));
      }
    }
  });

  it('are said to be closer to the drawing only if they are', () => {
    const ball = designOf('ball');
    const near = { furthest: 0.6, typical: 0.2 };
    expect(said(ball, near, {})).toMatch(/^Stitch by stitch comes a little closer/);
    expect(said(ball, {}, near)).toMatch(/^Even rounds come a little closer/);
    expect(said(ball, {}, { furthest: 9, typical: 3 })).toMatch(/^Stitch by stitch comes closer/);
    expect(said(ball, { furthest: 9, typical: 3 }, {})).toMatch(/^Even rounds come closer/);
    expect(said(ball, {}, {})).toMatch(/^Both come as close/);
    expect(said(ball, { furthest: 0.6 }, { typical: 0.2 })).toMatch(/^Neither/);
    expect(said(ball, { typical: 0.2 }, { furthest: 0.6 })).toMatch(/^Neither/);
    // The table shows them as equal.
    expect(said(ball, {}, { furthest: 1.02, typical: 0.52 })).toMatch(/^Both come as close/);
  });

  it('are said to take fewer steps only if they do, as the pattern is shown', () => {
    const ball = designOf('ball');
    const few = { steps: 80 };
    expect(said(ball, {}, few, false)).toMatch(/Without the split.*even rounds take fewer steps/);
    expect(said(ball, few, {}, false)).toMatch(/Without the split.*stitch by stitch takes fewer/);
    expect(said(ball, few, {}, true)).toMatch(/Split by round, both take about as many/);
    const fewByRound = { stepsByRound: 80 };
    expect(said(ball, {}, fewByRound, true)).toMatch(/Split by round, even rounds.*remember/);
    expect(said(ball, fewByRound, {}, true)).toMatch(
      /Split by round, stitch by stitch takes fewer/,
    );
    expect(said(ball, {}, fewByRound, false)).toMatch(/Without the split.*both take about as many/);
  });

  it('are told apart on starting shapes as their patterns are', () => {
    expect(verdict(designOf('ball'))).toMatch(/closer.*less than one stitch.*easier to remember/);
    expect(verdict(cone, true)).toMatch(/both take about as many/);
    expect(verdict(cone, false)).toMatch(/stitch by stitch takes fewer/);
  });

  it('say that even rounds are closer on a flat oval ring', () => {
    const ring: Design = {
      ...cone,
      shape: [0, 1].reduce(
        (shape, node) =>
          setSection(resizeNode(shape, node, [38, 55.5][node] * 2 * Math.PI), node, {
            aspect: 1.5,
          }),
        spaceNodes(cone.shape, 0, 0),
      ),
    };
    const { spiral, 'even-rounds': rounds } = compared(ring);
    expect(rounds.furthest).toBeLessThan(spiral.furthest - 1);
    expect(verdict(ring)).toMatch(/^Even rounds come closer/);
  });

  it('are said to be the same where nothing is shaped', () => {
    expect(verdict(tube)).toMatch(/the same/);
  });

  it('say where even rounds cannot follow, and by how much', () => {
    const off = compared(shifted)['even-rounds'].furthest;
    expect(off).toBeGreaterThan(50);
    expect(verdict(shifted)).toMatch(/sideways shift.*\d cm/);
    expect(verdict(square)).toMatch(/outline.*\d+ places/);
  });

  it('do not blame a shift or an outline that costs nothing', () => {
    expect(said(shifted, {}, { furthest: 1.4 })).not.toContain('sideways shift');
    expect(said(shifted, {}, { furthest: 9 })).toContain('sideways shift');
    expect(said(square, {}, { lean: 0.9 })).not.toContain('outline');
    expect(said(square, {}, { lean: 1.1 })).toContain('outline');
    expect(said(square, { furthest: 9, typical: 3 }, { lean: 1.1 })).toMatch(/^Even rounds come/);
  });
});

describe('a stitch chosen in one way', () => {
  it.each(STARTING_SHAPES)('has its place in the other one, on the $id', ({ content }) => {
    const [one, other] = (['spiral', 'even-rounds'] as const).map(
      (method) => patternOf(by(content.design, method)).object,
    );
    const { stitchWidth } = one;
    for (const [from, to] of [
      [one, other],
      [other, one],
    ]) {
      for (let stitch = 0; stitch < from.stitches.count; stitch += 7) {
        const found = samePlace(from, to, stitch);
        const [a, b] = [middleOf(from, stitch), middleOf(to, found)];
        const apart = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        expect(apart).toBeLessThan(2.5 * stitchWidth);
      }
    }
  });
});
