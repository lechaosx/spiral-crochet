import { expect, it } from 'vitest';
import { spread } from '../src/ui/spread.ts';

it('leaves labels where they are wanted if there is room', () => {
  expect(spread([100, 20, 60], 20, 0, 200)).toEqual([100, 20, 60]);
});

it('moves labels that would overlap apart evenly, in their order', () => {
  expect(spread([100, 104, 20], 20, 0, 200)).toEqual([92, 112, 20]);
});

it('stays within the limits, and closes up where there are too many', () => {
  expect(spread([-5, 0, 300], 20, 10, 200)).toEqual([10, 30, 200]);
  expect(spread([5, 5, 5, 5, 5], 20, 0, 40)).toEqual([0, 10, 20, 30, 40]);
});
