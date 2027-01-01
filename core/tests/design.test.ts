import { describe, expect, it } from 'vitest';
import { generate, liveStitchesAt, parseDesign, partNames } from '../src/index.ts';
import { MUSHROOM_HAT } from '../validation/examples.ts';
import { cylinder, GAUGE, WALLED_HAT } from '../validation/shapes.ts';

it('reads back a saved design', () => {
  const design = cylinder(12, 100);
  expect(parseDesign(JSON.parse(JSON.stringify(design)))).toEqual({ ok: true, design });
});

it.each([
  ['a gauge without size', { gauge: { stitchWidth: 0, rowHeight: 6, thickness: 4 } }, 'gauge'],
  ['a size too large to calculate with', { gauge: { ...GAUGE, stitchWidth: 1e200 } }, 'gauge'],
  ['a missing name', { name: undefined }, 'name'],
])('locates %s', (_, change, path) => {
  const parsed = parseDesign({ ...cylinder(12, 100), ...change });
  expect(parsed.ok || parsed.issues.map((issue) => issue.path[0])).toEqual([path]);
});

describe('the stitch of a design', () => {
  const withStitch = (stitch: unknown) => {
    const design = cylinder(12, 100);
    return parseDesign({ ...design, generation: { ...design.generation, stitch } });
  };

  it('can be anything with a name and an abbreviation', () => {
    const stitch = { name: 'dlouhý sloupek', abbreviation: 'DS' };
    expect(withStitch(stitch)).toMatchObject({ ok: true, design: { generation: { stitch } } });
  });

  it.each(['', ' ', 'two\nlines', 'inc', 'DEC'])('cannot be abbreviated as %j', (abbreviation) => {
    const parsed = withStitch({ name: 'any', abbreviation });
    expect(parsed.ok || parsed.issues.map(({ path }) => path)).toEqual([
      ['generation', 'stitch', 'abbreviation'],
    ]);
  });
});

it('makes the mushroom hat with 5 stitches to begin with and 100 at its opening', () => {
  const generation = generate(MUSHROOM_HAT);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  const { pattern, diagnostics } = generation;

  expect(pattern.ringStitches).toBe(5);
  expect(liveStitchesAt(MUSHROOM_HAT, generation, 3)).toBe(100);
  expect(diagnostics).toEqual([]);
});

it('keeps the count of an opening that goes on straight, and says that extra fabric waves', () => {
  const generation = generate(WALLED_HAT);
  if (!generation.ok) throw new Error(JSON.stringify(generation.diagnostics));
  const { pattern, surface, diagnostics } = generation;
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

it('calls parts by their place in working order until they have a name', () => {
  const { shape } = cylinder(12, 100);
  const [segment] = shape.segments;
  const segments = [segment, { ...segment, name: 'Wall' }, segment];
  expect(partNames({ ...shape, segments })).toEqual(['Part 1', 'Wall', 'Part 3']);
});
