import { describe, expect, it } from 'vitest';
import {
  type Design,
  type Generation,
  generate,
  type Method,
  recorded,
  replan,
  restore,
  type Worked,
  workedSoFar,
} from '../src/index.ts';
import { MUSHROOM_HAT } from '../validation/examples.ts';
import { WALLED_HAT as HAT, SHAPES } from '../validation/shapes.ts';

const METHODS: readonly Method[] = ['spiral', 'even-rounds'];

const workedBy = (shape: Design, method: Method): Design => ({
  ...shape,
  generation: { ...shape.generation, method },
});

function possible(generation: Generation) {
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  return generation;
}

const saved = (worked: Worked): Worked => JSON.parse(JSON.stringify(worked));

describe.each(METHODS)('a recorded pattern, %s', (method) => {
  const shapes = [MUSHROOM_HAT, HAT, ...SHAPES.filter(({ name }) => !/horn|waving|750/.test(name))];

  it.each(shapes.map((shape) => [shape.name, shape] as const))(
    'comes back as it was: %s',
    (_, shape) => {
      const design = workedBy(shape, method);
      const made = possible(generate(design));
      expect(restore(design, saved(recorded(made)), null)).toEqual(made);
    },
  );

  it('comes back with what was planned later', () => {
    const made = possible(generate(workedBy(HAT, method)));
    const wider = { ...HAT.gauge, stitchWidth: 1.06 * HAT.gauge.stitchWidth };
    const design = { ...workedBy(HAT, method), gauge: wider };
    for (const operations of [1000, 1600, 2900]) {
      const resumed = possible(replan(design, workedSoFar(made, operations)));
      expect(restore(design, saved(recorded(resumed)), operations)).toEqual(resumed);
    }
  });
});

it('keeps operations that no pattern of the shape would have', () => {
  const made = possible(generate(HAT));
  const steps = [
    { code: 'PLAIN', times: 7 },
    { code: 'INC', times: 2 },
    { code: 'PLAIN', times: 31 },
    { code: 'DEC', times: 1 },
    { code: 'PLAIN', times: 400 },
  ];
  const own = { ...recorded(made), ringStitches: 5, steps };
  const { pattern } = possible(restore(HAT, own, null));
  expect(pattern.ringStitches).toBe(5);
  expect(pattern.operations.map(({ code }) => code)).toEqual([
    ...Array(7).fill('PLAIN'),
    ...['INC', 'INC'],
    ...Array(31).fill('PLAIN'),
    'DEC',
    ...Array(400).fill('PLAIN'),
  ]);
  expect(recorded(possible(restore(HAT, own, null)))).toEqual(own);
});

it('refuses a pattern that cannot be worked', () => {
  const worked = recorded(possible(generate(HAT)));
  const steps = [{ code: 'DEC', times: 40 }];
  expect(restore(HAT, { ...worked, steps }, null)).toEqual({
    ok: false,
    diagnostics: [{ kind: 'invalid-work', step: 0 }],
  });
});
