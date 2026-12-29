import { expect, it } from 'vitest';
import { cumulativeIntegral } from '../src/numerics.ts';

it('integrates a quintic exactly between all samples', () => {
  const quintic = (x: number) => 6 * x ** 5 - 5 * x ** 4 + 2 * x - 3;
  const integral = (x: number) => x ** 6 - x ** 5 + x ** 2 - 3 * x;
  const step = 0.25;
  const samples = Float64Array.from({ length: 9 }, (_, i) => quintic(i * step));
  cumulativeIntegral(samples, step).forEach((area, i) => {
    expect(area).toBeCloseTo(integral(i * step), 10);
  });
});
