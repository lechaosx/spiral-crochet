import type { Gauge } from './design.ts';
import type { Piece, Quantity, Reading, Working } from './material.ts';
import { interpolate } from './numerics.ts';

export interface RoundCount {
  readonly round: number;
  readonly stitches: number;
}

/** A working edge: where a piece is or will be measured. */
export interface Place {
  /** Null for a piece that nothing has been measured on. */
  readonly piece: string | null;
  /** The same for two measurements of the same, unchanged edge; null for an edge never measured. */
  readonly edge: string | null;
  /** Completed rounds. A fraction counts a round by the part of it that is worked. */
  readonly round: number;
  /** Known stitch counts of rounds. */
  readonly counts: readonly RoundCount[];
}

/** Whether a quantity depends on how many stitches the working edge has. */
export const isOfEdge = (quantity: Quantity): boolean =>
  quantity !== 'flattened-length' && quantity !== 'standing-height' && quantity !== 'thickness';

/** Rounds over which the growth at an edge is averaged, so that single increases do not count. */
const GROWTH_ROUNDS = 5;

export const stitchesAt = (counts: readonly RoundCount[], round: number): number =>
  interpolate(
    counts.map((count) => count.round),
    counts.map((count) => count.stitches),
    round,
  );

/**
 * Standard deviation of `stitchesAt`. Between two counts any value from one to the other is taken as
 * equally likely half way, and as more certain towards either.
 */
export function stitchesDeviation(counts: readonly RoundCount[], round: number): number {
  const next = counts.findIndex((count) => count.round >= round);
  if (next <= 0) return 0;
  const [below, above] = [counts[next - 1], counts[next]];
  const part = (round - below.round) / (above.round - below.round);
  return (4 * part * (1 - part) * Math.abs(above.stitches - below.stitches)) / Math.sqrt(12);
}

/**
 * How fast an edge grows against the fastest that fabric can without waving: 0 on a straight tube, 1
 * on a flat disc.
 */
export function flareAt({ counts, round }: Place, { stitchWidth, rowHeight }: Gauge): number {
  const since = Math.min(GROWTH_ROUNDS, round);
  const growth = Math.abs(stitchesAt(counts, round) - stitchesAt(counts, round - since)) / since;
  return Math.min(1, (growth * stitchWidth) / (2 * Math.PI * rowHeight));
}

/** Rows that rise by less than this part of their height are taken to add in proportion to it. */
const LEAST_RISE = 0.2;

/**
 * A perfect reading as a sum over the gauge: what each mm of stitch width, row height and thickness
 * adds to it. It is exact for the gauge given, and for any other wherever that gauge is not used.
 */
export function weigh(quantity: Quantity, place: Place, gauge: Gauge): Gauge {
  const { counts, round } = place;
  const stitches = stitchesAt(counts, round);
  switch (quantity) {
    case 'thickness':
      return { stitchWidth: 0, rowHeight: 0, thickness: 1 };
    case 'flattened-length':
      return { stitchWidth: 0, rowHeight: round, thickness: 0 };
    case 'outer-circumference':
      return { stitchWidth: stitches, rowHeight: 0, thickness: Math.PI };
    case 'inner-circumference':
      return { stitchWidth: stitches, rowHeight: 0, thickness: -Math.PI };
    case 'flattened-half-edge':
      return { stitchWidth: stitches / 2, rowHeight: 0, thickness: 1 };
    case 'flattened-width': {
      // A cone lies flat as a sector, whose edge is an arc. The width is the chord across it.
      const bend = (flareAt(place, gauge) * Math.PI) / 2;
      const chord = bend < 1e-6 ? 1 : Math.sin(bend) / bend;
      return { stitchWidth: (chord * stitches) / 2, rowHeight: 0, thickness: 1 };
    }
    case 'standing-height': {
      // Rows that grow lean outwards and add less to the height: the root of the difference of two
      // squares, which is their difference over the root.
      let [stitchWidth, rowHeight] = [0, 0];
      for (let from = 0; from < round; from++) {
        const part = Math.min(1, round - from);
        const wider = (stitchesAt(counts, from + part) - stitchesAt(counts, from)) / (2 * Math.PI);
        const side = part * gauge.rowHeight;
        const lean = wider * gauge.stitchWidth;
        const rise = Math.max(LEAST_RISE * side, Math.sqrt(Math.max(0, side ** 2 - lean ** 2)));
        if (Math.abs(lean) >= side) continue;
        rowHeight += (part * side) / rise;
        stitchWidth -= (wider * lean) / rise;
      }
      return { stitchWidth, rowHeight, thickness: 0 };
    }
  }
}

/** What a perfect reading would show with a gauge, in mm. */
export function idealReading(quantity: Quantity, place: Place, gauge: Gauge): number {
  const { stitchWidth, rowHeight, thickness } = weigh(quantity, place, gauge);
  return (
    stitchWidth * gauge.stitchWidth + rowHeight * gauge.rowHeight + thickness * gauge.thickness
  );
}

/** Standard deviation of a careful reading, in mm. Assumed: nothing was measured often enough. */
const USUAL_DEVIATION: Readonly<Record<Quantity, number>> = {
  'outer-circumference': 3,
  'inner-circumference': 3,
  'flattened-width': 1.5,
  'flattened-half-edge': 4,
  'flattened-length': 5,
  'standing-height': 15,
  thickness: 0.5,
};

export const usualDeviation = (quantity: Quantity): number => USUAL_DEVIATION[quantity];

/**
 * Standard deviation of what a flattened edge shows, as a fraction of its size, if it grows as fast
 * as a flat disc. Such fabric does not lie flat without folds, and how much they hide is not known.
 */
const FLARED_DEVIATION = 0.2;

/** Standard deviation of a reading at an edge, beyond that of reading the tape. */
export function flatDeviation(quantity: Quantity, place: Place, gauge: Gauge): number {
  if (quantity !== 'flattened-width' && quantity !== 'flattened-half-edge') return 0;
  const { stitchWidth } = weigh(quantity, place, gauge);
  return FLARED_DEVIATION * flareAt(place, gauge) * stitchWidth * gauge.stitchWidth;
}

/** A reading as a value with a standard deviation; null if there is none. */
export function readValue(
  quantity: Quantity,
  reading: Reading,
): { readonly mm: number; readonly sd: number } | null {
  const usual = USUAL_DEVIATION[quantity];
  switch (reading.kind) {
    case 'value':
      return {
        mm: reading.mm,
        sd: reading.plusMinusMm === null ? usual : reading.plusMinusMm / 2,
      };
    case 'approximate':
      return { mm: reading.mm, sd: 2 * usual };
    case 'range': {
      const { fromMm, toMm, isApproximate } = reading;
      const sd = Math.max(usual, (toMm - fromMm) / 4);
      return { mm: (fromMm + toMm) / 2, sd: isApproximate ? 2 * sd : sd };
    }
    case 'slightly-above':
      // By about as much as shows on a tape.
      return { mm: reading.mm + usual, sd: Math.SQRT2 * usual };
    case 'not-taken':
      return null;
  }
}

/** The edge of a piece after a round of one of its workings. */
export function placeIn({ id, workings }: Piece, working: Working, round: number): Place {
  // The working and those it continues, latest first, each with its last round that was kept.
  const kept = [{ working, last: Number.POSITIVE_INFINITY }];
  for (let from = working.continues; from !== null; ) {
    const { working: earlierId, round: until } = from;
    const earlier = workings.find((other) => other.id === earlierId);
    if (earlier === undefined) break;
    kept.push({ working: earlier, last: Math.min(until, kept[kept.length - 1].last) });
    from = earlier.continues;
  }
  // Rounds up to the one it continues from belong to the earlier working.
  const owner = kept.find(({ working: { continues } }) => round > (continues?.round ?? 0));
  return {
    piece: id,
    edge: `${id}/${(owner ?? kept[0]).working.id}/${round}`,
    round,
    counts: kept
      .reverse()
      .flatMap(({ working: { counts }, last }) => counts.filter((count) => count.round <= last)),
  };
}
