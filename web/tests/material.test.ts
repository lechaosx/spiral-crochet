import { gaugeOf, learnGauge, parseProfile } from '@spiral-crochet/core';
import earlierHat from '@spiral-crochet/core/examples/earlier-hat.json' with { type: 'json' };
import { expect, it } from 'vitest';
import { EARLIER_HAT, knownGauge, withMaterial, withSetGauge } from '../src/projects/material.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';

const cone = STARTING_SHAPES.find(({ id }) => id === 'cone')!.content;
const TREBLE = { name: 'treble crochet (US)', abbreviation: 'TR' };

it('takes for the earlier hat what its measurements say', () => {
  const parsed = parseProfile(earlierHat);
  if (!parsed.ok) throw new Error('unreadable');
  const { yarn, hookMm, stitch } = parsed.profile;
  expect({ yarn, hookMm, stitch }).toEqual({ ...EARLIER_HAT.material, stitch: EARLIER_HAT.stitch });
  const learned = gaugeOf(learnGauge(parsed.profile), null);
  for (const size of ['stitchWidth', 'rowHeight', 'thickness'] as const) {
    const { mm, sd } = learned[size];
    expect(Math.abs(EARLIER_HAT.gauge[size] - mm)).toBeLessThan(sd / 2);
    expect(EARLIER_HAT.uncertainty[size]).toBeCloseTo(sd / mm, 2);
  }
});

it('says that the gauge of a starting shape is that of the earlier hat', () => {
  expect(knownGauge(cone).rowHeight).toEqual({ mm: 6, origin: 'earlier-hat', uncertainty: 0.07 });
});

it.each([
  ['the stitch', { stitch: TREBLE }],
  ['the yarn', { yarn: 'Merino' }],
  ['the hook', { hookMm: 6 }],
])(
  'starts over from an estimate when %s changes, and comes back to what was known',
  (_, change) => {
    const changed = withMaterial(cone, change);
    const hookMm = changed.material.hookMm!;
    expect(changed.design.gauge).toEqual({
      stitchWidth: 1.3 * hookMm,
      rowHeight: 2 * hookMm,
      thickness: hookMm,
    });
    expect(knownGauge(changed).rowHeight).toMatchObject({ origin: 'estimate', uncertainty: 0.5 });
    const back = withMaterial(changed, { ...cone.material, stitch: cone.design.generation.stitch });
    expect(back).toEqual(cone);
  },
);

it('keeps a size that was set to the yarn, hook and stitch that it was set for', () => {
  const set = withSetGauge(cone, { stitchWidth: 4.8 });
  expect(set.design.gauge).toEqual({ ...cone.design.gauge, stitchWidth: 4.8 });
  expect(knownGauge(set).stitchWidth.origin).toBe('set');
  expect(knownGauge(set).rowHeight.origin).toBe('earlier-hat');
  const treble = withSetGauge(withMaterial(set, { stitch: TREBLE }), { rowHeight: 15 });
  expect(treble.design.gauge).toMatchObject({ stitchWidth: 5.2, rowHeight: 15 });
  const back = withMaterial(treble, { stitch: cone.design.generation.stitch });
  expect(back.design.gauge).toEqual(set.design.gauge);
  expect(withMaterial(back, { stitch: TREBLE }).design.gauge).toEqual(treble.design.gauge);
});

it('keeps the sizes for a stitch that nothing is known about, until they are set for it', () => {
  const PS = { name: 'PS', abbreviation: 'PS' };
  const known = withMaterial(cone, { stitch: PS });
  expect(known.design.gauge).toEqual(cone.design.gauge);
  const set = withSetGauge(cone, { stitchWidth: 5, rowHeight: 5.5 });
  const own = withMaterial(set, { stitch: PS });
  expect(own.design.gauge).toEqual(set.design.gauge);
  const wider = withSetGauge(own, { stitchWidth: 6 });
  const back = withMaterial(wider, { stitch: cone.design.generation.stitch });
  expect(back.design.gauge).toEqual(set.design.gauge);
  expect(withMaterial(back, { stitch: PS }).design.gauge).toEqual(wider.design.gauge);
  const estimated = withMaterial(withMaterial(cone, { stitch: TREBLE }), { stitch: PS });
  const again = withSetGauge(withMaterial(estimated, { stitch: TREBLE }), { rowHeight: 15 });
  expect(withMaterial(again, { stitch: PS }).design.gauge).toEqual(again.design.gauge);
});

it('keeps the sizes that were set before the yarn had a name', () => {
  const unnamed = withSetGauge(withMaterial(cone, { yarn: '' }), { stitchWidth: 5, rowHeight: 7 });
  const named = withMaterial(unnamed, { yarn: 'Merino' });
  expect(named.design.gauge).toEqual(unnamed.design.gauge);
  expect(knownGauge(named).rowHeight.origin).toBe('set');
});

it('only names the stitch anew when its short name changes', () => {
  const { stitch } = cone.design.generation;
  const renamed = withMaterial(cone, { stitch: { ...stitch, abbreviation: 'H' } });
  expect(renamed.design.gauge).toEqual(cone.design.gauge);
});
