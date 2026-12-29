import { describe, expect, it } from 'vitest';
import { choose, chosenIn, lineOf } from '../src/pattern/chosen.ts';
import { workOut } from '../src/pattern/summary.ts';
import type { ProjectContent } from '../src/projects/project.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { resizeNode, sizeOf } from '../src/shape/edits.ts';

function patternOf(content: ProjectContent) {
  const { pattern } = workOut(content);
  if (pattern === null) throw new Error('refused');
  return pattern;
}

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
    for (const line of small.lines) {
      const chosen = choose(line);
      const moved = chosenIn(other.lines, chosen);
      if (moved === null) {
        expect(chosen.by).toBeUndefined();
        expect(chosen.stitch).toBeGreaterThanOrEqual(other.stitches);
        continue;
      }
      for (const lines of [other.lines, other.rounds.flatMap((round) => round.lines)]) {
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
  const last = choose(patternOf(content).lines.at(-1)!);
  const { design } = content;
  const open = { ...design, shape: { ...design.shape, end: 'open' as const } };
  expect(chosenIn(patternOf({ ...content, design: open }).lines, last)).toBeNull();
});
