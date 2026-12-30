import type { Gauge } from './design.ts';
import { isByRuler, type MaterialProfile, QUANTITIES, type Quantity } from './material.ts';
import {
  flatDeviation,
  isOfEdge,
  type Place,
  placeIn,
  readValue,
  stitchesAt,
  stitchesDeviation,
  usualDeviation,
  weigh,
} from './measuring.ts';
import { cholesky, solveLower } from './numerics.ts';

/**
 * What a set of measurements says about the gauge.
 *
 * Every reading is taken as a weighted sum of the gauge, plus deviations that are normally
 * distributed: one of the piece, in stitch width and in row height; one of the edge, in stitch width;
 * and one of the reading. Pieces that are worked flat also share how they differ from spirals.
 * Measurements that share a piece or an edge share its deviation, which is what keeps many
 * measurements of one piece from counting as many pieces. Learning is conditioning this normal
 * distribution on the readings.
 */
export interface GaugeModel {
  readonly start: MaterialProfile['start'];
  /** The gauge that the variability of pieces and edges is a fraction of. */
  readonly scale: Gauge;
  readonly observations: readonly Observation[];
  readonly unused: readonly UnusedMeasurement[];
  /** The possible sizes of the variability, each weighed by how well it explains the readings. */
  readonly levels: readonly Level[];
}

/** A size of a piece that follows from the gauge. */
interface Size {
  /** Of each mm of the gauge. */
  readonly weights: Gauge;
  readonly piece: string | null;
  readonly isFlat: boolean;
  /** Null for an edge that is not measured. */
  readonly edge: string | null;
  /** False leaves out how the edge deviates from its piece. */
  readonly varies: boolean;
}

export interface Observation extends Size {
  readonly mm: number;
  /** Standard deviation of the reading. */
  readonly sd: number;
}

export interface UnusedMeasurement {
  readonly piece: string;
  readonly working: string;
  /** Position in the working's list of measurements. */
  readonly index: number;
  /** `too-uncertain`: a piece that stands drapes, by an amount that is not known. */
  readonly reason: 'not-taken' | 'doubted' | 'place-unknown' | 'count-unknown' | 'too-uncertain';
}

/** Standard deviations of the size of stitches, as fractions of it. */
interface Variability {
  readonly betweenPieces: number;
  readonly betweenEdges: number;
}

interface Level extends Variability {
  readonly weight: number;
  /** Factor of the covariance of the readings, and their deviations from the start in its terms. */
  readonly factor: readonly (readonly number[])[];
  readonly surprises: readonly number[];
}

const KEYS = ['stitchWidth', 'rowHeight', 'thickness'] as const;

/**
 * Variabilities that are the most plausible before anything is measured, with half or double that one
 * standard deviation away. Pieces are taken to differ by more than edges, being worked at other times.
 */
const LIKELY: Variability = { betweenPieces: 0.04, betweenEdges: 0.03 };
const plausibility = (variability: number, likely: number) =>
  Math.exp(-(Math.log2(variability / likely) ** 2) / 2);
const VARIABILITIES: readonly Variability[] = [0.0075, 0.015, 0.03, 0.06, 0.12].flatMap(
  (betweenPieces) =>
    [0.0075, 0.01, 0.015, 0.02, 0.03, 0.04, 0.06, 0.08, 0.12].map((betweenEdges) => ({
      betweenPieces,
      betweenEdges,
    })),
);

/**
 * How much the stitches of pieces worked flat in rows, turned or cut off after each, are taken to
 * differ from those of a spiral in the same material, as a standard deviation and a fraction of
 * their size. Assumed: it was never measured.
 */
const FLAT_DIFFERENCE = 0.05;

const sizeAt = (quantity: Quantity, place: Place, gauge: Gauge, counted?: number): Size => ({
  weights: weigh(quantity, place, gauge, counted),
  piece: place.piece,
  isFlat: place.isFlat,
  edge: place.edge,
  varies: isOfEdge(quantity) || quantity === 'counted-stitches',
});

function covariance(
  { start, scale }: Pick<GaugeModel, 'start' | 'scale'>,
  { betweenPieces, betweenEdges }: Variability,
  a: Size,
  b: Size,
): number {
  const product = (key: (typeof KEYS)[number], unit: number) =>
    a.weights[key] * b.weights[key] * unit ** 2;
  const width = product('stitchWidth', scale.stitchWidth);
  const both = width + product('rowHeight', scale.rowHeight);
  const isSamePiece = a === b || (a.piece !== null && a.piece === b.piece);
  const isSameEdge = a === b || (a.edge !== null && a.edge === b.edge);
  let total = 0;
  for (const key of KEYS) total += product(key, start.uncertainty[key] * start[key]);
  if (isSamePiece) total += betweenPieces ** 2 * both;
  if (a.isFlat && b.isFlat) total += FLAT_DIFFERENCE ** 2 * both;
  if (isSameEdge && a.varies && b.varies) total += betweenEdges ** 2 * width;
  return total;
}

/**
 * The readings of a profile that something can be learned from, and the others with the reason.
 * Slopes, which decide what thickness adds, are those that the stitch counts have in `gauge`.
 */
export function readingsOf({ start, pieces }: MaterialProfile, gauge: Gauge = start) {
  const observations: (Observation & { readonly quantity: Quantity; readonly place: Place })[] = [];
  const unused: UnusedMeasurement[] = [];
  for (const piece of pieces) {
    for (const working of piece.workings) {
      working.measurements.forEach(({ quantity, counted, reading, round, doubt }, index) => {
        const skip = (reason: UnusedMeasurement['reason']) =>
          unused.push({ piece: piece.id, working: working.id, index, reason });
        const value = readValue(quantity, reading);
        const noted = placeIn(piece, working, round ?? 1);
        // Stitches in rounds that were not noted may all be from the same one.
        const edge = round === null ? `${piece.id}/${working.id}/not noted` : noted.edge;
        const place = { ...noted, edge };
        const { counts } = place;
        // Rounds are noted as whole numbers, and an edge can be a little short of one.
        const isCounted =
          counts.length > 0 &&
          place.round >= counts[0].round - 0.5 &&
          place.round <= counts[counts.length - 1].round + 0.5;
        if (value === null) skip('not-taken');
        else if (doubt !== null) skip('doubted');
        else if (quantity === 'standing-height') skip('too-uncertain');
        else if (quantity !== 'thickness' && !isByRuler(quantity) && round === null) {
          skip('place-unknown');
        } else if (isOfEdge(quantity) && !isCounted) skip('count-unknown');
        else {
          const size = sizeAt(quantity, place, gauge, counted);
          const uncounted =
            (size.weights.stitchWidth * stitchesDeviation(counts, place.round)) /
            stitchesAt(counts, place.round);
          const sd = Math.hypot(
            value.sd,
            flatDeviation(quantity, place, gauge),
            isOfEdge(quantity) ? uncounted * gauge.stitchWidth : 0,
          );
          observations.push({ ...size, quantity, place, mm: value.mm, sd });
        }
      });
    }
  }
  return { observations, unused };
}

/** Times that a gauge is learned, each time with slopes and variabilities of the size learned before. */
const PASSES = 3;

/** Learns from the measurements of all pieces of a profile. */
export function learnGauge(profile: MaterialProfile): GaugeModel {
  const learn = (gauge: Gauge) => {
    const { observations, unused } = readingsOf(profile, gauge);
    return { ...learnFrom(profile.start, observations, gauge), unused };
  };
  let model = learn(profile.start);
  for (let pass = 1; pass < PASSES; pass++) model = learn(designGauge(gaugeOf(model, null)));
  return model;
}

const atGauge = ({ weights }: Size, gauge: Gauge): number =>
  KEYS.reduce((sum, key) => sum + weights[key] * gauge[key], 0);

export function learnFrom(
  start: MaterialProfile['start'],
  observations: readonly Observation[],
  scale: Gauge = start,
): GaugeModel {
  const deviations = observations.map((one) => one.mm - atGauge(one, start));
  const fitted = VARIABILITIES.map((variability) => {
    const factor = cholesky(
      observations.map((a, i) =>
        observations
          .slice(0, i + 1)
          .map(
            (b, j) => covariance({ start, scale }, variability, a, b) + (i === j ? a.sd ** 2 : 0),
          ),
      ),
    );
    const surprises = solveLower(factor, deviations);
    let logLikelihood = 0;
    surprises.forEach((surprise, i) => {
      logLikelihood -= surprise ** 2 / 2 + Math.log(factor[i][i]);
    });
    return { ...variability, factor, surprises, logLikelihood };
  });
  const best = Math.max(...fitted.map(({ logLikelihood }) => logLikelihood));
  const weights = fitted.map(
    ({ betweenPieces, betweenEdges, logLikelihood }) =>
      plausibility(betweenPieces, LIKELY.betweenPieces) *
      plausibility(betweenEdges, LIKELY.betweenEdges) *
      Math.exp(logLikelihood - best),
  );
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const levels = fitted.map(({ logLikelihood: _, ...level }, i) => ({
    ...level,
    weight: weights[i] / total,
  }));
  return { start, scale, observations, unused: [], levels };
}

export interface Estimate {
  readonly mm: number;
  readonly sd: number;
}

/** For each variability, its weight and how two sizes vary together given the readings. */
function jointly(model: GaugeModel, a: Size, b: Size) {
  const { observations, levels } = model;
  return levels.map((level) => {
    const { weight, factor, surprises } = level;
    const known = (of: Size) =>
      solveLower(
        factor,
        observations.map((observation) => covariance(model, level, observation, of)),
      );
    const [knownA, knownB] = [known(a), known(b)];
    const dot = (x: readonly number[], y: readonly number[]) =>
      x.reduce((sum, value, i) => sum + value * y[i], 0);
    return {
      weight,
      shift: dot(knownA, surprises),
      variance: covariance(model, level, a, a) - dot(knownA, knownA),
      covariance: covariance(model, level, a, b) - dot(knownA, knownB),
      otherVariance: covariance(model, level, b, b) - dot(knownB, knownB),
    };
  });
}

export function estimate(model: GaugeModel, size: Size): Estimate {
  const levels = jointly(model, size, size);
  const mean = (value: (level: (typeof levels)[number]) => number) =>
    levels.reduce((sum, level) => sum + level.weight * value(level), 0);
  const shift = mean((level) => level.shift);
  const variance = mean((level) => level.variance + (level.shift - shift) ** 2);
  return { mm: atGauge(size, model.start) + shift, sd: Math.sqrt(variance) };
}

/** A part of the gauge itself, as a size. */
const partOf = (
  { observations }: GaugeModel,
  key: (typeof KEYS)[number],
  piece: string | null,
): Size => ({
  weights: { stitchWidth: 0, rowHeight: 0, thickness: 0, [key]: 1 },
  piece,
  isFlat: observations.some((one) => one.isFlat && one.piece === piece),
  edge: null,
  varies: false,
});

export interface LearnedGauge extends Variability {
  readonly stitchWidth: Estimate;
  readonly rowHeight: Estimate;
  readonly thickness: Estimate;
}

/** The gauge of a measured piece, or with null that of the next piece, worked in a spiral. */
export function gaugeOf(model: GaugeModel, piece: string | null): LearnedGauge {
  const mean = (value: (level: Level) => number) =>
    model.levels.reduce((sum, level) => sum + level.weight * value(level), 0);
  return {
    stitchWidth: estimate(model, partOf(model, 'stitchWidth', piece)),
    rowHeight: estimate(model, partOf(model, 'rowHeight', piece)),
    thickness: estimate(model, partOf(model, 'thickness', piece)),
    betweenPieces: mean((level) => level.betweenPieces),
    betweenEdges: mean((level) => level.betweenEdges),
  };
}

export const designGauge = ({ stitchWidth, rowHeight, thickness }: LearnedGauge): Gauge => ({
  stitchWidth: stitchWidth.mm,
  rowHeight: rowHeight.mm,
  thickness: thickness.mm,
});

export interface Prediction {
  readonly mm: number;
  /** What is not known about the size of the stitches. Measuring this piece reduces it. */
  readonly gaugeSd: number;
  /** How much the edge will differ from the rest of the piece. Measuring other edges does not help. */
  readonly fabricSd: number;
  /** What a careful reading adds. */
  readonly readingSd: number;
  /** Meant to hold the size itself, or what a tape shows of it, 9 times out of 10. */
  readonly interval: Interval;
  readonly readingInterval: Interval;
}

export interface Interval {
  readonly from: number;
  readonly to: number;
}

/** Standard deviations either side of the mean that hold 90 % of a normal distribution. */
const NINE_IN_TEN = 1.645;

/** `counted` is how many stitches or rows a ruler is laid over. */
export function predictReading(
  model: GaugeModel,
  quantity: Quantity,
  place: Place,
  counted?: number,
): Prediction {
  const gauge = designGauge(gaugeOf(model, place.piece));
  const size = sizeAt(quantity, place, gauge, counted);
  const { mm, sd } = estimate(model, size);
  const gaugeSd = Math.min(sd, estimate(model, { ...size, varies: false }).sd);
  const readingSd = Math.hypot(usualDeviation(quantity), flatDeviation(quantity, place, gauge));
  const within = (deviation: number): Interval => ({
    from: Math.max(0, mm - NINE_IN_TEN * deviation),
    to: mm + NINE_IN_TEN * deviation,
  });
  return {
    mm,
    gaugeSd,
    fabricSd: Math.sqrt(sd ** 2 - gaugeSd ** 2),
    readingSd,
    interval: within(sd),
    readingInterval: within(Math.hypot(sd, readingSd)),
  };
}

export interface Suggestion {
  readonly quantity: Quantity;
  /** Stitches or rows to lay a ruler over; null for other measurements. */
  readonly counted: number | null;
  /** Standard deviation of the size that is asked about, before and after measuring. */
  readonly beforeMm: number;
  readonly afterMm: number;
}

export interface Suggestions {
  /** Null when nothing that can be measured now is worth it. */
  readonly best: Suggestion | null;
  /** Everything that can be measured now, the most useful first. */
  readonly all: readonly Suggestion[];
}

/**
 * Shortest edge that a tape is easily laid around, shortest that a hand with a tape fits into, and
 * shortest piece whose length shows, in mm.
 */
const TAPE_AROUND = 100;
const TAPE_INSIDE = 300;
const TAPE_ALONG = 30;

/** Fewest stitches or rows that a ruler is laid over, and most that are easily counted. */
const RULER_OVER = { least: 5, most: 20 };

/** What a ruler can be laid over at an edge. Only half of a tube is in view when it lies flat. */
function countableAt(quantity: Quantity, { counts, round, isFlat }: Place): number | null {
  if (!isByRuler(quantity)) return null;
  const inView = stitchesAt(counts, round) / (isFlat ? 1 : 2);
  const there = quantity === 'counted-rows' ? round : inView;
  return Math.min(RULER_OVER.most, Math.floor(there));
}

/** A measurement is worth taking if it takes this much off the standard deviation. */
const WORTHWHILE_SHARE = 0.1;
const WORTHWHILE_MM = 1;

/** Of measurements that gain almost the same, the one listed first in `QUANTITIES` is suggested. */
const NEARLY_AS_GOOD = 0.9;

/** Ranks what can be measured at an edge by how much it says about the size of another one. */
export function suggestMeasurements(
  model: GaugeModel,
  now: Place,
  about: { readonly quantity: Quantity; readonly place: Place },
): Suggestions {
  const gauge = designGauge(gaugeOf(model, now.piece));
  const wanted = sizeAt(about.quantity, about.place, gauge);
  const isFeasible = (quantity: Quantity) => {
    if (quantity === 'standing-height') return false;
    if (quantity === 'thickness') return true;
    if (isByRuler(quantity)) return countableAt(quantity, now)! >= RULER_OVER.least;
    if (now.isFlat) return false;
    const expected = atGauge(sizeAt(quantity, now, gauge), gauge);
    if (quantity === 'outer-circumference') return expected >= TAPE_AROUND;
    if (quantity === 'inner-circumference') return expected >= TAPE_INSIDE;
    return now.round * gauge.rowHeight >= TAPE_ALONG;
  };
  const all = QUANTITIES.filter(isFeasible).map((quantity): Suggestion => {
    const counted = countableAt(quantity, now);
    const candidate = sizeAt(quantity, now, gauge, counted ?? undefined);
    const reading = usualDeviation(quantity) ** 2 + flatDeviation(quantity, now, gauge) ** 2;
    const levels = jointly(model, wanted, candidate);
    const shift = levels.reduce((sum, level) => sum + level.weight * level.shift, 0);
    let [before, after] = [0, 0];
    for (const level of levels) {
      const variance = level.variance + (level.shift - shift) ** 2;
      before += level.weight * variance;
      after += level.weight * (variance - level.covariance ** 2 / (level.otherVariance + reading));
    }
    return { quantity, counted, beforeMm: Math.sqrt(before), afterMm: Math.sqrt(after) };
  });
  const gainOf = ({ beforeMm, afterMm }: Suggestion) => beforeMm - afterMm;
  const isWorthwhile = (suggestion: Suggestion) =>
    gainOf(suggestion) >= Math.max(WORTHWHILE_MM, WORTHWHILE_SHARE * suggestion.beforeMm);
  const most = Math.max(...all.map(gainOf));
  const best = all.find((one) => isWorthwhile(one) && gainOf(one) >= NEARLY_AS_GOOD * most);
  return { best: best ?? null, all: all.toSorted((a, b) => gainOf(b) - gainOf(a)) };
}
