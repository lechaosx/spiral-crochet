import { type Design, type Gauge, isClosed } from '../src/design.ts';
import { designGauge, gaugeOf, learnFrom, type Observation } from '../src/gauge.ts';
import { generate } from '../src/generate.ts';
import { startingProfile } from '../src/material.ts';
import { type RoundCount, usualDeviation, weigh } from '../src/measuring.ts';
import { interpolate } from '../src/numerics.ts';
import type { Pattern } from '../src/pattern.ts';
import { roundCounts, workedSoFar } from '../src/progress.ts';
import { replan, reviewPlan } from '../src/replan.ts';
import { rowAt, type Surface } from '../src/surface.ts';
import { EARLIER_HAT, MUSHROOM_HAT } from './examples.ts';
import { noise, print } from './print.ts';
import { columnFrom, replay } from './replay.ts';
import { design, ellipsoid, node, radius, rise, smooth } from './shapes.ts';

/** What a made-up piece is worked in. */
interface Fabric extends Gauge {
  /** Part by which stitches are narrower where the piece widens like a flat disc. */
  readonly narrowing: number;
}

const widthAt = (surface: Surface, distance: number, { stitchWidth, narrowing }: Fabric) =>
  stitchWidth * (1 - narrowing * Math.min(1, Math.abs(rowAt(surface, distance).slope.radius)));

/**
 * What a piece worked from a pattern comes to: how much longer it is than the shape, and how far the
 * radius of its rounds is off, from the given one on. For that the shape is moved along the fabric to
 * where it fits best, so that a length that is wrong further down does not count twice. Rounds are
 * counted by a stitch marker, from the instructions alone.
 */
function measureFinished(
  { shape }: Design,
  surface: Surface,
  fabric: Fabric,
  { ringStitches, operations }: Pattern,
  from: number,
) {
  const worked = replay(
    ringStitches,
    operations.map(({ code }) => code),
  );
  const passes = columnFrom(worked, 0);
  const end = worked.consumed[worked.consumed.length - 1];
  const turns = passes.map((_, turn) => turn);
  const drawnMm = surface.length - (isClosed(shape) ? fabric.rowHeight : 0);
  // Working on starts half a row up, and the taper adds nothing on average.
  const lengthMm = (interpolate(passes, turns, end) + 0.5) * fabric.rowHeight;

  const rounds = passes.flatMap((boundary, row) => {
    const step = worked.consumed.findIndex((consumed) => consumed >= boundary);
    return step < 0 || row + 1 < from
      ? []
      : [{ distance: (row + 1) * fabric.rowHeight, live: worked.live[step] }];
  });
  let radius = Number.POSITIVE_INFINITY;
  for (let shift = -60; shift <= 60; shift += 0.5) {
    let largest = 0;
    for (const { distance, live } of rounds) {
      const at = Math.min(drawnMm, distance + shift);
      const { value } = rowAt(surface, at);
      const made = (live * widthAt(surface, at, fabric)) / (2 * Math.PI * (1 + value.fullness));
      largest = Math.max(largest, Math.abs(made - value.radius));
    }
    radius = Math.min(radius, largest);
  }
  return { length: lengthMm - drawnMm, radius };
}

const PIECE = 'made up';

/**
 * The circumference and length at three rounds of a made-up piece, which vary and are misread as is
 * assumed of real ones.
 */
function measure(
  counts: readonly RoundCount[],
  surface: Surface,
  fabric: Fabric,
  random: () => number,
): Observation[] {
  const { round: reached } = counts[counts.length - 1];
  return [0.5, 0.75, 1].flatMap((part) => {
    const { round, stitches } = counts.reduce((a, b) =>
      Math.abs(b.round - part * reached) < Math.abs(a.round - part * reached) ? b : a,
    );
    const width = widthAt(surface, round * fabric.rowHeight, fabric) * (1 + 0.025 * random());
    const read = (quantity: 'outer-circumference' | 'flattened-length', size: number) => {
      const place = { piece: PIECE, isFlat: false, edge: `${round}`, round, counts };
      const sd = usualDeviation(quantity);
      const weights = weigh(quantity, place, fabric);
      const varies = quantity === 'outer-circumference';
      return { ...place, weights, varies, mm: size + sd * random(), sd };
    };
    const { slope } = rowAt(surface, round * fabric.rowHeight);
    const upright = Math.sqrt(1 - Math.min(1, slope.radius ** 2));
    return [
      read('outer-circumference', stitches * width + Math.PI * fabric.thickness * upright),
      read('flattened-length', round * fabric.rowHeight),
    ];
  });
}

const DRAWS = 20;

/** Rounds after planning again that are not judged, as a new count is only worked towards there. */
const SETTLING_ROUNDS = 5;
const OFF = [
  [0.94, 0.94],
  [0.94, 1.06],
  [1.06, 0.94],
  [1.06, 1.06],
] as const;

export function reportReplanning(): void {
  const random = noise(2);
  const fabrics = [
    ['as designed', () => [1, 1], 0],
    ['6 % off', (draw: number) => OFF[draw % OFF.length], 0],
    ['8 % narrower where it widens', () => [1, 1], 0.08],
  ] as const;
  const stops = [
    [ellipsoid(60, 60), 0.3],
    [ellipsoid(60, 60), 0.5],
    [basket(), 0.5],
    [MUSHROOM_HAT, 0.5],
  ] as const;
  const rows = stops.flatMap(([target, share]) =>
    fabrics.map(([fabric, factorsOf, narrowing]) => ({
      target,
      share,
      fabric,
      factorsOf,
      narrowing,
    })),
  );
  print(
    `Made-up pieces, measured at three rounds after a part of their stitches, and then planned again never,
always, or when a review of the plan says so: length off / radius off from ${SETTLING_ROUNDS} rounds later on, root
mean square of ${DRAWS} pieces in mm`,
    rows,
    ({ target, share, fabric }) => `${target.name} at ${100 * share} %, ${fabric}`,
    ({ target, share, factorsOf, narrowing }) => {
      const planned = generate(target);
      if (!planned.ok) throw new Error(target.name);
      const { surface, pattern } = planned;
      const { start } = startingProfile({ ...EARLIER_HAT, name: '' });
      const operations = Math.round(pattern.operations.length * share);
      const counts = roundCounts(planned, operations);
      const from = counts[counts.length - 1].round + SETTLING_ROUNDS;
      const worked = workedSoFar(planned, operations);
      const results = Array.from({ length: DRAWS }, (_, draw) => {
        const [width, height] = factorsOf(draw);
        const { stitchWidth, rowHeight, thickness } = target.gauge;
        const fabric: Fabric = {
          stitchWidth: width * stitchWidth,
          rowHeight: height * rowHeight,
          thickness,
          narrowing,
        };
        const readings = measure(counts, surface, fabric, random);
        const learned = gaugeOf(learnFrom(start, readings), PIECE);
        const kept = measureFinished(target, surface, fabric, pattern, from);
        const resumed = replan({ ...target, gauge: designGauge(learned) }, worked);
        if (!resumed.ok) throw new Error(`${target.name}: ${JSON.stringify(resumed.diagnostics)}`);
        const changed = measureFinished(target, surface, fabric, resumed.pattern, from);
        const { isWorthReplanning } = reviewPlan(target, planned, operations, learned);
        return { kept, changed, isWorthReplanning, chosen: isWorthReplanning ? changed : kept };
      });
      const typical = (choice: 'kept' | 'changed' | 'chosen') => {
        const rms = (value: (one: { length: number; radius: number }) => number) =>
          Math.sqrt(results.reduce((sum, one) => sum + value(one[choice]) ** 2, 0) / DRAWS);
        return `${rms(({ length }) => length).toFixed(1)} / ${rms((one) => one.radius).toFixed(1)}`;
      };
      const times = results.filter((one) => one.isWorthReplanning).length;
      return {
        never: typical('kept'),
        always: typical('changed'),
        'if worth it': typical('chosen'),
        'worth it': `${times} of ${DRAWS}`,
      };
    },
  );
}

/** A flat bottom that turns up into a straight wall, with all sizes in mm. */
const basket = () =>
  design('basket', node(radius(0), smooth(90)), [
    [rise(30), node(radius(70), smooth(0, 0.5))],
    [rise(120), node(radius(70), smooth(0))],
  ]);
