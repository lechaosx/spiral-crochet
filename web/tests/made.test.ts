import { describe, expect, it } from 'vitest';
import { howFar } from '../src/crochet/steps.ts';
import { workOut } from '../src/pattern/summary.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { begin, goTo, movesIn } from '../src/projects/work.ts';

describe('how far a piece is', () => {
  it('is told by the stitches that are made, and it is finished once nothing is left to do', () => {
    const { content } = STARTING_SHAPES.find(({ id }) => id === 'ball')!;
    const { plan, pattern } = workOut(content);
    const work = begin({ content, ...plan! });
    const total = pattern!.stitches;
    expect(howFar(work)).toEqual({ made: 0, total, isDone: false });
    const later = howFar(goTo(work, 40));
    expect(later.made).toBeGreaterThan(40);
    expect(later.made).toBeLessThan(80);
    expect(howFar(goTo(work, movesIn(plan!.record)))).toEqual({ made: total, total, isDone: true });
  });
});
