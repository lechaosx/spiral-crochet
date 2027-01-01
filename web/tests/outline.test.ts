import { expect, it } from 'vitest';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { setOffset, setSection, sizeOf } from '../src/shape/edits.ts';
import { axisEnd, reachOf, stretchesOf, stretchOutline } from '../src/shape/outline.ts';

const { shape: vase } = STARTING_SHAPES.find(({ id }) => id === 'vase')!.content.design;

it.each([
  ['width', 70],
  ['width', 45],
  ['depth', 70],
  ['depth', 45],
] as const)('takes the %s of an outline as far as it is dragged, %i mm', (axis, mm) => {
  const shifted = setSection(setOffset(vase, 2, { x: 12, y: 5 }), 2, { squareness: 0.4 });
  const stretched = stretchOutline(shifted, 2, axis, mm);
  const { x, y } = axisEnd(stretched, 2, axis);
  expect(Math.hypot(x - 12, y - 5)).toBeCloseTo(mm, 1);
  expect(sizeOf(stretched, 2)).toBe(sizeOf(vase, 2));
});

it.each(['width', 'depth'] as const)(
  'says how far the %s of an outline can be stretched',
  (axis) => {
    const square = setSection(vase, 2, { squareness: 0.8 });
    const { least, most } = stretchesOf(square, 2, axis);
    for (const mm of [least, most, (least + most) / 2]) {
      expect(reachOf(stretchOutline(square, 2, axis, mm), 2, axis)).toBeCloseTo(mm, 1);
    }
    expect(reachOf(stretchOutline(square, 2, axis, 2 * most), 2, axis)).toBeCloseTo(most, 1);
  },
);
