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
  const plain = patternSheet(design, pattern, { hasRounds: false, unit: 'cm' });
  expect(plain).toMatch(/^Antenna:\nMagic ring: 5 HDC\n61 HDC, INC {2}\(6\)$/m);
  expect(plain).toMatch(/^\[.*INC\] × \d {2}\(\d+\)$/m);
  expect(plain).toMatch(/^Crown:$/m);
  expect(plain).not.toContain('Round 1');
  const split = patternSheet(design, pattern, { hasRounds: true, unit: 'cm' });
  expect(split).toMatch(/^Antenna:\nRound 1: Magic ring: 5 HDC {2}\(5\)$/m);
  expect(split).toMatch(/^Rounds 2–13: \[5 HDC\] × 12 {2}\(5\)$/m);
  expect(split).toMatch(/^Round 14: HDC, INC, 3 HDC {2}\(6\)$/m);
  expect(split).toMatch(/HDC {2}\(\d+, not a full round\)$/m);
});

it.each([
  ['spiral', /each where the shape needs it/, /whole number of stitches/],
  ['even-rounds', /whole number of stitches/, /each where the shape needs it/],
] as const)('says that it was made as %s', (method, said, unsaid) => {
  const vase = designOf('vase');
  const design = { ...vase, generation: { ...vase.generation, method } };
  for (const hasRounds of [true, false]) {
    const sheet = patternSheet(design, patternOf(design), { hasRounds, unit: 'cm' });
    expect(sheet).toMatch(said);
    expect(sheet).not.toMatch(unsaid);
    expect(sheet).toContain('one continuous spiral');
  }
});

it('says of a decrease across the marker what it takes, where there is one', () => {
  const across = 'takes the first stitch of that same round, the one with the marker';
  const sheet = (id: string, hasRounds: boolean) =>
    patternSheet(designOf(id), patternOf(designOf(id)), { hasRounds, unit: 'cm' });
  expect(sheet('ball', true)).toContain(across);
  expect(sheet('vase', true)).toContain(across);
  expect(sheet('mushroom-hat', true)).not.toContain(across);
  expect(sheet('ball', false)).not.toContain(across);
});

it('keeps counts with what they count where lines break', () => {
  const words = (text: string) => unbroken(text).split(' ');
  expect(words('Round 62: 4 HDC, INC, [16 HDC, INC, 2 DEC] × 2, 5 HDC  (73)')).toEqual([
    'Round\u00a062:',
    '4\u00a0HDC,\u00a0INC,',
    '[16\u00a0HDC,\u00a0INC,\u00a02\u00a0DEC]\u00a0×\u00a02,',
    '5\u00a0HDC\u00a0\u00a0(73)',
  ]);
});

it('starts a tube with a chain and works its first round into that', () => {
  const cone = designOf('cone');
  const tube = { ...cone, shape: resizeNode(cone.shape, 0, 416) };
  const pattern = patternOf(tube);
  for (const hasRounds of [true, false]) {
    const sheet = patternSheet(tube, pattern, { hasRounds, unit: 'cm' });
    expect(sheet).toMatch(
      /Chain (\d+) and join them into a ring without twisting\n\1 HDC, one in each chain\b/m,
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
    const sheet = patternSheet(named, pattern, { hasRounds, unit: 'cm' });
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
    return patternSheet(drawn, patternOf(drawn), { hasRounds: false, unit: 'cm' });
  };
  expect(sheet(design.shape)).not.toContain('hand');
  const oneWay = setOffset(design.shape, 2, { x: 10 });
  expect(sheet(oneWay)).not.toContain('hand');
  expect(sheet(setOffset(oneWay, 3, { y: 10 }))).toContain('hook in your right hand');
});

describe('findings', () => {
  it('lie where the cause is', () => {
    const shape = resizeNode(designOf('basket').shape, 2, 1500);
    const design = { ...designOf('basket'), shape };
    const { findings } = workOut({ design, startsAt: 'bottom' });
    expect(findings.map(({ diagnostic }) => diagnostic.kind)).toContain('crease');
    const crease = findings.find(({ diagnostic }) => diagnostic.kind === 'crease');
    expect(crease?.spots).toEqual([{ segment: 0, at: 1 }]);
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
