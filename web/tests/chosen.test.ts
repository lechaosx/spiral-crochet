import { describe, expect, it } from 'vitest';
import { middleOf } from '../src/object/model.ts';
import {
  choose,
  chooseStep,
  chosenIn,
  lineOf,
  samePlace,
  stepOf,
  walk,
} from '../src/pattern/chosen.ts';
import { type Section, workOut } from '../src/pattern/summary.ts';
import type { ProjectContent } from '../src/projects/project.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { resizeNode, sizeOf } from '../src/shape/edits.ts';
import { withCount } from './counted.ts';

function patternOf(content: ProjectContent) {
  const { pattern } = workOut(content);
  if (pattern === null) throw new Error('refused');
  return pattern;
}

const linesOf = (sections: readonly Section[]) => sections.flatMap(({ lines }) => lines);

describe.each(['vase', 'ball', 'cone'])('a choice in the pattern of the %s', (id) => {
  const { content } = STARTING_SHAPES.find((shape) => shape.id === id)!;
  const { design } = content;
  const small = patternOf(content);
  const { shape } = design;
  const widened = (factor: number) =>
    patternOf({
      ...content,
      design: { ...design, shape: resizeNode(shape, 1, factor * sizeOf(shape, 1)) },
    });
  const others = {
    larger: widened(1.5),
    smaller: widened(0.7),
    'started from the other side': patternOf({
      ...content,
      startsAt: content.startsAt === 'top' ? 'bottom' : 'top',
    }),
  };

  it.each(Object.entries(others))('has a line of its kind in one that is %s', (_, other) => {
    for (const line of linesOf(small.sections)) {
      const chosen = choose(line);
      const moved = chosenIn(linesOf(other.sections), chosen);
      if (moved === null) {
        expect(chosen.by).toBeUndefined();
        expect(chosen.stitch).toBeGreaterThanOrEqual(other.stitches);
        continue;
      }
      for (const lines of [other.sections, other.byRound].map(linesOf)) {
        const { instruction, stitches } = lines[lineOf(lines, moved)];
        if (chosen.by !== undefined) expect(instruction.kind).toBe(chosen.by);
        expect(moved.stitch).toBeGreaterThanOrEqual(stitches.first);
        expect(moved.stitch).toBeLessThan(stitches.first + stitches.count);
      }
    }
  });
});

it('drops the choice of an instruction that the pattern no longer has', () => {
  const { content } = STARTING_SHAPES.find(({ id }) => id === 'ball')!;
  const last = choose(linesOf(patternOf(content).sections).at(-1)!);
  const { design } = content;
  const open = { ...design, shape: { ...design.shape, end: 'open' as const } };
  expect(chosenIn(linesOf(patternOf({ ...content, design: open }).sections), last)).toBeNull();
});

describe.each(['vase', 'ball'])('from a stitch of the %s', (id) => {
  const { content } = STARTING_SHAPES.find((shape) => shape.id === id)!;
  const { stitches: table } = patternOf(content).object;
  const { startsAt } = content;

  it('up and down lead once around, and back', () => {
    const [onward, back] = startsAt === 'top' ? ['ArrowDown', 'ArrowUp'] : ['ArrowUp', 'ArrowDown'];
    for (let i = 0; i < table.count; i++) {
      const next = walk(table, i, onward, startsAt);
      // The live edge has nothing above it.
      if (next === null) expect(i).toBeGreaterThan(table.firstParent[table.count - 1]);
      else {
        expect(next - i).toBeGreaterThan(1);
        const below = walk(table, next, back, startsAt)!;
        // Two that are worked together have one above them, which leads back to the first.
        expect(i - below).toBe(table.parents[next] === 2 && table.firstParent[next] !== i ? 1 : 0);
      }
    }
  });

  it('leads to its step in the line, and a step to its first stitch', () => {
    const { sections, byRound } = patternOf(content);
    for (const lines of [sections, byRound].map(linesOf)) {
      for (let i = 0; i < table.count; i++) {
        const line = lines[lineOf(lines, { stitch: i })];
        const step = stepOf(line, i, table);
        // The ring is one step.
        if (step === null) expect(line.instruction.kind).toBe('ring');
        else {
          const { stitch } = chooseStep(line, step, table);
          expect(stitch).toBeLessThanOrEqual(i);
          expect(stepOf(line, stitch, table)).toBe(step);
          expect(stitch === line.stitches.first || stepOf(line, stitch - 1, table) !== step).toBe(
            true,
          );
        }
      }
    }
  });
});

it('stitches that were only found by counting belong to no step', () => {
  const { content } = STARTING_SHAPES.find((shape) => shape.id === 'ball')!;
  const { record } = workOut(content).offer!;
  const begun = { plans: [{ content, record, kept: null }], made: 30, jump: null };
  const { pattern } = workOut({ ...content, work: withCount(content, begun, 30) });
  const lines = linesOf(pattern!.sections);
  const { stitches } = pattern!.object;
  const steps = Array.from({ length: stitches.count }, (_, stitch) =>
    stepOf(lines[lineOf(lines, { stitch })], stitch, stitches),
  );
  expect(steps.slice(stitches.count - 60)).not.toContain(null);
  expect(steps.slice(20).filter((step) => step === null).length).toBeGreaterThan(0);
});

describe('a stitch chosen in one way', () => {
  it.each(STARTING_SHAPES)('has its place in the other one, on the $id', ({ content }) => {
    const [one, other] = (['spiral', 'even-rounds'] as const).map((method) => {
      const { design } = content;
      const generation = { ...design.generation, method };
      return patternOf({ ...content, design: { ...design, generation } }).object;
    });
    for (const [from, to] of [
      [one, other],
      [other, one],
    ]) {
      for (let stitch = 0; stitch < from.stitches.count; stitch += 7) {
        const found = samePlace(from, to, stitch);
        const [a, b] = [middleOf(from, stitch), middleOf(to, found)];
        const apart = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        expect(apart).toBeLessThan(2.5 * content.design.gauge.stitchWidth);
      }
    }
  });
});
