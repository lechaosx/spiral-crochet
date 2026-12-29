import mushroomHat from '../examples/mushroom-hat.json' with { type: 'json' };
import { type Design, parseDesign } from '../src/design.ts';
import { generate } from '../src/generate.ts';
import { workInRounds } from './baselines.ts';
import { type CountAccuracy, measureCount, measurePlacement, ridgeShare } from './evaluate.ts';
import { ellipsoid, SHAPES } from './shapes.ts';

const withAvoidance = (design: Design, ridgeAvoidance: number): Design => ({
  ...design,
  generation: { ...design.generation, ridgeAvoidance },
});

function readHat(): Design {
  const parsed = parseDesign(mushroomHat);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  return parsed.design;
}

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

const show = (value: number, digits = 2) => Number(value.toFixed(digits));
const countOf = (codes: readonly string[], code: string) => codes.filter((c) => c === code).length;

function print<T>(
  title: string,
  items: readonly T[],
  name: (item: T) => string,
  row: (item: T) => object,
) {
  console.log(`\n${title}`);
  console.table(Object.fromEntries(items.map((item) => [name(item), row(item)])));
}

const runs = [...SHAPES, withAvoidance(readHat(), 0)].map(run);
const nameOf = ({ design }: Run) => design.name;
const compared = new Map(
  runs.map(({ design, surface, ringStitches, codes }) => {
    const rounds = workInRounds(surface, design);
    return [
      design,
      {
        rounds,
        spiral: measureCount(surface, design, ringStitches, codes),
        byRounds: measureCount(surface, design, rounds.ringStitches, rounds.codes),
      },
    ] as const;
  }),
);

const columns = ({ design }: Run, read: (accuracy: CountAccuracy) => number) => {
  const { spiral, byRounds } = compared.get(design)!;
  return { spiral: show(read(spiral)), rounds: show(read(byRounds)) };
};

console.log(`
The generated spiral is compared with patterns made round by round, whose stitch counts are read off
the shape at the finished edge of each round and whose shaping is spread evenly over the round. Both
are measured from their instructions alone, with rows counted by a stitch marker unless stated. Ridge
avoidance is 0 unless stated.`);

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
  runs.filter(({ codes }) => codes.some((code) => code !== 'HDC')),
  nameOf,
  ({ design }) =>
    Object.fromEntries(
      [0, 0.25, 1].map((avoidance) => {
        const { surface, ringStitches, codes } = run(withAvoidance(design, avoidance));
        const shares = [1, 2, 3].map((turns) => ridgeShare(ringStitches, codes, turns));
        const { largest } = measureCount(surface, design, ringStitches, codes);
        const text = shares.map((share) => (100 * share).toFixed(0)).join(' / ');
        return [`avoidance ${avoidance}`, `${text}, error ${largest.toFixed(2)}`];
      }),
    ),
);

print('Size and processor time', runs, nameOf, ({ design, pattern }) => ({
  stitches: pattern.stitches.length,
  ms: show(medianTime(design), 0),
}));

console.log('\nDiagnostics');
for (const { design, diagnostics } of runs) {
  for (const diagnostic of diagnostics) console.log(design.name, JSON.stringify(diagnostic));
}
