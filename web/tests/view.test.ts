import { describe, expect, it } from 'vitest';
import { snapLength, snapPoint } from '../src/shape/view.ts';

it.each([
  ['to another length that is near', 21.2, [0, 20, 40], 2, 20],
  ['to the nearest of them', 31, [30, 32.5], 2, 30],
  ['to a round one where no other is near', 27.3, [0, 20, 40], 2, 27.5],
] as const)('takes a length %s', (_, wanted, others, reach, at) => {
  expect(snapLength(wanted, others, reach, 0.5).at).toBe(at);
});

it('says whether it took over another length', () => {
  expect(snapLength(21, [20], 2, 1).isOther).toBe(true);
  expect(snapLength(25, [20], 2, 1).isOther).toBe(false);
});

describe('a point that is dragged', () => {
  const others = [
    { index: 0, at: { r: 10, z: 0 } },
    { index: 1, at: { r: 20, z: 40 } },
  ];
  const drag = (to: { r: number; z: number }, start: { r: number; z: number }) =>
    snapPoint(to, others, 3, { r: 1, z: 1 }, start);

  it('keeps its size when it goes straight up, however close to the centre line', () => {
    expect(drag({ r: 0.4, z: 75 }, { r: 0.4, z: 60 })).toEqual({
      at: { r: 0.4, z: 75 },
      sizeOf: null,
      heightOf: null,
    });
  });

  it('keeps its size and its height also close to those of another point', () => {
    expect(drag({ r: 18.5, z: 75 }, { r: 18.4, z: 60 }).at.r).toBe(18.4);
    expect(drag({ r: 30, z: 38.5 }, { r: 25, z: 38.4 }).at.z).toBe(38.4);
  });

  it('closes, or takes over what another one has, where that is nearer', () => {
    expect(drag({ r: 0.4, z: 75 }, { r: 1.5, z: 60 })).toMatchObject({
      at: { r: 0 },
      sizeOf: 'axis',
    });
    expect(drag({ r: 19.5, z: 75 }, { r: 18, z: 60 })).toMatchObject({ at: { r: 20 }, sizeOf: 1 });
  });
});
