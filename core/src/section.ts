/** Outline of a row in polar form about its centre, before it is scaled to the row's size. */
export interface Outline {
  aspect: number;
  squareness: number;
  lobeDepth: number;
}

/** Radius of an outline at one angle, with its derivatives. */
export interface OutlineSample {
  radius: number;
  /** Derivative by the angle. */
  slope: number;
  /** Derivative along the meridian, given the rates at which the outline changes. */
  rate: number;
}

export const isRound = ({ aspect, squareness, lobeDepth }: Outline): boolean =>
  aspect === 1 && squareness === 0 && lobeDepth === 0;

/**
 * Samples around a row that integrate it to about ten digits. The error of equally spaced samples
 * falls off exponentially with their number times the distance from the real axis at which the
 * outline, as a function of a complex angle, has its nearest singularity.
 */
export function samplesFor({ aspect, squareness, lobeDepth }: Outline, lobes: number): number {
  const distance =
    Math.atanh((2 * Math.sqrt(1 - squareness * squareness)) / (aspect + 1 / aspect)) / 2;
  return 4 * Math.ceil(Math.max(32, 50 / distance, lobeDepth > 0 ? 48 * lobes : 0) / 4);
}

/**
 * The outline is the Fernandez-Guasti squircle x^2 + y^2 - (s x y)^2 = 1, stretched to the aspect
 * ratio: it is smooth for every squareness s below 1, which keeps quadrature around it accurate.
 */
export function sampleOutline(
  { aspect, squareness, lobeDepth }: Outline,
  rates: Outline,
  lobes: number,
  angle: number,
  out: OutlineSample,
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const sin2 = 2 * sin * cos;
  const cos2 = cos * cos - sin * sin;
  const p = (cos * cos) / aspect + sin * sin * aspect;
  const pSlope = sin2 * (aspect - 1 / aspect);
  const pRate = (sin * sin - (cos * cos) / (aspect * aspect)) * rates.aspect;
  const s2 = squareness * squareness;
  const q = sin2 * sin2;
  const root = Math.sqrt(p * p - s2 * q);
  const rootSlope = (p * pSlope - 2 * s2 * sin2 * cos2) / root;
  const rootRate = (p * pRate - squareness * rates.squareness * q) / root;
  const radius = Math.sqrt(2 / (p + root));
  const factor = (-radius * radius * radius) / 4;
  const wave = Math.cos(lobes * angle);
  const lobe = 1 + lobeDepth * wave;
  out.radius = radius * lobe;
  out.slope =
    factor * (pSlope + rootSlope) * lobe - radius * lobeDepth * lobes * Math.sin(lobes * angle);
  out.rate = factor * (pRate + rootRate) * lobe + radius * rates.lobeDepth * wave;
}

const UNCHANGING: Outline = { aspect: 0, squareness: 0, lobeDepth: 0 };

export function outlinePerimeter(outline: Outline, lobes: number, samples: number): number {
  const sample: OutlineSample = { radius: 0, slope: 0, rate: 0 };
  let total = 0;
  for (let i = 0; i < samples; i++) {
    sampleOutline(outline, UNCHANGING, lobes, (2 * Math.PI * i) / samples, sample);
    total += Math.hypot(sample.radius, sample.slope);
  }
  return (total * 2 * Math.PI) / samples;
}
