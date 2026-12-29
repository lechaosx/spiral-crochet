import { expect, it } from 'vitest';
import mushroomHat from '../examples/mushroom-hat.json' with { type: 'json' };
import { generate, parseDesign } from '../src/index.ts';
import { cylinder } from '../validation/shapes.ts';

it('reads back a saved design', () => {
  const design = cylinder(12, 100);
  expect(parseDesign(JSON.parse(JSON.stringify(design)))).toEqual({ ok: true, design });
});

it.each([
  ['an unknown version', { version: 2 }, 'version'],
  ['a gauge without size', { gauge: { stitchWidth: 0, rowHeight: 6, thickness: 4 } }, 'gauge'],
  ['a missing name', { name: undefined }, 'name'],
  [
    'a ring too large to work',
    { generation: { stitch: 'hdc', ringStitches: 1e8, ridgeAvoidance: 0 } },
    'generation',
  ],
])('locates %s', (_, change, path) => {
  const parsed = parseDesign({ ...cylinder(12, 100), ...change });
  expect(parsed.ok || parsed.issues.map((issue) => issue.path[0])).toEqual([path]);
});

it('makes the mushroom hat to its requirements', () => {
  const parsed = parseDesign(mushroomHat);
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
  const generation = generate(parsed.design);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  const { pattern, surface, diagnostics } = generation;

  expect(pattern.ringStitches).toBe(5);
  // The crown opening is the straight part between these nodes.
  const [from, to] = [surface.nodeDistances[3], surface.nodeDistances[4]];
  const atOpening = pattern.operations.filter(({ firstParent, live }) => {
    const { distance } = pattern.stitches[firstParent + Math.floor(live / 2)];
    return distance >= from && distance <= to;
  });
  expect(new Set(atOpening.map(({ live }) => live))).toEqual(new Set([100]));

  const [wave, ...others] = diagnostics;
  expect(others).toEqual([]);
  if (wave.kind !== 'ruffle') throw new Error(wave.kind);
  expect(wave.region.from).toBeGreaterThan(surface.nodeDistances[5]);
  expect(wave.region.to).toBeCloseTo(surface.length, 6);
});
