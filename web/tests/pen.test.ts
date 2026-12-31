import { generate } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { withMaterial, withSetGauge } from '../src/projects/material.ts';
import { drawnFromScratch, STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { positionsOf, sketchOf } from '../src/shape/nodes.ts';
import { drawnObject, nextPoint, type PenPoint } from '../src/shape/pen.ts';

const [{ content }] = STARTING_SHAPES;
const point = (
  r: number,
  down: number,
  curve: PenPoint['curve'] = 'straight',
  fabricMm: number | null = null,
): PenPoint => ({ r, down, curve, fabricMm });

/** Points on the sheet, whichever way the work goes. */
function placesOf(points: readonly PenPoint[]) {
  const { shape, startsAt } = drawnObject(points);
  return positionsOf(shape).map(({ r, z }) => ({
    r: expect.closeTo(r, 1),
    down: expect.closeTo(points[0].down + (startsAt === 'top' ? z : -z), 1),
  }));
}

describe('an object drawn point by point', () => {
  const hat = [point(0, 20), point(85, 105, 'oval'), point(85, 185)];
  const bowl = [point(0, 200), point(60, 200), point(90, 120, 'round')];

  it.each([
    ['downwards from the top', hat, 'top'],
    ['upwards from the bottom', bowl, 'bottom'],
  ] as const)('is worked the way it was drawn, %s', (_, points, startsAt) => {
    expect(drawnObject(points).startsAt).toBe(startsAt);
    expect(points.map(({ r, down }) => ({ r, down }))).toEqual(placesOf(points));
    const { shape } = drawnObject(points);
    expect(generate({ ...content.design, shape }).ok).toBe(true);
  });

  it('bulges outwards on arcs in either direction', () => {
    for (const points of [
      [point(50, 0), point(50, 80, 'round')],
      [point(50, 0), point(50, -80, 'round')],
      [point(50, 0), point(80, 100), point(50, 20, 'round')],
    ]) {
      const { rows } = sketchOf(drawnObject(points).shape).at(-1)!;
      const chord = (rows[0].radius + rows[rows.length - 1].radius) / 2;
      expect(rows[rows.length >> 1].radius).toBeGreaterThan(chord + 5);
    }
  });
});

it('a new object is made of what the last one was', () => {
  const { shape, startsAt } = drawnObject([point(30, 0), point(40, 80)]);
  const stitch = { name: 'double crochet (US)', abbreviation: 'DC' };
  const recent = withSetGauge(withMaterial(content, { yarn: 'Sock yarn', hookMm: 2.5, stitch }), {
    rowHeight: 9,
  });
  const made = drawnFromScratch(shape, startsAt, recent);
  expect(made.design.shape).toEqual(shape);
  expect(made).toMatchObject({ material: recent.material, setGauges: recent.setGauges });
  expect(made.design.gauge).toEqual(recent.design.gauge);
  expect(made.design.generation.stitch).toEqual(stitch);
});

describe('typing the next side', () => {
  const pointer = { r: 70, down: 60 };
  const start = [point(50, 20)];

  it('takes the size around and leaves the height to the pointer', () => {
    expect(nextPoint(start, 'straight', pointer, { fabricMm: null, aroundMm: 400 })).toEqual(
      point(400 / (2 * Math.PI), 60),
    );
  });

  it.each(['straight', 'round', 'oval', 'free'] as const)(
    'meets both the length and the size of a %s side',
    (curve) => {
      for (const down of [60, -60]) {
        const next = nextPoint(start, curve, { r: 0, down }, { fabricMm: 90, aroundMm: 400 })!;
        const { shape } = drawnObject([...start, next]);
        expect(sketchOf(shape)[0].fabricMm).toBeCloseTo(90, 1);
        expect(next.r * 2 * Math.PI).toBeCloseTo(400, 6);
        expect(Math.sign(next.down - 20)).toBe(Math.sign(down));
        expect(placesOf([...start, next])[1]).toEqual({ r: next.r, down: next.down });
      }
    },
  );

  it('goes towards the pointer for a length alone', () => {
    const next = nextPoint(start, 'straight', pointer, { fabricMm: 100, aroundMm: null })!;
    expect(Math.hypot(next.r - 50, next.down - 20)).toBeCloseTo(100, 6);
    expect((next.r - 50) / (next.down - 20)).toBeCloseTo(0.5, 6);
  });

  it('refuses a length that does not reach the size', () => {
    expect(nextPoint(start, 'straight', pointer, { fabricMm: 10, aroundMm: 600 })).toBeNull();
  });
});
