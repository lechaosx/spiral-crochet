import type { Design } from '../src/design.ts';
import { generate } from '../src/generate.ts';
import { type CountAccuracy, measureCount, measurePlacement, ridgeShare } from './evaluate.ts';
import { MUSHROOM_HAT } from './examples.ts';
import { reportGauge } from './gauge-report.ts';
import { print, show } from './print.ts';
import { reportReplanning } from './replan-report.ts';
import { ellipsoid, SHAPES } from './shapes.ts';

const withAvoidance = (design: Design, ridgeAvoidance: number): Design => ({
  ...design,
  generation: { ...design.generation, ridgeAvoidance },
});

const inEvenRounds = (design: Design): Design => ({
  ...design,
  generation: { ...design.generation, method: 'even-rounds' },
});

function run(design: Design) {
  const generation = generate(design);
  if (!generation.ok) throw new Error(`${design.name}: ${JSON.stringify(generation.diagnostics)}`);
  const { pattern, surface, diagnostics } = generation;
  const codes = pattern.operations.map(({ code }) => code);
  return { design, pattern, codes, diagnostics, surface, ringStitches: pattern.ringStitches };
}

type Run = ReturnType<typeof run>;

function medianTime(design: Design): number {
  const times = Array.from({ length: 21 }, () => {
    const before = process.cpuUsage();
    generate(design);
    const { user, system } = process.cpuUsage(before);
    return (user + system) / 1000;
  });
  return times.sort((a, b) => a - b)[10];
}

const countOf = (codes: readonly string[], code: string) => codes.filter((c) => c === code).length;

const runs = [...SHAPES, withAvoidance(MUSHROOM_HAT, 0)].map(run);
const nameOf = ({ design }: Run) => design.name;
const accuracyOf = ({ design, surface, ringStitches, codes }: Run) =>
  measureCount(surface, design, ringStitches, codes);
const compared = new Map(
  runs.map((spiral) => {
    const rounds = run(inEvenRounds(spiral.design));
    const byRounds = accuracyOf(rounds);
    return [spiral.design, { rounds, spiral: accuracyOf(spiral), byRounds }] as const;
  }),
);

const columns = ({ design }: Run, read: (accuracy: CountAccuracy) => number) => {
  const { spiral, byRounds } = compared.get(design)!;
  return { spiral: show(read(spiral)), rounds: show(read(byRounds)) };
};

console.log(`
The spiral that places every stitch by itself is compared with the one in even rounds. Both are
measured from their instructions alone, with rows counted by a stitch marker unless stated. Ridge
avoidance is 0 unless stated, and even rounds have none.`);

print('Largest error of the live stitch count, in stitches', runs, nameOf, (item) =>
  columns(item, ({ largest }) => largest),
);
print('Root mean square error of the live stitch count, in stitches', runs, nameOf, (item) =>
  columns(item, ({ rms }) => rms),
);
print(
  'Largest error of the count, with rows located from the worst choice of ring stitch',
  runs,
  nameOf,
  (item) => columns(item, ({ anyMarker }) => anyMarker),
);
print(
  'Largest error of the count, with every stitch exactly a row above its own parents',
  runs,
  nameOf,
  (item) => columns(item, ({ unevened }) => unevened.largest),
);

print(
  'Shaping placed around the row: lean in stitches, centre in mm off the intended one',
  runs.filter(({ surface }) => !surface.isRevolution),
  nameOf,
  ({ design, surface, ringStitches, codes }) => {
    const { rounds } = compared.get(design)!;
    const spiral = measurePlacement(surface, design, ringStitches, codes);
    const byRounds = measurePlacement(surface, design, rounds.ringStitches, rounds.codes);
    return {
      lean: show(spiral.lean),
      'off centre': show(spiral.offCentreMm, 1),
      INC: countOf(codes, 'INC'),
      DEC: countOf(codes, 'DEC'),
      'rounds: lean': show(byRounds.lean),
      'rounds: off centre': show(byRounds.offCentreMm, 1),
    };
  },
);

print(
  'The same sphere at different stitch widths',
  [2.5, 4, 5.2, 7, 10].map((stitchWidth) => {
    const gauge = { stitchWidth, rowHeight: stitchWidth * 1.15, thickness: stitchWidth * 0.77 };
    return run(ellipsoid(60, 60, { gauge }));
  }),
  ({ design }) => `${design.gauge.stitchWidth} mm`,
  ({ design, surface, ringStitches, codes, pattern }) => {
    const { largest } = measureCount(surface, design, ringStitches, codes);
    const radiusMm = (largest * design.gauge.stitchWidth) / (2 * Math.PI);
    const { length: stitches } = pattern.stitches;
    return { stitches, 'largest error': show(largest), 'radius mm': show(radiusMm) };
  },
);

print(
  'Percentage of shaping within a stitch of shaping one, two and three turns before',
  runs.filter(({ codes }) => codes.some((code) => code !== 'PLAIN')),
  nameOf,
  ({ design }) => {
    const describe = (made: Run) => {
      const shares = [1, 2, 3].map((turns) => ridgeShare(made.ringStitches, made.codes, turns));
      const text = shares.map((share) => (100 * share).toFixed(0)).join(' / ');
      return `${text}, error ${accuracyOf(made).largest.toFixed(2)}`;
    };
    const spirals = [0, 0.25, 1].map(
      (avoidance) =>
        [`avoidance ${avoidance}`, describe(run(withAvoidance(design, avoidance)))] as const,
    );
    return { ...Object.fromEntries(spirals), rounds: describe(compared.get(design)!.rounds) };
  },
);

print('Size and processor time', runs, nameOf, ({ design, pattern }) => ({
  stitches: pattern.stitches.length,
  ms: show(medianTime(design), 0),
  'rounds: ms': show(medianTime(inEvenRounds(design)), 0),
}));

console.log('\nDiagnostics');
for (const { design, diagnostics } of runs) {
  const { rounds } = compared.get(design)!;
  for (const diagnostic of diagnostics) console.log(design.name, JSON.stringify(diagnostic));
  for (const { kind } of rounds.diagnostics) console.log(`${design.name}, in even rounds: ${kind}`);
}

reportGauge();
reportReplanning();
