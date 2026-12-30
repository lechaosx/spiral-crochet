import {
  estimate,
  gaugeOf,
  learnFrom,
  learnGauge,
  type Observation,
  predictReading,
  readingsOf,
} from '../src/gauge.ts';
import { startingProfile } from '../src/material.ts';
import { flatDeviation, type Place, weigh } from '../src/measuring.ts';
import { EARLIER_HAT } from './examples.ts';
import { noise, print, show } from './print.ts';
import { learnSwatches, overRows, overStitches, withSwatch } from './swatches.ts';

const { start } = EARLIER_HAT;
const HAT = EARLIER_HAT.pieces[0].id;
const readings = readingsOf(EARLIER_HAT).observations;
type HatReading = (typeof readings)[number];

/**
 * The parts of the hat's measurements that are predicted from the others. Readings that follow each
 * other closely stay together, because one gives its neighbour away.
 */
function groupOf({ quantity, edge, place }: HatReading): string {
  if (quantity === 'thickness') return 'thickness';
  if (quantity === 'flattened-length') return 'lengths';
  if (quantity.startsWith('flattened')) {
    return place.round < 60 ? 'antenna widths' : 'shoulder widths';
  }
  if (edge?.includes('original')) return 'original crown';
  return edge?.includes('three') ? 'three increases' : 'final crown';
}

const isFlat = ({ quantity }: HatReading) =>
  quantity === 'flattened-width' || quantity === 'flattened-half-edge';

const isAround = ({ quantity }: HatReading) => quantity === 'outer-circumference';

type Change = (reading: HatReading) => HatReading;

const reweigh = (reading: HatReading, weights: Partial<HatReading['weights']>): HatReading => ({
  ...reading,
  weights: { ...reading.weights, ...weights },
});

const evenlyRead: Change = (reading) => {
  const { quantity, place, sd } = reading;
  return { ...reading, sd: Math.sqrt(sd ** 2 - flatDeviation(quantity, place, start) ** 2) };
};
const withoutArcs: Change = (reading) =>
  isFlat(reading) ? reweigh(reading, weigh('flattened-half-edge', reading.place, start)) : reading;
const withoutFolds: Change = (reading) =>
  isFlat(reading) ? reweigh(reading, { thickness: 0 }) : reading;
const tapeOnTheMiddle: Change = (reading) =>
  isAround(reading) ? reweigh(reading, { thickness: 0 }) : reading;

const CANDIDATES: readonly (readonly [string, readonly Change[]])[] = [
  ['stitches times width', [evenlyRead, withoutArcs, withoutFolds, tapeOnTheMiddle]],
  ['+ thickness', [evenlyRead, withoutArcs]],
  ['  + flat flares are arcs', [evenlyRead]],
  ['    + and are read less exactly (chosen)', []],
  ['chosen, tape adds no thickness', [tapeOnTheMiddle]],
];

interface Forecast {
  readonly reading: HatReading;
  readonly mm: number;
  readonly sd: number;
  readonly logDensity: number;
  /** Whether other readings, and not the start, decide the prediction. */
  readonly isLearned: boolean;
}

const NOTHING_READ = learnFrom(start, []);

/** Predicts each of `asked` from what is `known`, by the model that patterns are planned with. */
function forecast(
  changes: readonly Change[],
  known: readonly HatReading[],
  asked: readonly HatReading[],
): Forecast[] {
  const change: Change = (reading) => changes.reduce((changed, by) => by(changed), reading);
  const model = learnFrom(start, known.map(change));
  return asked.map((reading) => {
    const changed = change(reading);
    const { mm, sd } = estimate(model, changed);
    const variance = sd ** 2 + changed.sd ** 2;
    return {
      reading,
      mm,
      sd: Math.sqrt(variance),
      logDensity: -(Math.log(2 * Math.PI * variance) + (reading.mm - mm) ** 2 / variance) / 2,
      isLearned: sd < estimate(NOTHING_READ, reading).sd / 2,
    };
  });
}

const inTurn = (changes: readonly Change[]) =>
  readings.flatMap((reading, i) => forecast(changes, readings.slice(0, i), [reading]));

const byGroup = (changes: readonly Change[]) =>
  [...new Set(readings.map(groupOf))].flatMap((group) =>
    forecast(
      changes,
      readings.filter((reading) => groupOf(reading) !== group),
      readings.filter((reading) => groupOf(reading) === group),
    ),
  );

const scoreOf = (forecasts: readonly Forecast[]) =>
  show(
    forecasts.reduce((sum, one) => sum + one.logDensity, 0),
    1,
  );

function within(forecasts: readonly Forecast[], deviations: number): string {
  const learned = forecasts.filter(({ isLearned }) => isLearned);
  const held = learned.filter(
    ({ reading, mm, sd }) => Math.abs(reading.mm - mm) <= deviations * sd,
  );
  return `${held.length} of ${learned.length}`;
}

const spread = (from: number, to: number) => `${show(from, 0)} to ${show(to, 0)}`;

/** An edge with a constant count below it. */
const edgeOf = (piece: string | null, stitches: number, round: number): Place => ({
  piece,
  isFlat: false,
  edge: null,
  round,
  counts: [{ round, stitches }],
});

/** The starting values come from the earlier hat itself, so they are tried further away as well. */
const SHIFTS = [0.8, 1, 1.2];
const SHIFTED = 'from starting values 20 % lower / higher';
const startTimes = (factor: number) => ({
  stitchWidth: factor * start.stitchWidth,
  rowHeight: factor * start.rowHeight,
  thickness: factor * start.thickness,
  uncertainty: start.uncertainty,
});

export function reportGauge(): void {
  print(
    `Models of the measurements of the earlier hat: sums of log densities of what was read, higher is
better. Intervals are those of the prediction by group, for readings that other readings decide.`,
    CANDIDATES,
    ([name]) => name,
    ([, changes]) => {
      const forecasts = byGroup(changes);
      return {
        'predicted from those before': scoreOf(inTurn(changes)),
        'by group, from other groups': scoreOf(forecasts),
        'in 50 % intervals': within(forecasts, 0.674),
        'in 90 % intervals': within(forecasts, 1.645),
      };
    },
  );

  print(
    'Each group predicted from the other groups by the chosen model, in mm',
    byGroup([]),
    ({ reading }) => `${groupOf(reading)}, round ${reading.place.round}, ${reading.quantity}`,
    ({ reading, mm, sd, isLearned }) => ({
      read: reading.mm,
      predicted: show(mm, 0),
      '90 %': spread(mm - 1.645 * sd, mm + 1.645 * sd),
      from: isLearned ? 'other readings' : 'the start',
    }),
  );

  const upTo = (round: number) =>
    readings.filter(({ place, quantity }) => quantity !== 'thickness' && place.round <= round);
  print(
    'Outer circumference of 114 stitches at round 80, read as 605 mm and reported as 610 mm when finished',
    [
      ['nothing measured', []],
      ['antenna up to round 52', upTo(52)],
      ['and shoulder up to round 69', upTo(69)],
      ['all but the final crown', readings.filter((reading) => groupOf(reading) !== 'final crown')],
    ] as const satisfies readonly (readonly [string, readonly Observation[]])[],
    ([name]) => name,
    ([, known]) => {
      const [lower, asIs, higher] = SHIFTS.map((shift) =>
        predictReading(
          learnFrom(startTimes(shift), known),
          'outer-circumference',
          edgeOf(HAT, 114, 80),
        ),
      );
      return {
        predicted: show(asIs.mm, 0),
        '90 %': spread(asIs.readingInterval.from, asIs.readingInterval.to),
        [SHIFTED]: `${show(lower.mm, 0)} / ${show(higher.mm, 0)}`,
      };
    },
  );

  const model = learnGauge(EARLIER_HAT);
  const [ofHat, ofNext] = [gaugeOf(model, HAT), gaugeOf(model, null)];
  const starts = SHIFTS.map((shift) => gaugeOf(learnFrom(startTimes(shift), readings), HAT));
  print(
    'What the earlier hat says about the gauge, in mm',
    ['stitchWidth', 'rowHeight', 'thickness'] as const,
    (key) => key,
    (key) => ({
      'that hat': show(ofHat[key].mm),
      '±': show(ofHat[key].sd),
      'next piece': show(ofNext[key].mm),
      '± ': show(ofNext[key].sd),
      [SHIFTED]: `${show(starts[0][key].mm)} / ${show(starts[2][key].mm)}`,
    }),
  );
  print(
    'Variability between edges that is learned, by how exact readings are taken to be, in %',
    [
      ['twice as exact', 0.5],
      ['as assumed', 1],
      ['half as exact', 2],
    ] as const,
    ([name]) => name,
    ([, factor]) => {
      const taken = readings.map((reading) => ({ ...reading, sd: factor * reading.sd }));
      return { variability: show(100 * gaugeOf(learnFrom(start, taken), HAT).betweenEdges, 1) };
    },
  );

  const nothing = learnGauge(startingProfile({ ...EARLIER_HAT, name: '' }));
  print(
    'Outer circumference of 100 stitches of a new piece, in mm, and what each deviation comes from',
    [
      ['nothing measured', nothing],
      ['the earlier hat measured', model],
    ] as const,
    ([name]) => name,
    ([, learned]) => {
      const p = predictReading(learned, 'outer-circumference', edgeOf('next', 100, 72));
      return {
        predicted: show(p.mm, 0),
        '90 %': spread(p.interval.from, p.interval.to),
        '± gauge': show(p.gaugeSd, 1),
        '± fabric': show(p.fabricSd, 1),
        '± reading': show(p.readingSd, 1),
      };
    },
  );

  reportFurtherWork();
  reportSwatches();
  reportCoverage();
}

/** What other pieces and readings would add for the next one, at the variability known so far. */
function reportFurtherWork(): void {
  const model = learnFrom(start, readings);
  const edges = (piece: string, count: number) =>
    Array.from({ length: count }, (_, i): Observation => {
      const place = { ...edgeOf(piece, 100, 70 + i), edge: `${piece}/${i}` };
      const { mm, readingSd: sd } = predictReading(model, 'outer-circumference', place);
      const weights = weigh('outer-circumference', place, start);
      return { weights, piece, isFlat: false, edge: place.edge, varies: true, mm, sd };
    });
  print(
    'What further measurements would do for a new piece: ± in mm',
    [
      ['nothing further', []],
      ['a hundred more edges of the earlier hat', edges(HAT, 100)],
      ['three edges of a second piece', edges('second', 3)],
      ['one edge of the new piece itself', edges('next', 1)],
      ['three edges of the new piece itself', edges('next', 3)],
    ] as const satisfies readonly (readonly [string, readonly Observation[]])[],
    ([name]) => name,
    ([, more]) => {
      const added = learnFrom(start, [...readings, ...more]);
      const levels = added.levels.map((level, i) => ({ ...level, weight: model.levels[i].weight }));
      const learned = { ...added, levels };
      const outer = predictReading(learned, 'outer-circumference', edgeOf('next', 100, 90));
      return {
        'circumference of 100 stitches': show(Math.hypot(outer.gaugeSd, outer.fabricSd), 1),
      };
    },
  );
}

/** What the first measurements of a new material are worth, all of them with a ruler. */
function reportSwatches(): void {
  const stitches = overStitches(5, 20, 104);
  const rows = overRows(5, 10, 60);
  print(
    'A new material: ± of the gauge of the next piece, in % of it',
    [
      ['nothing measured', []],
      ['a ruler over 20 stitches', [stitches]],
      ['and one over 10 rows', [stitches, rows]],
      ['the same on a swatch worked flat', [stitches, rows], true],
    ] as const,
    ([name]) => name,
    ([, readings, isFlat = false]) => {
      const { stitchWidth, rowHeight } = gaugeOf(learnGauge(withSwatch(isFlat, readings)), null);
      const share = ({ mm, sd }: typeof stitchWidth) => show((100 * sd) / mm, 0);
      return { 'stitch width': share(stitchWidth), 'row height': share(rowHeight) };
    },
  );
  const DRAWS = 1000;
  print(
    `Made-up materials learned from two rulers over stitches and two over rows of a swatch: how often the
90 % interval holds the gauge, in % of ${2 * DRAWS}`,
    [
      ['swatch worked in a spiral', false],
      ['swatch worked flat', true],
    ] as const,
    ([name]) => name,
    ([, isFlat]) => {
      const { held, bias } = learnSwatches(isFlat, DRAWS);
      return {
        'of the swatch': show(100 * held.swatch, 0),
        'of the next piece': show(100 * held.next, 0),
        'mean error of the swatch': show(100 * bias, 1),
      };
    },
  );
}

/** Pieces that are made up, with a gauge and variabilities that the model is not told. */
function reportCoverage(): void {
  const DRAWS = 300;
  const ROUNDS = [2, 4, 6, 8, 10];
  const random = noise(1);
  print(
    `Made-up pieces, five edges read: how often the 90 % interval holds the size of a new edge, in % of
${DRAWS}`,
    [
      ['pieces vary by 5 %, edges by 2 %', 0.05, 0.02, 0],
      ['pieces vary by 8 %, edges by 2 %', 0.08, 0.02, 0],
      ['by 3 % and 3 %, neighbours correlated by 0.8', 0.03, 0.03, 0.8],
    ] as const,
    ([name]) => name,
    ([, betweenPieces, betweenEdges, likeNeighbours]) => {
      const hits = { same: 0, next: 0 };
      for (let draw = 0; draw < DRAWS; draw++) {
        const width = start.stitchWidth * (1 + 0.15 * random());
        const stitchesOf = (round: number) => 60 + 2 * round;
        const pieces = Array.from({ length: 2 }, (_, i) => {
          const own = width * (1 + betweenPieces * random());
          const drift = [random()];
          for (let round = 1; round <= 20; round++) {
            const change = Math.sqrt(1 - likeNeighbours ** 2) * random();
            drift.push(likeNeighbours * drift[round - 1] + change);
          }
          const sizeAt = (round: number) =>
            stitchesOf(round) * own * (1 + betweenEdges * drift[round]) + Math.PI * start.thickness;
          return { id: `${i}`, sizeAt };
        });
        const [measured, next] = pieces;
        const read = ROUNDS.map(
          (round): Observation => ({
            weights: weigh(
              'outer-circumference',
              edgeOf(measured.id, stitchesOf(round), round),
              start,
            ),
            piece: measured.id,
            isFlat: false,
            edge: `${round}`,
            varies: true,
            mm: measured.sizeAt(round) + 3 * random(),
            sd: 3,
          }),
        );
        const model = learnFrom(start, read);
        const holds = ({ id, sizeAt }: (typeof pieces)[number]) => {
          const place = edgeOf(id, stitchesOf(20), 20);
          const { from, to } = predictReading(model, 'outer-circumference', place).interval;
          return Number(sizeAt(20) >= from && sizeAt(20) <= to);
        };
        hits.same += holds(measured);
        hits.next += holds(next);
      }
      const share = (count: number) => show((100 * count) / DRAWS, 0);
      return {
        'of the same piece': share(hits.same),
        'of the next piece': share(hits.next),
      };
    },
  );
}
