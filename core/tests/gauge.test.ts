import { describe, expect, it } from 'vitest';
import { readingsOf } from '../src/gauge.ts';
import {
  gaugeOf,
  learnGauge,
  type MaterialProfile,
  type Measurement,
  type Place,
  placeIn,
  predictReading,
  type Quantity,
  startingProfile,
  suggestMeasurements,
  type Working,
} from '../src/index.ts';
import { EARLIER_HAT } from '../validation/examples.ts';
import { learnSwatches } from '../validation/swatches.ts';

const STITCH = { name: 'any stitch', abbreviation: 'ST' };
const NOTHING = startingProfile({ name: '', yarn: '', hookMm: 4, stitch: STITCH, tension: '' });
const HAT = 'earlier-hat';

const take = (quantity: Quantity, round: number | null, mm: number): Measurement => ({
  quantity,
  reading: { kind: 'value', mm, plusMinusMm: null },
  round,
  doubt: null,
  note: '',
});

const ROUNDS = Array.from({ length: 30 }, (_, i) => ({ round: i + 1, stitches: 40 + i }));

const withPieces = (
  pieces: readonly (readonly [string, readonly Measurement[]])[],
): MaterialProfile => ({
  ...NOTHING,
  pieces: pieces.map(([id, measurements]) => ({
    id,
    isFlat: false,
    remarks: [],
    workings: [
      {
        id: 'only',
        continues: null,
        unravelled: false,
        counts: ROUNDS,
        measurements: [...measurements],
      },
    ],
  })),
});

const edge = (piece: string | null, stitches: number, round = 40): Place => ({
  piece,
  isFlat: false,
  edge: null,
  round,
  counts: [{ round, stitches }],
});

/** Tape around the outside of stitches 6 mm wide in fabric 4 mm thick. */
const around = (round: number) =>
  take('outer-circumference', round, (39 + round) * 6 + Math.PI * 4);

describe('the learned gauge', () => {
  it('weighs a reading against what was assumed by their precision', () => {
    const { thickness } = gaugeOf(
      learnGauge(withPieces([['a', [take('thickness', null, 5)]]])),
      null,
    );
    // Assumed 4 mm give or take 1.2, read as 5 mm give or take 0.5.
    const [assumed, read] = [1 / 1.2 ** 2, 1 / 0.5 ** 2];
    expect(thickness.mm).toBeCloseTo((4 * assumed + 5 * read) / (assumed + read), 6);
    expect(thickness.sd).toBeCloseTo(1 / Math.sqrt(assumed + read), 6);
  });

  it('finds the stitches of a piece, whatever it assumed before', () => {
    const readings = [5, 10, 15, 20, 25].flatMap((round) => [
      around(round),
      take('flattened-length', round, round * 7.5),
    ]);
    const { stitchWidth, rowHeight } = gaugeOf(learnGauge(withPieces([['a', readings]])), 'a');
    expect(Math.abs(stitchWidth.mm - 6)).toBeLessThan(0.05);
    expect(Math.abs(rowHeight.mm - 7.5)).toBeLessThan(0.1);
  });

  it('does not take many measurements of one piece for many pieces', () => {
    const rounds = Array.from({ length: 24 }, (_, i) => i + 1);
    const widthOf = (pieces: Parameters<typeof withPieces>[0]) => {
      const model = learnGauge(withPieces(pieces));
      return { piece: gaugeOf(model, 'a').stitchWidth.sd, next: gaugeOf(model, null) };
    };
    const uneven = (round: number) => {
      const scatter = round % 2 === 0 ? 0.025 : -0.025;
      return take('outer-circumference', round, (39 + round) * 6 * (1 + scatter) + Math.PI * 4);
    };
    const one = widthOf([['a', rounds.map(uneven)]]);
    const { stitchWidth, betweenPieces } = one.next;
    // The next piece differs from this one by at least what pieces are assumed to differ by.
    expect(stitchWidth.sd).toBeGreaterThan(betweenPieces * stitchWidth.mm);
    expect(stitchWidth.sd).toBeGreaterThan(3 * one.piece);
    const many = widthOf(
      'abcdef'.split('').map((id, i) => [id, rounds.slice(4 * i, 4 * i + 4).map(uneven)]),
    );
    expect(many.next.stitchWidth.sd).toBeLessThan(stitchWidth.sd);
  });

  it('does not take repeated readings of one edge for many edges', () => {
    const sdOf = (rounds: readonly number[]) =>
      gaugeOf(learnGauge(withPieces([['a', rounds.map(around)]])), 'a').stitchWidth.sd;
    expect(sdOf([20, 20, 20, 20])).toBeGreaterThan(1.5 * sdOf([17, 18, 19, 20]));
  });

  it('finds how much edges vary', () => {
    const uneven = Array.from({ length: 24 }, (_, i) => {
      const size = (40 + i) * 6 * (i % 2 === 0 ? 1.05 : 0.95);
      return take('outer-circumference', i + 1, size + Math.PI * 4);
    });
    const { betweenEdges } = gaugeOf(learnGauge(withPieces([['a', uneven]])), 'a');
    // Only a few sizes are considered, each about half as large again as the one before.
    expect(betweenEdges).toBeGreaterThan(0.05 / 1.5);
    expect(betweenEdges).toBeLessThan(0.05 * 1.5);
  });

  it('relies less on flat measurements where a piece widens', () => {
    const sdOf = (growth: number) => {
      const profile = withPieces([['a', [take('flattened-half-edge', 20, 180)]]]);
      const [piece] = profile.pieces;
      const counts = ROUNDS.map(({ round }) => ({ round, stitches: 60 + growth * (round - 20) }));
      const workings = [{ ...piece.workings[0], counts }];
      const model = learnGauge({ ...profile, pieces: [{ ...piece, workings }] });
      return gaugeOf(model, 'a').stitchWidth.sd;
    };
    expect(sdOf(5)).toBeGreaterThan(1.5 * sdOf(0));
  });

  it('says nothing about rows without a length', () => {
    const { start } = EARLIER_HAT;
    const [piece] = EARLIER_HAT.pieces;
    const workings = piece.workings.map((working) => ({
      ...working,
      measurements: working.measurements.filter(({ quantity }) => quantity !== 'flattened-length'),
    }));
    const model = learnGauge({ ...EARLIER_HAT, pieces: [{ ...piece, workings }] });
    expect(gaugeOf(model, HAT).rowHeight.mm).toBeCloseTo(start.rowHeight, 9);
  });

  it('learns from several pieces how much the next one may differ', () => {
    const widths = (scatter: number) =>
      [-1, 1, -1, 1, -1, 1].map((sign, i): readonly [string, Measurement[]] => [
        `${i}`,
        [6, 12, 18, 24].map((round) =>
          take('outer-circumference', round, (39 + round) * 6 * (1 + sign * scatter) + Math.PI * 4),
        ),
      ]);
    const [alike, different] = [0, 0.08].map((scatter) =>
      gaugeOf(learnGauge(withPieces(widths(scatter))), null),
    );
    expect(different.betweenPieces).toBeGreaterThan(3 * alike.betweenPieces);
    expect(different.stitchWidth.sd / different.stitchWidth.mm).toBeGreaterThan(0.08);
    expect(alike.stitchWidth.sd / alike.stitchWidth.mm).toBeLessThan(0.03);
  });
});

/** Rounds that each widen by a number of stitches, up to one of 100. */
const widening = (piece: string | null, growth: number): Place => ({
  ...edge(piece, 100),
  counts: Array.from({ length: 11 }, (_, i) => ({
    round: 30 + i,
    stitches: 100 - growth * (10 - i),
  })),
});

describe('a tape around an edge', () => {
  const { stitchWidth, rowHeight, thickness } = NOTHING.start;
  const flat = (2 * Math.PI * rowHeight) / stitchWidth;

  it.each([
    ['an upright wall', 0, 1],
    ['a side that leans out by 30 degrees', 0.5, Math.sqrt(3) / 2],
    ['a side that leans in by 30 degrees', -0.5, Math.sqrt(3) / 2],
    ['a flat brim', 1, 0],
  ])('goes around as much of the thickness as lies across it: %s', (_, slope, part) => {
    const model = learnGauge(NOTHING);
    const place = widening(null, slope * flat);
    const around = (quantity: Quantity) => predictReading(model, quantity, place).mm;
    const middle = 100 * stitchWidth;
    expect(around('outer-circumference')).toBeCloseTo(middle + part * Math.PI * thickness, 6);
    expect(around('inner-circumference')).toBeCloseTo(middle - part * Math.PI * thickness, 6);
  });

  it('finds the stitches of a tall fabric that widens', () => {
    const [width, height, thick] = [5, 11, 3];
    const place = widening('a', 9);
    const upright = Math.sqrt(1 - ((9 * width) / (2 * Math.PI * height)) ** 2);
    const exact = { kind: 'value', plusMinusMm: 0.1 } as const;
    const measurements: Measurement[] = [
      { ...take('thickness', 40, 1), reading: { ...exact, mm: thick } },
      { ...take('counted-rows', 40, 1), counted: 10, reading: { ...exact, mm: 10 * height } },
      ...[38, 39, 40].map((round) => ({
        ...take('outer-circumference', round, 1),
        reading: {
          ...exact,
          mm: (100 - 9 * (40 - round)) * width + Math.PI * thick * upright,
        },
      })),
    ];
    const profile = withPieces([['a', measurements]]);
    const [piece] = profile.pieces;
    const workings = [{ ...piece.workings[0], counts: [...place.counts] }];
    const learned = gaugeOf(learnGauge({ ...profile, pieces: [{ ...piece, workings }] }), 'a');
    expect(Math.abs(learned.stitchWidth.mm / width - 1)).toBeLessThan(0.002);
  });
});

describe('a ruler over counted stitches or rows', () => {
  const ruler = (quantity: Quantity, counted: number, mm: number, round: number | null = null) => ({
    ...take(quantity, round, mm),
    counted,
  });

  it('is enough for a first idea of a new material', () => {
    const swatch = [ruler('counted-stitches', 20, 90), ruler('counted-rows', 10, 118)];
    const before = gaugeOf(learnGauge(NOTHING), null);
    const { stitchWidth, rowHeight } = gaugeOf(learnGauge(withPieces([['swatch', swatch]])), null);
    // Next to nothing is taken for granted about the height of rows.
    expect(before.rowHeight.sd / before.rowHeight.mm).toBeGreaterThan(0.5);
    expect(Math.abs(stitchWidth.mm - 4.5)).toBeLessThan(0.1);
    expect(Math.abs(rowHeight.mm - 11.8)).toBeLessThan(0.15);
    for (const { mm, sd } of [stitchWidth, rowHeight]) {
      expect(sd / mm).toBeGreaterThan(0.04);
      expect(sd / mm).toBeLessThan(0.1);
    }
  });

  it('is one reading beside the others of a piece', () => {
    const widthWith = (more: readonly Measurement[]) =>
      gaugeOf(learnGauge(withPieces([['a', [10, 15, 20].map(around).concat(more)]])), 'a')
        .stitchWidth;
    const [without, withIt] = [
      widthWith([]),
      widthWith([ruler('counted-stitches', 20, 20 * 6.6, 12)]),
    ];
    expect(withIt.mm).toBeGreaterThan(without.mm);
    expect(withIt.mm).toBeLessThan(6.3);
  });

  it('does not take repeated readings of rounds that were not noted for many rounds', () => {
    const sdOf = (rounds: readonly (number | null)[]) => {
      const readings = rounds.map((round) => ruler('counted-stitches', 20, 120, round));
      return gaugeOf(learnGauge(withPieces([['a', readings]])), 'a').stitchWidth.sd;
    };
    expect(sdOf([null, null, null, null])).toBeCloseTo(sdOf([7, 7, 7, 7]), 9);
    expect(sdOf([null, null, null, null])).toBeGreaterThan(sdOf([5, 6, 7, 8]));
  });

  it('says less about a spiral if the swatch was worked flat', () => {
    const swatch = [ruler('counted-stitches', 20, 104), ruler('counted-rows', 20, 120)];
    const sdOf = (isFlat: boolean, piece: string | null) => {
      const profile = withPieces([['swatch', swatch]]);
      const pieces = profile.pieces.map((one) => ({ ...one, isFlat }));
      return gaugeOf(learnGauge({ ...profile, pieces }), piece).rowHeight.sd;
    };
    expect(sdOf(true, null)).toBeGreaterThan(1.15 * sdOf(false, null));
    // Of the swatch itself it says as much.
    expect(sdOf(true, 'swatch')).toBeCloseTo(sdOf(false, 'swatch'), 1);
  });

  it.each([
    ['in a spiral', false],
    ['flat', true],
  ])('states how sure it is of made-up materials, from a swatch worked %s', (_, isFlat) => {
    const { held, bias } = learnSwatches(isFlat, 200);
    // Nine in ten are meant to be held, give or take what 200 draws leave to chance.
    for (const share of [held.swatch, held.next]) {
      expect(share).toBeGreaterThan(0.85);
      expect(share).toBeLessThan(0.95);
    }
    expect(Math.abs(bias)).toBeLessThan(0.01);
  });
});

describe('measurements that are kept but not learned from', () => {
  it('are listed with the reason', () => {
    const readings: Measurement[] = [
      { ...around(5), reading: { kind: 'not-taken' } },
      { ...around(6), doubt: 'tape had slipped' },
      { ...around(7), round: null },
      { ...around(7), round: 31 },
      take('standing-height', 8, 45),
      around(8),
    ];
    const model = learnGauge(withPieces([['a', readings]]));
    expect(model.unused.map(({ index, reason }) => [index, reason])).toEqual([
      [0, 'not-taken'],
      [1, 'doubted'],
      [2, 'place-unknown'],
      [3, 'count-unknown'],
      [4, 'too-uncertain'],
    ]);
    expect(model.observations).toHaveLength(1);
  });

  it('change nothing', () => {
    const doubted = { ...around(6), doubt: 'tape had slipped' };
    const [without, withIt] = [[around(8)], [around(8), doubted]].map((readings) =>
      gaugeOf(learnGauge(withPieces([['a', readings]])), 'a'),
    );
    expect(withIt).toEqual(without);
  });
});

describe('the round of a measurement', () => {
  const counted = (counts: Working['counts'], round: number) => {
    const profile = withPieces([['a', [around(round)]]]);
    const [piece] = profile.pieces;
    const workings = [{ ...piece.workings[0], counts }];
    const { observations, unused } = learnGauge({ ...profile, pieces: [{ ...piece, workings }] });
    return { unused, sd: observations[0]?.sd };
  };

  it('can be a whole number where counts are not', () => {
    // As the rounds of a generated pattern end.
    const counts = ROUNDS.map(({ round, stitches }) => ({ round: round + 0.0167, stitches }));
    for (const round of [1, 20, 30]) {
      const { unused, sd } = counted(counts, round);
      expect(unused).toEqual([]);
      expect(sd).toBeCloseTo(3, 1);
    }
  });

  it('counts for less between counts that are far apart', () => {
    const [few, many] = [40, 60].map((stitches) => ({ round: stitches - 30, stitches }));
    expect(counted([few, many], 20).sd).toBeGreaterThan(20);
    expect(counted([few, { ...many, stitches: 40 }], 20).sd).toBeCloseTo(3, 9);
  });
});

describe('precision of a reading', () => {
  const sdWith = (reading: Measurement['reading']) => {
    const measurement = { ...take('thickness', null, 4), reading };
    return gaugeOf(learnGauge(withPieces([['a', [measurement]]])), 'a').thickness.sd;
  };

  it('is less for an approximate value and for a wide range', () => {
    const usual = sdWith({ kind: 'value', mm: 4, plusMinusMm: null });
    expect(sdWith({ kind: 'approximate', mm: 4 })).toBeGreaterThan(usual);
    const range = { kind: 'range', fromMm: 2, toMm: 6 } as const;
    expect(sdWith({ ...range, isApproximate: false })).toBeGreaterThan(usual);
    expect(sdWith({ ...range, isApproximate: true })).toBeGreaterThan(
      sdWith({ ...range, isApproximate: false }),
    );
    expect(sdWith({ kind: 'slightly-above', mm: 4 })).toBeGreaterThan(usual);
    expect(sdWith({ kind: 'value', mm: 4, plusMinusMm: 0.1 })).toBeLessThan(usual);
  });
});

describe('the earlier hat', () => {
  const [piece] = EARLIER_HAT.pieces;
  const [kept, original, threeIncreases] = piece.workings;

  it('keeps what was unravelled apart from the finished hat', () => {
    const places = [kept, original, threeIncreases].map((working) => placeIn(piece, working, 73));
    expect(places.map(({ counts }) => counts.find(({ round }) => round === 73)?.stitches)).toEqual([
      105, 105, 104,
    ]);
    expect(new Set(places.map((place) => place.edge)).size).toBe(3);
    // Up to round 72 they are one and the same piece of fabric.
    expect(new Set([kept, original].map((working) => placeIn(piece, working, 72).edge)).size).toBe(
      1,
    );
    expect(kept.counts.at(-1)).toEqual({ round: 90, stitches: 184 });
  });

  it('is predicted from its antenna alone', () => {
    const crown = readingsOf(EARLIER_HAT).observations.filter(
      ({ quantity }) => quantity === 'outer-circumference',
    );
    const measurements = kept.measurements.filter(({ round }) => round !== null && round <= 52);
    const antenna = { ...piece, workings: [{ ...kept, measurements }] };
    const model = learnGauge({ ...EARLIER_HAT, pieces: [antenna] });
    const held = crown.filter(({ place, mm }) => {
      const { from, to } = predictReading(model, 'outer-circumference', place).readingInterval;
      return mm >= from && mm <= to;
    });
    expect(crown).toHaveLength(12);
    expect(held.length).toBeGreaterThanOrEqual(10);
  });

  it('stood as high as its rows and stitch counts make it', () => {
    // Read as 390 to 400 mm where it lay about 430 mm long. The model has not learned from either.
    const model = learnGauge(EARLIER_HAT);
    const round = 430 / gaugeOf(model, HAT).rowHeight.mm;
    const { mm } = predictReading(model, 'standing-height', placeIn(piece, kept, round));
    expect(Math.abs(mm - 395)).toBeLessThan(15);
  });
});

describe('a prediction', () => {
  it('has a part that measuring the piece takes away and a part that it does not', () => {
    const predict = (readings: readonly Measurement[]) =>
      predictReading(
        learnGauge(withPieces([['a', readings]])),
        'outer-circumference',
        edge('a', 100),
      );
    const [before, after] = [predict([]), predict([10, 14, 18, 22, 26].map(around))];
    expect(after.gaugeSd).toBeLessThan(before.gaugeSd / 5);
    expect(after.fabricSd).toBeGreaterThan(before.fabricSd / 4);
    expect(after.fabricSd).toBeGreaterThan(after.gaugeSd);
    expect(after.readingInterval.to).toBeGreaterThan(after.interval.to);
  });

  it('of the height of a cone is that of its side', () => {
    // A side that leans out by as much as three fifths of its length rises by four fifths.
    const model = learnGauge(NOTHING);
    const { stitchWidth, rowHeight } = NOTHING.start;
    const growth = (0.6 * rowHeight * 2 * Math.PI) / stitchWidth;
    const counts = Array.from({ length: 21 }, (_, round) => ({ round, stitches: round * growth }));
    const place = { piece: null, isFlat: false, edge: null, round: 20, counts };
    expect(predictReading(model, 'standing-height', place).mm).toBeCloseTo(0.8 * 20 * rowHeight, 6);
  });

  it('of a cone that lies flat is as wide as a sector folded from it', () => {
    const model = learnGauge(NOTHING);
    const { stitchWidth, rowHeight, thickness } = NOTHING.start;
    const counts = Array.from({ length: 21 }, (_, round) => ({ round, stitches: 3 * round }));
    const place = { piece: null, isFlat: false, edge: null, round: 20, counts };
    // Laid flat, a cone is half of its developed sector: an arc of half the circumference.
    const [side, arc] = [20 * rowHeight, (60 * stitchWidth) / 2];
    const chord = 2 * side * Math.sin(arc / side / 2);
    // The folds lean by half the angle of the sector, and with them their half thickness each.
    const folds = thickness * Math.cos(arc / side / 2);
    expect(predictReading(model, 'flattened-width', place).mm).toBeCloseTo(chord + folds, 6);
    expect(predictReading(model, 'flattened-half-edge', place).mm).toBeCloseTo(arc + thickness, 6);
  });
});

describe('the suggested measurement', () => {
  const crown = { quantity: 'outer-circumference', place: edge('new', 100, 72) } as const;

  it('gains what taking it brings', () => {
    const profile = withPieces([['a', [around(6), take('flattened-length', 6, 36)]]]);
    const about = { ...crown, place: edge('a', 100) };
    const now = placeIn(profile.pieces[0], profile.pieces[0].workings[0], 20);
    const { best, all } = suggestMeasurements(learnGauge(profile), now, about);
    expect(best?.quantity).toBe('outer-circumference');
    const model = learnGauge(profile);
    const [piece] = profile.pieces;
    const [working] = piece.workings;
    // What may be read, in standard deviations: nine equally likely cases of a normal distribution.
    const cases = [-1.59, -0.97, -0.59, -0.28, 0, 0.28, 0.59, 0.97, 1.59];
    for (const { quantity, counted, afterMm } of all) {
      const expected = predictReading(model, quantity, now, counted ?? undefined);
      const sd = Math.hypot(expected.gaugeSd, expected.fabricSd, expected.readingSd);
      const variances = cases.map((deviation) => {
        const reading = {
          ...take(quantity, 20, expected.mm + deviation * sd),
          ...(counted !== null && { counted }),
        };
        const measurements = [...working.measurements, reading];
        const more = {
          ...profile,
          pieces: [{ ...piece, workings: [{ ...working, measurements }] }],
        };
        const { gaugeSd, fabricSd } = predictReading(learnGauge(more), about.quantity, about.place);
        return gaugeSd ** 2 + fabricSd ** 2;
      });
      const mean = variances.reduce((sum, variance) => sum + variance / cases.length, 0);
      expect(Math.abs(Math.sqrt(mean) / afterMm - 1)).toBeLessThan(0.05);
    }
  });

  it('is of what the question depends on', () => {
    const now = edge('new', 60, 30);
    const { best } = suggestMeasurements(learnGauge(NOTHING), now, {
      quantity: 'flattened-length',
      place: edge('new', 100, 80),
    });
    expect(best).toMatchObject({ quantity: 'flattened-length' });
  });

  it('is none once the piece is measured well', () => {
    const profile = withPieces([['a', [10, 13, 16, 19, 22, 25].map(around)]]);
    const about = { ...crown, place: edge('a', 100) };
    const now = placeIn(profile.pieces[0], profile.pieces[0].workings[0], 28);
    const { best, all } = suggestMeasurements(learnGauge(profile), now, about);
    expect(best).toBeNull();
    expect(all.length).toBeGreaterThan(0);
  });

  it('is not one that adds little to what is read at the same edge', () => {
    const readings = [around(20), take('inner-circumference', 20, 59 * 6 - Math.PI * 4)];
    const about = { ...crown, place: edge('a', 100) };
    const suggest = (measured: readonly Measurement[]) => {
      const profile = withPieces([['a', measured]]);
      const now = placeIn(profile.pieces[0], profile.pieces[0].workings[0], 20);
      return suggestMeasurements(learnGauge(profile), now, about);
    };
    expect(suggest([]).best?.quantity).toBe('outer-circumference');
    expect(suggest(readings.slice(0, 1)).best).toBeNull();
    expect(suggest(readings).best).toBeNull();
  });

  it('is a ruler over rows for a new stitch, whose height is not known', () => {
    const now = { ...edge('swatch', 20, 12), isFlat: true };
    const { best, all } = suggestMeasurements(learnGauge(NOTHING), now, {
      quantity: 'flattened-length',
      place: edge(null, 100, 80),
    });
    expect(best).toMatchObject({ quantity: 'counted-rows', counted: 12 });
    expect(all.map(({ quantity }) => quantity).toSorted()).toEqual([
      'counted-rows',
      'counted-stitches',
      'thickness',
    ]);
  });

  it('is not a tape around a thin tube', () => {
    const { all } = suggestMeasurements(learnGauge(NOTHING), edge('new', 6, 20), crown);
    expect(all.map(({ quantity }) => quantity)).toContain('flattened-width');
    expect(all.map(({ quantity }) => quantity)).not.toContain('outer-circumference');
  });

  it.each([
    [20, false],
    [45, false],
    [100, true],
  ])('is a tape inside an opening of %d stitches only if a hand fits in: %s', (stitches, fits) => {
    const { all } = suggestMeasurements(learnGauge(NOTHING), edge('new', stitches, 60), crown);
    expect(all.some(({ quantity }) => quantity === 'inner-circumference')).toBe(fits);
  });
});
