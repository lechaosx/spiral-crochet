import { type Design, generate, partNames, roundsOf } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { partOfStitch } from '../src/object/parts.ts';
import { type Line, workOut } from '../src/pattern/summary.ts';
import { patternSheet, unbroken } from '../src/pattern/text.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import {
  measurePlacement,
  resizeNode,
  setFullness,
  setOffset,
  spaceNodes,
} from '../src/shape/edits.ts';

const designOf = (id: string): Design =>
  STARTING_SHAPES.find((shape) => shape.id === id)!.content.design;

/** As it is worked with a hook of 4 mm. */
const madeOf = (design: Design) => ({ design, material: { yarn: '', hookMm: 4 } });

function patternOf(design: Design) {
  const { pattern } = workOut({ design, startsAt: 'top' });
  if (pattern === null) throw new Error('refused');
  return pattern;
}

describe.each(STARTING_SHAPES)('the lines of $id', ({ content: { design } }) => {
  const { sections, byRound, stitches, object } = patternOf(design);

  it('stand under the part that they are worked in', () => {
    const names = partNames(design.shape);
    expect(sections.map(({ name }) => name)).toEqual(names);
    const nameAt = (stitch: number) => names[partOfStitch(object, stitch, names.length)];
    for (const { name, lines } of sections) {
      for (const { instruction, stitches: own } of lines) {
        if (instruction.kind !== 'work') continue;
        expect(nameAt(own.first)).toBe(name);
        expect(nameAt(own.first + own.count - 1)).toBe(name);
      }
    }
    // A round can go on into the next part.
    for (const { name, lines } of byRound) {
      for (const line of lines) if (line.rounds) expect(nameAt(line.stitches.first)).toBe(name);
    }
  });

  it('split by round have every round once, with the stitches it makes', () => {
    const generation = generate(design);
    if (!generation.ok) throw new Error('refused');
    const made = roundsOf(generation.pattern).map((round) => round.stitches);
    let next = 0;
    let own: Line[] = [];
    for (const line of byRound.flatMap(({ lines }) => lines)) {
      if (line.rounds !== null) expect(line.rounds.from).toBe(next + 1);
      own.push(line);
      if (line.around === null) continue;
      expect(['work', 'ring']).toContain(line.instruction.kind);
      const { from, to } = own[0].rounds!;
      const worked = own.filter(({ instruction: { kind } }) => kind === 'work' || kind === 'ring');
      const count = worked.reduce((sum, one) => sum + one.stitches.count, 0);
      expect(count).toBe((to - from + 1) * line.around);
      for (let round = from; round <= to; round++) expect(made[round - 1]).toBe(line.around);
      next = to;
      own = [];
    }
    expect(next).toBe(made.length);
    expect(made.reduce((sum, count) => sum + count, 0)).toBe(stitches);
  });
});

it('tells the stitches around at each point of the hat', () => {
  expect(patternOf(designOf('mushroom-hat')).around).toEqual([5, 12, 37, 100, 153]);
});

it('writes the pattern with and without rounds', () => {
  const design = designOf('mushroom-hat');
  const pattern = patternOf(design);
  const plain = patternSheet(madeOf(design), pattern, { hasRounds: false, unit: 'cm' });
  expect(plain).toMatch(
    /^Antenna, 362 stitches:\nMagic ring: 5 HDC {2}\(5 around\)\n61 HDC, INC {2}\(6 around\)$/m,
  );
  expect(plain).toMatch(/^\[.*INC\] × \d {2}\(\d+ around\)$/m);
  expect(plain).toMatch(/^Crown, 1,248 stitches:$/m);
  expect(plain).not.toContain('Round 1');
  const split = patternSheet(madeOf(design), pattern, { hasRounds: true, unit: 'cm' });
  expect(split).toMatch(/^Antenna, \d+ stitches:\nRound 1: Magic ring: 5 HDC {2}\(5 around\)$/m);
  expect(split).toMatch(/^Rounds 2–13: \[5 HDC\] × 12 {2}\(5 around\)$/m);
  expect(split).toMatch(/^Round 14: HDC, INC, 3 HDC {2}\(6 around\)$/m);
  expect(split).toMatch(/HDC {2}\(\d+ around, not a full round\)$/m);
});

it.each(['mushroom-hat', 'ball', 'vase'])(
  'says of every part of a %s how many stitches it has, also where a round goes on into the next',
  (id) => {
    const design = designOf(id);
    const pattern = patternOf(design);
    const parts = (hasRounds: boolean) => {
      const sheet = patternSheet(madeOf(design), pattern, { hasRounds, unit: 'cm' });
      return [...sheet.matchAll(/^(.+), ([\d,]+) stitches:$/gm)].map(([, name, count]) => ({
        name,
        count: Number(count.replace(',', '')),
      }));
    };
    expect(parts(true)).toEqual(parts(false));
    expect(parts(true).reduce((sum, { count }) => sum + count, 0)).toBe(pattern.stitches);
  },
);

it('says at its top what is made, how large and with what', () => {
  const design = designOf('mushroom-hat');
  const sheet = (unit: 'cm' | 'in') =>
    patternSheet(madeOf(design), patternOf(design), { hasRounds: false, unit });
  expect(sheet('cm').split('\n').slice(0, 4)).toEqual([
    'Mushroom hat',
    '46.1 cm high, 25.1 cm wide',
    'half double crochet (US), 4 mm hook, 19.4 stitches and 16.6 rows in 10 cm',
    '',
  ]);
  expect(sheet('in')).toContain('19.7 stitches and 16.9 rows in 4 inches');
  const unnoted = { design, material: { yarn: '', hookMm: null } };
  expect(patternSheet(unnoted, patternOf(design), { hasRounds: false, unit: 'cm' })).toContain(
    '\nhalf double crochet (US), 19.4 stitches',
  );
});

it('says of a decrease across the marker what it takes, where there is one', () => {
  const across = 'takes the first stitch of that same round, the one with the marker';
  const sheet = (id: string, hasRounds: boolean) =>
    patternSheet(madeOf(designOf(id)), patternOf(designOf(id)), { hasRounds, unit: 'cm' });
  expect(sheet('ball', true)).toContain(across);
  expect(sheet('vase', true)).toContain(across);
  expect(sheet('mushroom-hat', true)).not.toContain(across);
  expect(sheet('ball', false)).not.toContain(across);
});

it('keeps counts with what they count where lines break', () => {
  const words = (text: string) => unbroken(text).split(' ');
  expect(words('Round 62: 4 HDC, INC, [16 HDC, INC, 2 DEC] × 2, 5 HDC  (73 around)')).toEqual([
    'Round\u00a062:',
    '4\u00a0HDC,\u00a0INC,',
    '[16\u00a0HDC,\u00a0INC,\u00a02\u00a0DEC]\u00a0×\u00a02,',
    '5\u00a0HDC\u00a0\u00a0(73\u00a0around)',
  ]);
});

it('starts a tube with a chain and works its first round into that', () => {
  const cone = designOf('cone');
  const tube = { ...cone, shape: resizeNode(cone.shape, 0, 416) };
  const pattern = patternOf(tube);
  for (const hasRounds of [true, false]) {
    const sheet = patternSheet(madeOf(tube), pattern, { hasRounds, unit: 'cm' });
    expect(sheet).toMatch(
      /Chain (\d+) and join them into a ring without twisting {2}\(\1 around\)\n\1 HDC, one in each chain {2}\(\1 around\)$/m,
    );
    expect(sheet).toContain('After that, don’t join or turn.');
    expect(sheet).not.toContain('Magic ring');
  }
  for (const [{ lines }] of [pattern.sections, pattern.byRound]) {
    expect(lines.map(({ instruction }) => instruction.kind).slice(0, 2)).toEqual(['chain', 'ring']);
  }
});

it('calls the stitch what the user calls it', () => {
  const design = designOf('cone');
  const stitch = { name: 'moss stitch', abbreviation: 'MS' };
  const named = { ...design, generation: { ...design.generation, stitch } };
  const pattern = patternOf(named);
  for (const hasRounds of [true, false]) {
    const sheet = patternSheet(madeOf(named), pattern, { hasRounds, unit: 'cm' });
    expect(sheet).toContain('MS = moss stitch');
    expect(sheet).toMatch(/Magic ring: \d MS\b/);
    expect(sheet).toMatch(/\d+ MS\b/);
    expect(sheet).not.toMatch(/HDC|PLAIN|double/);
  }
});

it('says which hand works it where the other one makes a mirror image', () => {
  const design = designOf('vase');
  const sheet = (shape: Design['shape']) => {
    const drawn = { ...design, shape };
    return patternSheet(madeOf(drawn), patternOf(drawn), { hasRounds: false, unit: 'cm' });
  };
  expect(sheet(design.shape)).not.toContain('hand');
  const oneWay = setOffset(design.shape, 2, { x: 10 });
  expect(sheet(oneWay)).not.toContain('hand');
  expect(sheet(setOffset(oneWay, 3, { y: 10 }))).toContain('hook in your right hand');
});

describe('findings', () => {
  it('lie where the cause is', () => {
    const hat = designOf('mushroom-hat');
    const waved = { ...hat, shape: setFullness(hat.shape, 4, 0.2) };
    const wave = workOut({ design: waved, startsAt: 'top' }).findings[0];
    expect(wave.diagnostic.kind).toBe('ruffle');
    expect(wave.stretch?.from.segment).toBe(3);
    expect(wave.stretch?.to).toEqual({ segment: 3, at: 1 });
  });

  it('are located on a design that is refused', () => {
    const hat = designOf('mushroom-hat');
    const refused = workOut({
      design: { ...hat, shape: spaceNodes(measurePlacement(hat.shape, 3, 'fabricLength'), 3, 5) },
      startsAt: 'top',
    });
    expect(refused.pattern).toBeNull();
    expect(refused.findings).toMatchObject([
      { diagnostic: { problem: 'fabric-length-too-short' }, spots: [{ segment: 3 }] },
    ]);
  });
});
