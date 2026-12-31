import { expect, it } from 'vitest';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { setOffset, setSection, sizeOf } from '../src/shape/edits.ts';
import { axisEnd, stretchOutline } from '../src/shape/outline.ts';

const { shape: vase } = STARTING_SHAPES.find(({ id }) => id === 'vase')!.content.design;

it.each([
  ['width', 70],
  ['width', 45],
  ['depth', 70],
  ['depth', 45],
] as const)('takes the %s of an outline as far as it is dragged, %i mm', (axis, mm) => {
  const turned = setSection(setOffset(vase, 2, { x: 12, y: 5 }), 2, { squareness: 0.4, twist: 30 });
  const stretched = stretchOutline(turned, 2, axis, mm);
  const { x, y } = axisEnd(stretched, 2, axis);
  expect(Math.hypot(x - 12, y - 5)).toBeCloseTo(mm, 1);
  expect(sizeOf(stretched, 2)).toBe(sizeOf(vase, 2));
});
