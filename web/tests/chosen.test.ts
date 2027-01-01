import { describe, expect, it } from 'vitest';
import { middleOf } from '../src/object/model.ts';
import { lineOf, samePlace, stepOf, stitchOfStep, walk } from '../src/pattern/chosen.ts';
import { type Section, workOut } from '../src/pattern/summary.ts';
import type { ProjectContent } from '../src/projects/project.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';

function patternOf(content: ProjectContent) {
  const { pattern } = workOut(content);
  if (pattern === null) throw new Error('refused');
  return pattern;
}

const linesOf = (sections: readonly Section[]) => sections.flatMap(({ lines }) => lines);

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
        const line = lines[lineOf(lines, i)];
        const step = stepOf(line, i, table);
        // The first stitches are one step.
        if (step === null) expect(line.instruction.kind).toBe('begin');
        else {
          const stitch = stitchOfStep(line, step, table);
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
