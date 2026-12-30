import { gaugeOf, learnGauge } from '../src/gauge.ts';
import { type MaterialProfile, type Measurement, startingProfile } from '../src/material.ts';
import { noise } from './print.ts';

const NEW = startingProfile({
  name: '',
  yarn: '',
  hookMm: 4,
  stitch: { name: 'any stitch', abbreviation: 'ST' },
  tension: '',
});

export const overStitches = (round: number, counted: number, mm: number): Measurement => ({
  ...{ quantity: 'counted-stitches', counted, round },
  ...{ reading: { kind: 'value', mm, plusMinusMm: null }, doubt: null, note: '' },
});
export const overRows = (round: number, counted: number, mm: number): Measurement => ({
  ...overStitches(round, counted, mm),
  quantity: 'counted-rows',
});

/** A new material with a 4 mm hook, of which only a swatch is measured. */
export const withSwatch = (
  isFlat: boolean,
  measurements: readonly Measurement[],
): MaterialProfile => ({
  ...NEW,
  pieces: [
    {
      id: 'swatch',
      isFlat,
      workings: [
        {
          id: 'only',
          continues: null,
          unravelled: false,
          counts: [],
          measurements: [...measurements],
        },
      ],
      remarks: [],
    },
  ],
});

/**
 * Learns made-up materials from two rulers over stitches and two over rows of a swatch. Their rows
 * are half to four times as high as the hook is thick, and they vary by about as much as is assumed
 * of real ones, which the model is not told. `held` is the share of 90 % intervals that hold the
 * gauge of the swatch and of the next piece, and `bias` the mean error of the former.
 */
export function learnSwatches(isFlat: boolean, draws: number) {
  const random = noise(3);
  const held = { swatch: 0, next: 0 };
  let bias = 0;
  for (let draw = 0; draw < draws; draw++) {
    const [betweenPieces, betweenEdges] = [0.04 * 2 ** random(), 0.03 * 2 ** random()];
    const material = [
      NEW.start.stitchWidth * (1 + 0.2 * random()),
      NEW.hookMm * 2 ** (0.5 + 1.5 * Math.tanh(random())),
    ];
    const piece = () => material.map((mm) => mm * (1 + betweenPieces * random()));
    const next = piece();
    const swatch = piece().map((mm) => mm * (isFlat ? 1 + 0.05 * random() : 1));
    const [width, height] = swatch;
    const readings = [5, 10].flatMap((round) => [
      overStitches(round, 20, 20 * width * (1 + betweenEdges * random()) + 2 * random()),
      overRows(round, 10, 10 * height + 2 * random()),
    ]);
    const model = learnGauge(withSwatch(isFlat, readings));
    const [ofSwatch, ofNext] = ['swatch', null].map((id) => {
      const { stitchWidth, rowHeight } = gaugeOf(model, id);
      return [stitchWidth, rowHeight];
    });
    ofSwatch.forEach(({ mm, sd }, k) => {
      held.swatch += Number(Math.abs(mm - swatch[k]) <= 1.645 * sd) / (2 * draws);
      bias += (mm / swatch[k] - 1) / (2 * draws);
    });
    ofNext.forEach(({ mm, sd }, k) => {
      held.next += Number(Math.abs(mm - next[k]) <= 1.645 * sd) / (2 * draws);
    });
  }
  return { held, bias };
}
