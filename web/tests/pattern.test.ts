import { type Design, generate, OPERATIONS, roundMarkers } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { type RoundGroup, workOut } from '../src/pattern/summary.ts';
import { patternSheet } from '../src/pattern/text.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { resizeNode, setOffset, spaceNodes } from '../src/shape/edits.ts';

const designOf = (id: string): Design =>
  STARTING_SHAPES.find((shape) => shape.id === id)!.content.design;

function patternOf(design: Design) {
  const { pattern } = workOut({ design, startsAt: 'top' });
  if (pattern === null) throw new Error('refused');
  return pattern;
}

/** Works a group of rounds from its lines alone: stitches used up and stitches made. */
function work({ lines }: RoundGroup) {
  let [used, made] = [0, 0];
  for (const { instruction } of lines) {
    if (instruction.kind === 'ring') made += instruction.count;
    if (instruction.kind !== 'run') continue;
    const operation = OPERATIONS.find(({ code }) => code === instruction.code)!;
    used += instruction.count * operation.consumes;
    made += instruction.count * operation.produces;
  }
  return { used, made };
}

describe.each(STARTING_SHAPES)('rounds of $id', ({ content: { design } }) => {
  const { rounds, stitches } = patternOf(design);

  it('state the stitches that their lines make', () => {
    expect(rounds.reduce((sum, group) => sum + work(group).made, 0)).toBe(stitches);
    for (const group of rounds) {
      expect(work(group).made).toBe((group.to - group.from + 1) * group.stitches);
    }
  });

  it('cover every round once, and use up the round below', () => {
    let expected = 1;
    let below: number | null = null;
    for (const group of rounds) {
      expect(group.from).toBe(expected);
      expected = group.to + 1;
      // A decrease can reach over the marker by one stitch, and the last round ends early.
      if (below !== null && group.from === group.to && group !== rounds.at(-1)) {
        expect(Math.abs(work(group).used - below)).toBeLessThanOrEqual(1);
      }
      below = group.stitches;
    }
    const generation = generate(design);
    expect(generation.ok && roundMarkers(generation.pattern).length).toBe(expected - 1);
  });
});

it('tells the stitches around at each point of the hat', () => {
  expect(patternOf(designOf('mushroom-hat')).around).toEqual([5, 12, 44, 100, 100, 126, 162]);
});

it('writes the pattern with and without rounds', () => {
  const design = designOf('cone');
  const pattern = patternOf(design);
  const plain = patternSheet(design, pattern, { hasRounds: false, unit: 'cm' });
  expect(plain).toMatch(/^Magic ring: \d HDC$/m);
  expect(plain).not.toContain('Round');
  const marked = patternSheet(design, pattern, { hasRounds: true, unit: 'cm' });
  expect(marked).toMatch(/^\[Round 1: (\d) stitches\]\nMagic ring: \1 HDC$/m);
  expect(marked).toMatch(/^\d+ HDC, INC, \d+ HDC/m);
  expect(marked).toMatch(/^\[Round \d+, up to the end: \d+ stitches\]$/m);
});

it('starts a tube with a chain and works its first round into that', () => {
  const cone = designOf('cone');
  const tube = { ...cone, shape: resizeNode(cone.shape, 0, 416) };
  const pattern = patternOf(tube);
  for (const hasRounds of [true, false]) {
    const sheet = patternSheet(tube, pattern, { hasRounds, unit: 'cm' });
    expect(sheet).toMatch(
      /^Chain (\d+) and join them into a ring without twisting\n\1 HDC, one in each chain$/m,
    );
    expect(sheet).toContain('After that, don’t join or turn.');
    expect(sheet).not.toContain('Magic ring');
  }
  expect(pattern.rounds[0].lines.map(({ instruction }) => instruction.kind).slice(0, 2)).toEqual([
    'chain',
    'ring',
  ]);
});

it('calls the stitch what the user calls it', () => {
  const design = designOf('cone');
  const stitch = { name: 'moss stitch', abbreviation: 'MS' };
  const named = { ...design, generation: { ...design.generation, stitch } };
  const pattern = patternOf(named);
  for (const hasRounds of [true, false]) {
    const sheet = patternSheet(named, pattern, { hasRounds, unit: 'cm' });
    expect(sheet).toContain('MS = moss stitch');
    expect(sheet).toMatch(/^Magic ring: \d MS$/m);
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
    const wave = workOut({ design: designOf('mushroom-hat'), startsAt: 'top' }).findings[0];
    expect(wave.stretch?.from.segment).toBe(5);
    expect(wave.stretch?.to).toEqual({ segment: 5, at: 1 });
  });

  it('are located on a design that is refused', () => {
    const hat = designOf('mushroom-hat');
    const refused = workOut({
      design: { ...hat, shape: spaceNodes(hat.shape, 4, 5) },
      startsAt: 'top',
    });
    expect(refused.pattern).toBeNull();
    expect(refused.findings).toMatchObject([
      { diagnostic: { problem: 'fabric-length-too-short' }, spots: [{ segment: 4 }] },
    ]);
  });
});
