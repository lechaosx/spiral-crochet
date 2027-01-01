import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { generate, liveStitchesAt, parseDesign, partNames, sketchShape } from '../src/index.ts';
import { MUSHROOM_HAT } from '../validation/examples.ts';
import { cylinder, GAUGE, WALLED_HAT } from '../validation/shapes.ts';

it('reads back a saved design', () => {
  const design = cylinder(12, 100);
  expect(parseDesign(JSON.parse(JSON.stringify(design)))).toEqual({ ok: true, design });
  const { segments, ...shape } = design.shape;
  const loose = segments.map((segment) => ({ ...segment, keepsWidth: false as const }));
  const changed = { ...design, shape: { ...shape, segments: loose } };
  expect(parseDesign(JSON.parse(JSON.stringify(changed)))).toEqual({ ok: true, design: changed });
});

it.each([
  ['an unknown version', { version: 3 }, 'version'],
  ['a gauge without size', { gauge: { stitchWidth: 0, rowHeight: 6, thickness: 4 } }, 'gauge'],
  ['a size too large to calculate with', { gauge: { ...GAUGE, stitchWidth: 1e200 } }, 'gauge'],
  ['a missing name', { name: undefined }, 'name'],
  [
    'too much ridge avoidance',
    { generation: { ...cylinder(12, 100).generation, ridgeAvoidance: 5 } },
    'generation',
  ],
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

  it('is half double crochet in documents that knew no other', () => {
    const stitch = { name: 'half double crochet (US)', abbreviation: 'HDC' };
    expect(withStitch('hdc')).toMatchObject({ ok: true, design: { generation: { stitch } } });
  });

  it.each(['', ' ', 'two\nlines', 'inc', 'DEC'])('cannot be abbreviated as %j', (abbreviation) => {
    const parsed = withStitch({ name: 'any', abbreviation });
    expect(parsed.ok || parsed.issues.map(({ path }) => path)).toEqual([
      ['generation', 'stitch', 'abbreviation'],
    ]);
  });
});

it('makes the mushroom hat with 5 stitches in its ring and 100 at its opening', () => {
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

describe('a design from before sides had kinds', () => {
  type Handle = { readonly angle: number; readonly reach: number } | null;
  const node = (mm: number, tangent: unknown) => ({
    size: { kind: 'radius', mm },
    tangent,
    section: { aspect: 1, squareness: 0, lobeDepth: 0, twist: 0 },
    offset: { x: 0, y: 0 },
    fullness: 0,
  });
  const corner = (inward: Handle, out: Handle) => ({ kind: 'corner', in: inward, out });
  /** From a radius of 20 mm to one of 50 mm over a height of 40 mm: 50 mm apart. */
  const read = (out: Handle, arriving: Handle) => {
    const { gauge, generation } = cylinder(12, 100);
    const parsed = parseDesign({
      version: 1,
      name: 'before',
      shape: {
        tip: node(20, corner(null, out)),
        segments: [{ placement: { kind: 'rise', mm: 40 }, to: node(50, corner(arriving, null)) }],
        lobes: 6,
        end: 'open',
      },
      gauge,
      generation,
    });
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
    return parsed.design;
  };
  const chord = (Math.atan2(30, 40) * 180) / Math.PI;
  const quarter = (4 / 3) * (Math.SQRT2 - 1);
  const arc = (bend: number) => 1 / (3 * Math.cos((bend * Math.PI) / 360) ** 2);

  it.each<[string, Handle, Handle, unknown]>([
    ['no handles', null, null, { kind: 'straight' }],
    [
      'handles in line',
      { angle: chord, reach: 0.2 },
      { angle: chord, reach: 0.5 },
      { kind: 'straight' },
    ],
    [
      'those of an arc',
      { angle: chord + 25, reach: arc(25) },
      { angle: chord - 25, reach: arc(25) },
      { kind: 'round', bend: expect.closeTo(25, 6) },
    ],
    [
      'those of a quarter ellipse',
      { angle: 90, reach: (quarter * 30) / 50 },
      { angle: 0, reach: (quarter * 40) / 50 },
      { kind: 'oval', bulges: 'outward' },
    ],
    [
      'nearly those of an arc',
      { angle: chord + 25, reach: arc(25) },
      { angle: chord - 25.5, reach: arc(25) },
      { kind: 'free', out: expect.anything(), in: expect.anything() },
    ],
  ])('says by %s what the side is', (_, out, arriving, curve) => {
    expect(read(out, arriving).shape.segments[0].curve).toEqual(curve);
  });

  it('opens with what points and handles pulled past their limits left behind', () => {
    const { gauge, generation } = cylinder(12, 100);
    const { shape } = read({ angle: 0, reach: 0.3 }, { angle: 80, reach: 0.4 });
    const pulled = {
      version: 1,
      name: 'pulled over the centre line',
      shape: {
        ...shape,
        tip: node(20, corner(null, { angle: -80, reach: 4 })),
        segments: [
          {
            placement: { kind: 'rise', mm: 40 },
            to: node(-43, { kind: 'tangent', angle: 0, inReach: 0.002, outReach: 0.3 }),
          },
          { placement: { kind: 'rise', mm: 40 }, to: node(50, corner(null, null)) },
        ],
      },
      gauge,
      generation,
    };
    const parsed = parseDesign(pulled);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.issues));
    const [first] = parsed.design.shape.segments;
    expect(first.to.size.mm).toBe(0);
    expect(first.curve).toMatchObject({ out: { reach: 3 }, in: { reach: 0.01 } });
    expect(parseDesign(parsed.design)).toEqual(parsed);
  });

  it('is drawn as its handles say', async () => {
    const handle = fc.record({
      angle: fc.double({ min: -180, max: 180, noNaN: true }),
      reach: fc.double({ min: 0.01, max: 1.5, noNaN: true }),
    });
    await fc.assert(
      fc.asyncProperty(handle, handle, async (out, arriving) => {
        const [{ curve }] = sketchShape(read(out, arriving));
        const end = (r: number, z: number, { angle, reach }: typeof out, sign: number) => {
          const radians = (angle * Math.PI) / 180;
          const length = sign * reach * 50;
          return { r: r + length * Math.sin(radians), z: z + length * Math.cos(radians) };
        };
        const wanted = [
          { r: 20, z: 0 },
          end(20, 0, out, 1),
          end(50, 40, arriving, -1),
          { r: 50, z: 40 },
        ];
        curve.forEach(({ r, z }, i) => {
          expect(Math.hypot(r - wanted[i].r, z - wanted[i].z)).toBeLessThan(0.01);
        });
      }),
    );
  });
});

it('calls parts by their place in working order until they have a name', () => {
  const { shape } = cylinder(12, 100);
  const [segment] = shape.segments;
  const segments = [segment, { ...segment, name: 'Wall' }, segment];
  expect(partNames({ ...shape, segments })).toEqual(['Part 1', 'Wall', 'Part 3']);
});
