import { describe, expect, it } from 'vitest';
import { boxFromFront, POLAR, polarToMeasure } from '../src/object/from-front.ts';
import { describeObject } from '../src/object/model.ts';
import { patternOf } from '../src/pattern/rest.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';

describe('the box of an object seen from the front', () => {
  const cases = STARTING_SHAPES.flatMap(({ id, content }) =>
    (['top', 'bottom'] as const).flatMap((startsAt) =>
      [POLAR, polarToMeasure(content.design.shape, startsAt)].map((polar) => ({
        ...{ id, startsAt, polar },
        design: content.design,
      })),
    ),
  );
  it.each(cases)(
    'holds the stitches closely, for $id from its $startsAt, seen at $polar',
    (content) => {
      const { design, startsAt, polar } = content;
      const { generation } = patternOf({ design, startsAt });
      if (!generation.ok) throw new Error('has no stitches');
      const { places } = describeObject(generation, startsAt);
      const seen = { left: 0, right: 0, top: Infinity, bottom: -Infinity };
      for (let i = 0; i < places.length; i += 3) {
        const [x, up, near] = places.subarray(i, i + 3);
        const down = near * Math.cos(polar) - up * Math.sin(polar);
        seen.left = Math.min(seen.left, x);
        seen.right = Math.max(seen.right, x);
        seen.top = Math.min(seen.top, down);
        seen.bottom = Math.max(seen.bottom, down);
      }
      const box = boxFromFront(design.shape, startsAt, polar);
      const space = [
        seen.left - box.left,
        box.right - seen.right,
        seen.top - box.top,
        box.bottom - seen.bottom,
      ];
      expect(Math.min(...space)).toBeGreaterThan(-0.5);
      expect(Math.max(...space)).toBeLessThan(design.gauge.rowHeight);
    },
  );

  it('has its true height where that can be measured, and a flat thing is not a line', () => {
    const shapeOf = (rise: number) => {
      const { shape } = STARTING_SHAPES.find(({ id }) => id === 'cone')!.content.design;
      const [side] = shape.segments;
      return { ...shape, segments: [{ ...side, placement: { kind: 'rise', mm: rise } as const }] };
    };
    const heightOf = (rise: number) => {
      const shape = shapeOf(rise);
      const { top, bottom } = boxFromFront(shape, 'top', polarToMeasure(shape, 'top'));
      return bottom - top;
    };
    expect(heightOf(180)).toBeCloseTo(180);
    expect(heightOf(0)).toBeGreaterThan(20);
  });
});
