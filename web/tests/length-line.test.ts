import { expect, test } from 'vitest';
import { lineBeside } from '../src/object/outline.ts';

const placesOf = (path: string) =>
  path.split(/[ML]/).flatMap((place) => {
    const [x, y] = place.split(' ').map(Number);
    return y === undefined ? [] : [{ x, y }];
  });
/** A quarter of a circle, from the top, which is round to the outside or to the inside. */
const quarter = (isHollow: boolean) =>
  Array.from({ length: 25 }, (_, i) => {
    const angle = ((i / 24) * Math.PI) / 2;
    const [sin, cos] = [100 * Math.sin(angle), 100 * Math.cos(angle)];
    return isHollow ? { x: 200 - cos, y: 50 + sin } : { x: 100 + sin, y: 150 - cos };
  });

test('a line runs beside a side from end to end, and its label clear of both', () => {
  for (const isHollow of [false, true]) {
    for (const isDownward of [false, true]) {
      const side = isDownward ? quarter(isHollow) : quarter(isHollow).toReversed();
      const { path, label } = lineBeside(side, isDownward);
      const line = placesOf(path);
      for (const { x, y } of side) {
        const nearest = Math.min(...line.map((one) => Math.hypot(one.x - x, one.y - y)));
        expect(nearest).toBeGreaterThan(9);
        expect(nearest).toBeLessThan(20);
      }
      for (const { x, y } of [...line, ...side]) {
        if (Math.abs(y - label.y) < 15) expect(label.x).toBeGreaterThanOrEqual(x);
      }
    }
  }
});

test('the label of a side that lies stands below it', () => {
  const side = Array.from({ length: 25 }, (_, i) => ({ x: 100 + 4 * i, y: 300 }));
  const { label, away } = lineBeside(side, false);
  expect(label.x).toBeCloseTo(148, 0);
  expect(label.y).toBeGreaterThan(300);
  expect(away).toEqual({ x: 0, y: 1 });
});
