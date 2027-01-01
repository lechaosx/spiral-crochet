import type { Design, Diagnostic } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { workOut } from '../src/pattern/summary.ts';
import { explain } from '../src/pattern/wording.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import {
  drawnHandle,
  measurePlacement,
  moveHandle,
  reshaped,
  resizeNode,
  setCurve,
  setFullness,
  setJoin,
  setOffset,
  setSection,
  spaceNodes,
} from '../src/shape/edits.ts';
import type { Shape } from '../src/shape/nodes.ts';
import { parseLength, type Unit } from '../src/units.ts';

const designOf = (id: string): Design =>
  STARTING_SHAPES.find((shape) => shape.id === id)!.content.design;
const hat = designOf('mushroom-hat');

const edited = (design: Design, edit: (shape: Shape) => Shape): Design => ({
  ...design,
  shape: edit(design.shape),
});

function findings(design: Design, unit: Unit = 'cm') {
  return workOut({ design, startsAt: 'top' }).findings.map((finding) => ({
    ...finding,
    ...explain(finding, design, unit),
  }));
}

function find(design: Design, kind: Diagnostic['kind'], unit?: Unit) {
  const found = findings(design, unit).find(({ diagnostic }) => diagnostic.kind === kind);
  if (found === undefined) throw new Error(`no ${kind}`);
  return found;
}

/** The first length in a text, the way someone would type it. */
function lengthIn(text: string, unit: Unit): number {
  const [named] = new RegExp(`[\\d.]+ ${unit}\\b`).exec(text) ?? [text];
  const mm = parseLength(named, unit);
  if (mm === null) throw new Error(text);
  return mm;
}

describe('a named length', () => {
  const variants: [string, Design][] = [
    ...STARTING_SHAPES.map(({ id, content }): [string, Design] => [id, content.design]),
    ['hat with a shift', edited(hat, (shape) => setOffset(shape, 3, { x: 50 }))],
    [
      'hat with a square outline',
      edited(hat, (shape) => setSection(shape, 3, { squareness: 0.9 })),
    ],
    ['hat with a flat outline', edited(hat, (shape) => setSection(shape, 4, { aspect: 3 }))],
  ];

  it.each(variants)('is enough fabric for the %s', (_, design) => {
    const tried = [
      ['cm', 1],
      ['mm', 5],
      ['in', 15],
    ] as const;
    for (const segment of design.shape.segments.keys()) {
      const [unit, mm] = tried[segment % tried.length];
      const short = edited(design, (shape) =>
        spaceNodes(measurePlacement(shape, segment, 'fabricLength'), segment, mm),
      );
      const found = findings(short, unit).find(
        ({ diagnostic }) =>
          diagnostic.kind === 'invalid-geometry' &&
          diagnostic.problem === 'fabric-length-too-short' &&
          diagnostic.segment === segment,
      );
      if (found === undefined) continue;
      const typed = edited(short, (shape) =>
        spaceNodes(shape, segment, lengthIn(found.help, unit)),
      );
      expect(found.remedy).toBeDefined();
      const pressed = edited(short, () => found.remedy!.shape);
      for (const enough of [typed, pressed]) {
        for (const { diagnostic } of findings(enough, unit)) {
          if ('segment' in diagnostic) expect(diagnostic.segment).not.toBe(segment);
        }
      }
    }
  });

  it('is wide enough for a tip that is too narrow', () => {
    const cone = designOf('cone');
    const pointed = edited(cone, (shape) => resizeNode(shape, 0, 0));
    const { help } = find(pointed, 'too-narrow');
    const blunt = edited(cone, (shape) => resizeNode(shape, 0, lengthIn(help, 'cm') * Math.PI));
    expect(findings(blunt)).toEqual([]);
  });

  it('is not asked of a tube, whose start stays open', () => {
    const tube = edited(designOf('cone'), (shape) =>
      resizeNode(resizeNode(shape, 0, 200 * Math.PI), 1, 200 * Math.PI),
    );
    expect(findings(tube)).toEqual([]);
  });
});

it('names the part whose extra fabric makes the hat wave', () => {
  const waved = edited(hat, (shape) => setFullness(shape, 4, 0.2));
  expect(find(waved, 'ruffle').help).toContain('extra fabric at the end of Brim.');
  expect(findings(hat)).toEqual([]);
});

describe('a size that comes out a little off', () => {
  const helpFor = (id: string, edit: (shape: Shape) => Shape) =>
    find(edited(designOf(id), edit), 'count-given-up').help;

  it('is put down to an outline that is not round', () => {
    const help = helpFor('basket', (shape) =>
      setSection(shape, 1, { aspect: 4, squareness: 0.99 }),
    );
    expect(help).toMatch(/across\. Make the outline rounder\.$/);
  });

  it('is put down to a shift sideways', () => {
    const help = helpFor('vase', (shape) => setOffset(shape, 0, { x: 30 }));
    expect(help).toMatch(/across\. Let it shift sideways over a longer distance\.$/);
  });

  /** A round shape by the circumference and the extra fabric of its points, and their distances. */
  const turned = (points: readonly (readonly [number, number])[], rises: readonly number[]) =>
    points.reduce((shape, [mm, fullness], index) => {
      const sized = setFullness(resizeNode(shape, index, mm), index, fullness);
      return index === 0 ? sized : spaceNodes(sized, index - 1, rises[index - 1]);
    }, designOf('vase').shape);

  it('is put down to extra fabric', () => {
    const points = [
      [48, 0.3],
      [72, 1.8],
      [38, 0.5],
      [239, 1.6],
      [164, 1.2],
    ] as const;
    const help = helpFor('vase', () => turned(points, [9, 37, 30, 5]));
    expect(help).toContain('extra fabric');
  });

  it('is put down to a change of size that is too sudden', () => {
    const design = designOf('vase');
    const gauge = { ...design.gauge, stitchWidth: 4.4, rowHeight: 10.3 };
    const points = [128, 12, 235, 274, 176].map((mm) => [mm, 0] as const);
    const { help } = find(
      edited({ ...design, gauge }, () => turned(points, [10.9, 16.7, 11.5, 14.9])),
      'count-given-up',
    );
    expect(help).toMatch(/across\. Let the size change over a longer distance\.$/);
  });
});

describe('a round shape that changes within a row or two', () => {
  const cone = designOf('cone');
  const [segment] = cone.shape.segments;
  type Curve = typeof segment.curve;
  const shaped = (
    { curve, fullness }: { curve: Curve; fullness: number },
    [tip, ...points]: readonly number[],
    rises: readonly number[],
  ): Design => {
    const node = (mm: number) => ({ ...segment.to, circumferenceMm: 2 * Math.PI * mm });
    const segments = points.map((mm, index) => ({
      ...segment,
      placement: { kind: 'rise' as const, mm: rises[index] },
      curve: index === 0 ? curve : segment.curve,
      to: node(mm),
    }));
    const shape: Shape = { ...cone.shape, tip: { ...node(tip), fullness }, segments };
    return { ...cone, shape };
  };

  it('is told that the change is to blame', () => {
    const curve: Curve = { kind: 'free', out: { angle: -59.2, reach: 0.46 }, in: null };
    const design = shaped({ curve, fullness: 0 }, [6.43, 22.9, 28.8], [3.8, 5.4]);
    const { help } = find(design, 'count-given-up');
    expect(help).toMatch(/across\. Let the size change over a longer distance\.$/);
  });

  it.each([
    ['opening', [69.6, 66, 35], [-1.3, -8.1], 2.64],
    ['closed tip', [5.3, 9, 61], [-4.8, 11.7], 2.27],
  ])('is told of the extra fabric at its %s', (_, sizes, rises, fullness) => {
    const design = shaped({ curve: segment.curve, fullness }, sizes, rises);
    expect(find(design, 'count-given-up').help).toContain('extra fabric at the start');
  });
});

describe('even rounds', () => {
  const inRounds = (design: Design): Design => ({
    ...design,
    generation: { ...design.generation, method: 'even-rounds' },
  });

  it.each([
    ['a shift', 'vase', (shape: Shape) => setOffset(shape, 0, { x: 30 })],
    ['ovals', 'basket', (shape: Shape) => setSection(shape, 1, { aspect: 2.5 })],
  ])('are told of %s that they cannot follow, and of what can', (_, id, edit) => {
    const { help } = find(inRounds(edited(designOf(id), edit)), 'misplaced-shaping');
    expect(help).toContain('Even rounds cannot follow it: set “Increases” to “Where needed”');
  });

  it('do not trouble a starting shape', () => {
    for (const { content } of STARTING_SHAPES) {
      const kinds = (design: Design) => findings(design).map(({ diagnostic }) => diagnostic.kind);
      expect(kinds(inRounds(content.design))).toEqual(kinds(content.design));
    }
  });
});

it('asks for a rounder outline only where it is not round', () => {
  const pointed = edited(designOf('cone'), (shape) => resizeNode(shape, 0, 0));
  expect(find(pointed, 'tight-curvature').help).not.toContain('outline');
  const flat = edited(designOf('cone'), (shape) =>
    [0, 1].reduce((next, index) => setSection(next, index, { aspect: 5 }), shape),
  );
  expect(find(flat, 'tight-curvature').help).toContain('outline');
});

describe('layers in each other’s way', () => {
  /** The basket with a skirt that hangs from its edge, outside the wall. */
  const skirted = (gap: number, shift = 0) =>
    edited(designOf('basket'), (shape) => {
      const [, wall] = shape.segments;
      const radius = 85 + gap;
      const at = (mm: number, x: number) => ({
        ...wall.to,
        circumferenceMm: 2 * Math.PI * mm,
        offset: { x, y: 0 },
      });
      const segments = [
        ...shape.segments,
        { ...wall, placement: { kind: 'rise' as const, mm: 0 }, to: at(radius, 0) },
        { ...wall, placement: { kind: 'rise' as const, mm: -50 }, to: at(radius, shift) },
      ];
      return { ...shape, segments };
    });

  it('are to be moved apart unless they are meant to touch', () => {
    const { weight, help, spots } = find(skirted(2), 'layers-touch', 'cm');
    expect(weight).toBe('change');
    expect(help).toContain('folded brim');
    expect(help).not.toMatch(/shift|outline/);
    expect(spots.map(({ segment }) => segment)).toEqual([1, 3]);
  });

  it('name the sideways shift where there is one', () => {
    expect(find(skirted(8, 20), 'self-intersection').help).toContain('sideways shift');
  });

  it('name the outline where its own sides are too close', () => {
    const flat = edited(designOf('cone'), (shape) =>
      [0, 1].reduce((next, index) => setSection(next, index, { aspect: 14 }), shape),
    );
    const { help } = find(flat, 'layers-touch');
    expect(help).toContain('rounder');
  });
});

it('speaks of the handles of a side only where it has them', () => {
  const shape = setJoin(hat.shape, 1, 'corner');
  const crossing = (curve: Shape['segments'][number]['curve']) =>
    find({ ...hat, shape: reshaped(shape, 0, curve) }, 'invalid-geometry').help;
  expect(crossing({ kind: 'round', bend: -20 })).not.toContain('handle');
  const swing = { out: { angle: -40, reach: 1 }, in: { angle: 40, reach: 1 } };
  expect(crossing({ kind: 'free', ...swing })).toContain('handles');
});

it('names handles to pull only where a free side meets the point', () => {
  const help = (shape: Shape) => find({ ...designOf('vase'), shape }, 'tight-curvature').help;
  const { shape } = designOf('vase');
  const { from, to } = drawnHandle(shape, 3, 'in')!;
  const near = { r: from.r + (to.r - from.r) / 20, z: from.z + (to.z - from.z) / 20 };
  expect(help(moveHandle(shape, 3, 'in', near))).toContain('square handles at the end of');
  const round = [2, 3].reduce((next, side) => setCurve(next, side, 'round'), shape);
  expect(help(resizeNode(round, 3, 15))).not.toContain('handles');
});
