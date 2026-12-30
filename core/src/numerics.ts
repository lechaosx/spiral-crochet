const GAUSS_OFFSET = Math.sqrt(3 / 5);

/** Three-point Gauss-Legendre quadrature over one panel. */
export function integratePanel(f: (x: number) => number, from: number, to: number): number {
  const middle = (from + to) / 2;
  const half = (to - from) / 2;
  const spread = half * GAUSS_OFFSET;
  return (half * (5 * f(middle - spread) + 8 * f(middle) + 5 * f(middle + spread))) / 9;
}

/** Weights of six neighbouring samples for the area between two of them, times 1440. */
const FIRST_INTERVAL = [475, 1427, -798, 482, -173, 27];
const SECOND_INTERVAL = [-27, 637, 1022, -258, 77, -11];
const MIDDLE_INTERVAL = [11, -93, 802, 802, -93, 11];

/**
 * Running integral of equally spaced samples, from the quintic through the six samples nearest to
 * each interval. Needs at least six samples.
 */
export function cumulativeIntegral(samples: Float64Array, step: number): Float64Array {
  const total = new Float64Array(samples.length);
  const last = samples.length - 1;
  for (let i = 0; i < last; i++) {
    const toEnd = last - 1 - i;
    const isLate = toEnd < 2;
    const edge = isLate ? toEnd : i;
    const weights = [FIRST_INTERVAL, SECOND_INTERVAL][edge] ?? MIDDLE_INTERVAL;
    const start = isLate ? last : Math.max(0, i - 2);
    const direction = isLate ? -1 : 1;
    let area = 0;
    for (let k = 0; k < 6; k++) area += weights[k] * samples[start + direction * k];
    total[i + 1] = total[i] + (area * step) / 1440;
  }
  return total;
}

/** Cubic on 0..1 with the given values and slopes at its ends. */
export function hermite(from: number, to: number, m0: number, m1: number, t: number): number {
  const change = to - from;
  return from + t * (m0 + t * (3 * change - 2 * m0 - m1 + t * (m0 + m1 - 2 * change)));
}

/** Derivative of `hermite` by `t`. */
export function hermiteSlope(from: number, to: number, m0: number, m1: number, t: number): number {
  const change = to - from;
  return m0 + t * (2 * (3 * change - 2 * m0 - m1) + 3 * t * (m0 + m1 - 2 * change));
}

/** Slope of the monotone (Fritsch-Butland) cubic interpolant between two intervals, by their secants. */
export function monotoneSlope(w0: number, w1: number, s0: number, s1: number): number {
  if (s0 * s1 <= 0) return 0;
  const before = 2 * w1 + w0;
  const after = w1 + 2 * w0;
  return (before + after) / (before / s0 + after / s1);
}

/** Slopes at the knots of the monotone cubic interpolant. */
export function monotoneSlopes(x: readonly number[], y: readonly number[]): number[] {
  const last = x.length - 1;
  const width = Array.from({ length: last }, (_, i) => x[i + 1] - x[i]);
  const secant = width.map((w, i) => (y[i + 1] - y[i]) / w);
  if (last === 1) return [secant[0], secant[0]];

  const endSlope = (w0: number, w1: number, s0: number, s1: number) => {
    const slope = ((2 * w0 + w1) * s0 - w0 * s1) / (w0 + w1);
    if (slope * s0 <= 0) return 0;
    return s0 * s1 <= 0 && Math.abs(slope) > 3 * Math.abs(s0) ? 3 * s0 : slope;
  };
  return x.map((_, i) => {
    if (i === 0) return endSlope(width[0], width[1], secant[0], secant[1]);
    if (i === last) {
      return endSlope(width[last - 1], width[last - 2], secant[last - 1], secant[last - 2]);
    }
    return monotoneSlope(width[i - 1], width[i], secant[i - 1], secant[i]);
  });
}

/** Index of the last entry of ascending `values` that is not above `x`, at least 0. */
export function lastIndexAtOrBelow(values: ArrayLike<number>, x: number): number {
  let low = 0;
  let high = values.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (values[middle] <= x) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Lower triangular factor L of a symmetric positive definite matrix, which is L times its transpose. */
export function cholesky(matrix: readonly (readonly number[])[]): number[][] {
  const factor: number[][] = [];
  matrix.forEach((row, i) => {
    factor.push([]);
    for (let j = 0; j <= i; j++) {
      let rest = row[j];
      for (let k = 0; k < j; k++) rest -= factor[i][k] * factor[j][k];
      factor[i].push(i === j ? Math.sqrt(rest) : rest / factor[j][j]);
    }
  });
  return factor;
}

/** Solves L x = b for a lower triangular L. */
export function solveLower(factor: readonly (readonly number[])[], b: readonly number[]): number[] {
  const x: number[] = [];
  factor.forEach((row, i) => {
    let rest = b[i];
    for (let k = 0; k < i; k++) rest -= row[k] * x[k];
    x.push(rest / row[i]);
  });
  return x;
}

/** Piecewise linear interpolation over ascending `x`, constant beyond its ends. */
export function interpolate(x: readonly number[], y: readonly number[], at: number): number {
  const i = Math.min(lastIndexAtOrBelow(x, at), x.length - 2);
  if (i < 0 || at <= x[0]) return y[0];
  if (at >= x[x.length - 1]) return y[y.length - 1];
  return y[i] + ((y[i + 1] - y[i]) * (at - x[i])) / (x[i + 1] - x[i]);
}
