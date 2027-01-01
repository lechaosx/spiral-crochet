import { describe, expect, it } from 'vitest';
import { changesByPart, type Planned } from '../src/crochet/changes.ts';
import { workOut } from '../src/pattern/summary.ts';
import type { ProjectContent } from '../src/projects/project.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import { withNamesOf } from '../src/projects/work.ts';
import { addNode, addPart, removePart, resizeNode, spaceNodes } from '../src/shape/edits.ts';
import type { Shape } from '../src/shape/nodes.ts';

const shapeOf = (wanted: string) =>
  STARTING_SHAPES.find(({ id }) => id === wanted)!.content.design.shape;
/** The mushroom hat with a wall below its crown, which can go without changing the other parts. */
const WALLED_HAT: Shape = (() => {
  const { segments, ...shape } = shapeOf('mushroom-hat');
  const { to } = segments[2];
  const placement = { kind: 'rise', mm: 12 } as const;
  const wall = { name: 'Wall', placement, curve: { kind: 'straight' } as const, to };
  return { ...shape, segments: segments.toSpliced(3, 0, wall) };
})();
const { design } = STARTING_SHAPES.find(({ id }) => id === 'vase')!.content;
const { shape } = design;
const planned = (changed: Shape): Planned => {
  const { pattern } = workOut({ design: { ...design, shape: changed }, startsAt: 'bottom' });
  if (pattern === null) throw new Error('refused');
  return { shape: changed, pattern };
};
const before = planned(shape);
const [bottom, belly, neck, rim] = [0, 1, 2, 3];
const changed = (next: Shape) => changesByPart(before, planned(next))!;
const between = (one: Shape, other: Shape) => changesByPart(planned(one), planned(other));
const renamed = (one: Shape, part: number, name: string | null): Shape => ({
  ...one,
  segments: one.segments.map((segment, i) => (i === part ? { ...segment, name } : segment)),
});

describe('what a new plan changes', () => {
  it('is nothing for the same shape', () => {
    expect(changed(shape)).toEqual([]);
  });

  it('is told by the stitches around the end of a part', () => {
    const changes = changed(resizeNode(shape, rim + 1, 300));
    expect(changes).toEqual([
      {
        part: 'Rim',
        counts: 'around',
        before: before.pattern.around[rim + 1],
        after: expect.any(Number),
      },
    ]);
    expect(changes[0].after).toBeGreaterThan(changes[0].before!);
  });

  it('is told by all of its stitches where a part only gets longer', () => {
    const { mm } = shape.segments[belly].placement;
    const changes = changed(spaceNodes(shape, belly, 1.5 * mm));
    const longer = changes.find(({ part }) => part === 'Belly');
    expect(longer?.counts).toBe('stitches');
    expect(longer?.after).toBeGreaterThan(1.3 * longer!.before!);
  });

  it('names parts that are new and parts that are gone, and leaves the others alone', () => {
    const added = changed(addPart(shape));
    expect(added.filter(({ before }) => before === null)).toHaveLength(1);
    expect(added.at(-1)).toMatchObject({ part: 'Part 5', before: null });

    const removed = changed(removePart(shape, rim));
    expect(removed.at(-1)).toMatchObject({ part: 'Rim', after: null });

    const split = changed(addNode(shape, neck, 0.5));
    expect(split.filter(({ before }) => before === null)).toHaveLength(1);
    expect(split.map(({ part }) => part)).not.toContain(shape.segments[bottom].name);
    expect(split.map(({ part }) => part)).not.toContain('Rim');
  });

  const hat = WALLED_HAT;
  const names = hat.segments.map(({ name }) => name);
  const brim = names.indexOf('Brim');

  it('tells a part that is pulled closed or left open by its stitches', () => {
    expect(between(hat, { ...hat, end: 'closed' })).toEqual([
      expect.objectContaining({ part: 'Brim', counts: 'stitches', before: expect.any(Number) }),
    ]);
    const ball = shapeOf('ball');
    const open = between(ball, { ...resizeNode(ball, 2, 60), end: 'open' })!;
    expect(open).toEqual([expect.objectContaining({ part: 'Upper half', counts: 'stitches' })]);
    for (const { before: then, after } of open) expect(Math.min(then!, after!)).toBeGreaterThan(0);
  });

  it('calls the part new that was split off at a closed end', () => {
    const ball = shapeOf('ball');
    const split = addNode(ball, 1, 0.5);
    const changes = between(ball, resizeNode(split, 2, 200))!;
    const ends = split.segments.map(({ name }, i) => name ?? `Part ${i + 1}`).slice(1);
    const added = ends.find((name) => name !== 'Upper half');
    expect(changes.filter(({ before: then }) => then === null)).toEqual([
      expect.objectContaining({ part: added, after: expect.any(Number) }),
    ]);
    expect(changes.filter(({ after }) => after === null)).toEqual([]);
  });

  it('keeps parts apart where one was removed and another was added', () => {
    const wall = names.indexOf('Wall');
    const changes = between(hat, addPart(removePart(hat, wall)))!;
    expect(changes.filter(({ after }) => after === null).map(({ part }) => part)).toEqual(['Wall']);
    expect(changes.filter(({ before: then }) => then === null)).toHaveLength(1);
    expect(changes.map(({ part }) => part)).not.toContain('Brim');
  });

  it('leaves the part alone that another is added after', () => {
    for (const one of [shape, hat, shapeOf('basket'), shapeOf('round-hat')]) {
      const changes = between(one, addPart(one))!;
      expect(changes.map(({ before: then }) => then)).toEqual([null]);
    }
  });

  it('names no parts where it is not certain which is which', () => {
    const crown = names.indexOf('Crown');
    const wide = renamed(hat, crown, 'Wide crown');
    expect(between(hat, resizeNode(wide, crown + 1, 526))).toBeNull();
    const last = renamed(hat, brim, 'Wide brim');
    expect(between(hat, addPart(last))).toBeNull();
    const twice = renamed(hat, crown, 'Brim');
    expect(between(twice, addPart(resizeNode(twice, crown + 1, 526)))).toBeNull();
  });

  it('knows a part again that only got another name', () => {
    const last = renamed(hat, brim, 'Wide brim');
    expect(between(hat, last)).toEqual([]);
  });
});

describe('a followed plan by the names of now', () => {
  const starting = STARTING_SHAPES.find(({ id }) => id === 'mushroom-hat')!.content;
  const hat = WALLED_HAT;
  const at = (name: string) => hat.segments.findIndex((segment) => segment.name === name);
  const drawn = (next: Shape): ProjectContent => ({
    ...starting,
    design: { ...starting.design, shape: next },
  });
  const content = drawn(hat);
  const worked = (one: ProjectContent) => workOut(one).pattern!;
  /** The headings of the pattern that is followed, and what a change does to it. */
  const followedWith = (next: Shape) => {
    const named = withNamesOf({ content }, drawn(next));
    const old = { shape: named.design.shape, pattern: worked(named) };
    return {
      headings: old.pattern.sections.map(({ name }) => name),
      changes: changesByPart(old, { shape: next, pattern: worked(drawn(next)) }),
    };
  };
  const headings = worked(content).sections.map(({ name }) => name);

  it('has a new name where a part only got another one', () => {
    const next = renamed(hat, at('Brim'), 'Wide brim');
    expect(followedWith(next)).toEqual({
      headings: headings.map((name) => (name === 'Brim' ? 'Wide brim' : name)),
      changes: [],
    });
  });

  it('keeps its own where a part was removed and another was added', () => {
    const { headings: own, changes } = followedWith(addPart(removePart(hat, at('Wall'))));
    expect(own).toEqual(headings);
    expect(changes?.filter(({ before }) => before === null)).toHaveLength(1);
    expect(changes?.filter(({ after }) => after === null)).toEqual([
      expect.objectContaining({ part: 'Wall' }),
    ]);
    expect(changes?.map(({ part }) => part)).not.toContain('Brim');
  });

  it('keeps its own where another part came in the place of one', () => {
    const next = followedWith(addPart(removePart(hat, at('Brim'))));
    expect(next).toEqual({ headings, changes: null });
  });
});
