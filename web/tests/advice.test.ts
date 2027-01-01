import type { Design, Diagnostic } from '@spiral-crochet/core';
import { describe, expect, it } from 'vitest';
import { workOut } from '../src/pattern/summary.ts';
import { explain } from '../src/pattern/wording.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import {
  measurePlacement,
  reshaped,
  resizeNode,
  setCurve,
  setFullness,
  setJoin,
  setOffset,
  setSection,
  sizeOf,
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
    ['hat with lobes', edited(hat, (shape) => setSection(shape, 3, { lobeDepth: 0.4 }))],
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

it.each([
  [
    'lobes',
    'basket',
    'outline',
    (shape: Shape, lobeDepth: number) => setSection(shape, 1, { lobeDepth }),
    0.6,
  ],
  [
    'a shift',
    'vase',
    'sideways shift',
    (shape: Shape, x: number) => setOffset(shape, 0, { x }),
    30,
  ],
])('says that %s and not the spread put the size off', (_, id, cause, edit, amount) => {
  const design = designOf(id);
  const unspread = { ...design, generation: { ...design.generation, ridgeAvoidance: 0 } };
  const { what, help } = find(
    edited(unspread, (shape) => edit(shape, amount)),
    'count-given-up',
  );
  expect(what).toContain(cause);
  expect(what).not.toContain('apart');
  expect(help).toMatch(/\w/);
  expect(help).not.toContain('as usual');
});

describe('placing increases as usual', () => {
  const placed = (design: Design, ridgeAvoidance: number): Design => ({
    ...design,
    generation: { ...design.generation, ridgeAvoidance },
  });
  const helpFor = (id: string, edit: (shape: Shape) => Shape, ridgeAvoidance = 4) =>
    find(edited(placed(designOf(id), ridgeAvoidance), edit), 'count-given-up').help;

  it('is a second thing to try where the outline is the cause', () => {
    const help = helpFor('round-hat', (shape) => setSection(shape, 1, { lobeDepth: 0.4 }));
    expect(help).toMatch(
      /^Make the outline rounder\b.*\. “Place them as usual” .* in “Whole object” may help too\.$/,
    );
  });

  it.each([0.5, 1])('is not suggested at %d, where that is so or would not help', (value) => {
    const lobed = helpFor('basket', (shape) => setSection(shape, 1, { lobeDepth: 0.6 }), value);
    expect(lobed).toBe('Make the outline rounder.');
  });

  it('is not suggested where the shape only shifts sideways', () => {
    const help = helpFor('vase', (shape) => setOffset(shape, 0, { x: 30 }));
    expect(help).toContain('shift sideways');
    expect(help).not.toContain('as usual');
  });

  /** A round shape by the circumference and the extra fabric of its points, and their distances. */
  const turned = (points: readonly (readonly [number, number])[], rises: readonly number[]) =>
    points.reduce((shape, [mm, fullness], index) => {
      const sized = setFullness(resizeNode(shape, index, mm), index, fullness);
      return index === 0 ? sized : spaceNodes(sized, index - 1, rises[index - 1]);
    }, designOf('vase').shape);

  it('is not suggested where extra fabric is the cause', () => {
    const points = [
      [48, 0.3],
      [72, 1.8],
      [38, 0.5],
      [239, 1.6],
      [164, 1.2],
    ] as const;
    const help = helpFor('vase', () => turned(points, [9, 37, 30, 5]));
    expect(help).toContain('extra fabric');
    expect(help).not.toContain('as usual');
  });

  it('is suggested where nothing else is to blame, and helps there', () => {
    const points = [153, 14, 227, 279, 357].map((mm) => [mm, 0] as const);
    const edit = () => turned(points, [5, 23, 38, 14]);
    expect(helpFor('vase', edit)).toMatch(
      /^Choose “Place them as usual” under “Increases” in “Whole object”, or /,
    );
    const usual = findings(edited(designOf('vase'), edit));
    expect(usual.map(({ diagnostic }) => diagnostic.kind)).not.toContain('count-given-up');
  });

  it('is not blamed on a shape that changes too fast for it at the usual distance', () => {
    const design = designOf('vase');
    const gauge = { ...design.gauge, stitchWidth: 4.4, rowHeight: 10.3 };
    const points = [128, 12, 235, 274, 176].map((mm) => [mm, 0] as const);
    for (const ridgeAvoidance of [0, 1]) {
      const { what, help } = find(
        edited(placed({ ...design, gauge }, ridgeAvoidance), () =>
          turned(points, [10.9, 16.7, 11.5, 14.9]),
        ),
        'count-given-up',
      );
      expect(what).toContain('changes too quickly');
      expect(help).toBe('Let the size change over a longer distance.');
    }
  });
});

describe('a round shape that changes within a row or two', () => {
  const cone = designOf('cone');
  const [segment] = cone.shape.segments;
  type Curve = typeof segment.curve;
  const shaped = (
    ridgeAvoidance: number,
    { curve, fullness }: { curve: Curve; fullness: number },
    [tip, ...points]: readonly number[],
    rises: readonly number[],
  ): Design => {
    const node = (mm: number) => ({ ...segment.to, size: { kind: 'radius' as const, mm } });
    const segments = points.map((mm, index) => ({
      ...segment,
      placement: { kind: 'rise' as const, mm: rises[index] },
      curve: index === 0 ? curve : segment.curve,
      to: node(mm),
    }));
    const shape: Shape = { ...cone.shape, tip: { ...node(tip), fullness }, segments };
    return { ...cone, shape, generation: { ...cone.generation, ridgeAvoidance } };
  };

  it('is told that the change is to blame', () => {
    const curve: Curve = { kind: 'free', out: { angle: -59.2, reach: 0.46 }, in: null };
    const design = shaped(0, { curve, fullness: 0 }, [6.43, 22.9, 28.8], [3.8, 5.4]);
    const { what, help } = find(design, 'count-given-up');
    expect(what).toContain('changes too quickly');
    expect(what).not.toContain('apart');
    expect(help).toBe('Let the size change over a longer distance.');
  });

  it.each([
    ['chain', [69.6, 66, 35], [-1.3, -8.1], 2.64],
    ['magic ring', [5.3, 9, 61], [-4.8, 11.7], 2.27],
  ])('is told of the extra fabric at a %s', (_, sizes, rises, fullness) => {
    for (const ridgeAvoidance of [0, 1]) {
      const design = shaped(ridgeAvoidance, { curve: segment.curve, fullness }, sizes, rises);
      const { what, help } = find(design, 'count-given-up');
      expect(what).not.toContain('apart');
      expect(help).toContain('extra fabric at the start');
      expect(help).not.toContain('as usual');
    }
  });
});

describe('even rounds', () => {
  const inRounds = (design: Design): Design => ({
    ...design,
    generation: { ...design.generation, method: 'even-rounds' },
  });

  it.each([
    ['a shift', 'vase', (shape: Shape) => setOffset(shape, 0, { x: 30 }), 'sideways shift'],
    ['ovals', 'basket', (shape: Shape) => setSection(shape, 1, { aspect: 2.5 }), 'outline'],
  ])('are told of %s that they cannot follow, and of what can', (_, id, edit, cause) => {
    const { what, help } = find(inRounds(edited(designOf(id), edit)), 'misplaced-shaping');
    expect(what).toContain('Even rounds');
    expect(what).toContain(cause);
    expect(help).toContain('Stitch by stitch');
  });

  it('are never told to keep increases apart as usual, which they do not', () => {
    const designs = STARTING_SHAPES.flatMap(({ content: { design } }) => [
      design,
      edited(design, (shape) => setSection(shape, 1, { lobeDepth: 0.6 })),
      edited(design, (shape) => resizeNode(shape, 1, 2.5 * sizeOf(shape, 1))),
      edited(design, (shape) => setFullness(shape, 1, 1.5)),
    ]);
    const found = designs.flatMap((design) => findings(inRounds(design)));
    expect(found.some(({ diagnostic }) => diagnostic.kind === 'shaping-too-fast')).toBe(true);
    for (const { what, help } of found) {
      expect(help).not.toContain('as usual');
      expect(what).not.toContain('apart from each other');
    }
  });

  it('do not trouble a starting shape', () => {
    for (const { content } of STARTING_SHAPES) {
      const kinds = (design: Design) => findings(design).map(({ diagnostic }) => diagnostic.kind);
      expect(kinds(inRounds(content.design))).toEqual(kinds(content.design));
    }
  });
});

it('says how a point can lose its edge', () => {
  const basket = designOf('basket');
  expect(find(basket, 'crease').help).toContain('a side beside it free');
  const free = edited(basket, (shape) => setCurve(shape, 0, 'free'));
  expect(find(free, 'crease').help).toBe('If you want no edge at all, make the join there smooth.');
  expect(findings(edited(free, (shape) => setJoin(shape, 1, 'smooth')))).not.toContainEqual(
    expect.objectContaining({ diagnostic: expect.objectContaining({ kind: 'crease' }) }),
  );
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
        size: { kind: 'radius' as const, mm },
        offset: { x, y: 0 },
      });
      const segments = [
        ...shape.segments,
        { ...wall, placement: { kind: 'rise' as const, mm: 0 }, to: at(radius, 0) },
        { ...wall, placement: { kind: 'rise' as const, mm: -50 }, to: at(radius, shift) },
      ];
      return { ...shape, segments };
    });

  it('say how much room there is and how much they take', () => {
    const { weight, what, help, spots } = find(skirted(2), 'layers-touch', 'cm');
    expect(weight).toBe('change');
    expect(what).toMatch(/\b2\.\d mm apart.* 4 mm thick/);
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
    const { what, help } = find(flat, 'layers-touch');
    expect(what).toContain('sides of the outline');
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
