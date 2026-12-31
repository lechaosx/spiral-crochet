import { describe, expect, it } from 'vitest';
import { howFar } from '../src/crochet/steps.ts';
import { workOut } from '../src/pattern/summary.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { take, type Work } from '../src/projects/work.ts';
import { distanceMade } from '../src/shape/made.ts';

describe('how far a piece is', () => {
  it.each(STARTING_SHAPES)('is where its stitches are, for $id', ({ content }) => {
    const { design, startsAt } = content;
    const { distance, count } = workOut({ design, startsAt }).pattern!.object.stitches;
    for (const share of [0.1, 0.24, 0.5, 0.9]) {
      const [told, actual] = [
        distanceMade(design.shape, share),
        distance[Math.floor(share * count)],
      ];
      expect(Math.abs(told - actual), `${share}`).toBeLessThan(2 * design.gauge.rowHeight);
    }
    expect(distanceMade(design.shape, 0)).toBe(0);
  });

  it('is told by the stitches that are made, and it is finished once nothing is left to do', () => {
    const { content } = STARTING_SHAPES.find(({ id }) => id === 'ball')!;
    const { offer, pattern } = workOut(content);
    const work: Work = take(null, { content, record: offer!.record, kept: null }, 0);
    expect(howFar(work)).toEqual({ share: 0, isDone: false });
    const { stitches } = pattern!;
    const later = howFar({ ...work, made: 40 });
    expect(later.share).toBeGreaterThan(40 / stitches);
    expect(later.share).toBeLessThan(80 / stitches);
    expect(howFar({ ...work, made: 1e6 })).toEqual({ share: 1, isDone: true });
  });
});
