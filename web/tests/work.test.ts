import type { Worked } from '@spiral-crochet/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type Step, stepsIn } from '../src/crochet/steps.ts';
import { workOut } from '../src/pattern/summary.ts';
import { readProjectFile, writeProjectFile } from '../src/projects/file.ts';
import type { Creation, ProjectContent } from '../src/projects/project.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import {
  begin,
  followed,
  goBack,
  goTo,
  isSameObject,
  movesIn,
  movesMade,
  partsBegun,
  take,
  type Work,
} from '../src/projects/work.ts';
import {
  addPart,
  canAddPart,
  removePart,
  resizeNode,
  setOffset,
  spaceNodes,
  withPartsOf,
} from '../src/shape/edits.ts';
import type { Preferences } from '../src/ui/preferences.ts';

const contentOf = (id: string): ProjectContent =>
  STARTING_SHAPES.find((shape) => shape.id === id)!.content;

const scaled = (content: ProjectContent, by: number): ProjectContent => {
  const { shape } = content.design;
  const [first] = shape.segments;
  const small = { ...first, placement: { ...first.placement, mm: first.placement.mm * by } };
  const segments = [small, ...shape.segments.slice(1)];
  return { ...content, design: { ...content.design, shape: { ...shape, segments } } };
};
const LINEN = { name: 'Linen stitch', abbreviation: 'LS' };
/** A cone of some 200 stitches. */
const cone = scaled(contentOf('cone'), 0.3);

const codes = ({ steps }: Worked) =>
  steps.flatMap(({ code, times }) => Array<string>(times).fill(code));
/** What is to be followed for an object, of which so many moves stay. */
const planFor = (content: ProjectContent, work: Work, locked = movesMade(work)) =>
  workOut({ ...content, work: { plans: work.plans, locked } }).plan;
const begunWith = (content: ProjectContent) => begin({ content, ...workOut(content).plan! });
const changed = (content: ProjectContent, work: Work, locked = movesMade(work)) =>
  take(work, { content, ...planFor(content, work, locked)! }, locked);
const wider = (content: ProjectContent, mm: number): ProjectContent => {
  const { shape } = content.design;
  const last = shape.segments.length;
  return {
    ...content,
    design: { ...content.design, shape: resizeNode(shape, last, mm) },
  };
};
const reopened = (creation: Creation) => {
  const read = readProjectFile(writeProjectFile(creation));
  if (!read.ok) throw new Error(read.reason);
  return read;
};

describe('a pattern that is begun', () => {
  it('is the one that was shown', () => {
    for (const { content } of STARTING_SHAPES) {
      const { pattern, plan } = workOut(content);
      const work = begin({ content, ...plan! });
      expect(movesMade(work)).toBe(0);
      const again = workOut({ ...content, work: { ...work, locked: 0 } });
      expect(again.pattern).toEqual(pattern);
      expect(again.plan).toEqual(plan);
    }
  });

  it('survives an export and import bit for bit, though none would be made like it now', () => {
    const { plan } = workOut(cone);
    const steps = [
      { code: 'PLAIN', times: 11 },
      { code: 'INC', times: 1 },
      { code: 'PLAIN', times: 170 },
    ];
    const record = { ...plan!.record, ringStitches: 5, steps };
    const work: Work = {
      plans: [{ content: cone, record, starts: [], kept: null }],
      places: [0, 3, 9],
      held: { from: 9, until: 12 },
    };
    const read = reopened({ ...cone, work });
    expect(read).toEqual({ ok: true, content: cone, work });
    const { plan: kept, pattern } = workOut({ ...read.content, work: { ...work, locked: 12 } });
    expect(kept?.record).toEqual(record);
    expect(pattern?.stitches).toBe(5 + 11 + 2 + 170);
  });

  it.each([
    [
      'a stitch that is not known',
      (work: Work) => ({
        ...work,
        plans: work.plans.map((plan) => ({
          ...plan,
          record: { ...plan.record, steps: [{ code: 'DC', times: 4 }] },
        })),
      }),
    ],
    ['no plan', (work: Work) => ({ ...work, plans: [] })],
    ['a place behind the end', (work: Work) => ({ ...work, places: [0, 1e6] })],
    ['no place', (work: Work) => ({ ...work, places: [] })],
    ['nothing', () => undefined],
  ])('with %s is refused with a reason', (_, damage) => {
    const file = JSON.parse(writeProjectFile({ ...cone, work: begunWith(cone) }));
    file.work = damage(file.work);
    expect(readProjectFile(JSON.stringify(file))).toEqual({
      ok: false,
      reason: expect.stringContaining('damaged'),
    });
  });
});

describe('a change ahead', () => {
  const begun = goTo(begunWith(cone), 60);

  it('is one of the shape, the size of a stitch, the way to work or where it begins', () => {
    const { design } = cone;
    const { gauge, generation } = design;
    const named = { ...design, name: 'Hat', generation: { ...generation, stitch: LINEN } };
    expect(isSameObject(cone, { ...cone, design: named })).toBe(true);
    for (const other of [
      wider(cone, 400),
      { ...cone, design: { ...design, gauge: { ...gauge, stitchWidth: gauge.stitchWidth + 1 } } },
      {
        ...cone,
        design: { ...design, generation: { ...generation, method: 'even-rounds' as const } },
      },
      { ...cone, startsAt: cone.startsAt === 'top' ? ('bottom' as const) : ('top' as const) },
    ]) {
      expect(isSameObject(cone, other)).toBe(false);
    }
  });

  it('leaves what is made and the step that is shown, and plans the rest', () => {
    const change = wider(cone, 400);
    const next = changed(change, begun, 75);
    expect(followed(next).kept).toBe(74);
    expect(codes(followed(next).record).slice(0, 74)).toEqual(
      codes(followed(begun).record).slice(0, 74),
    );
    expect(codes(followed(next).record)).not.toEqual(codes(followed(begun).record));
    expect(next).toMatchObject({ places: [0, 60], held: { from: 60, until: 75 } });
    expect(planFor(change, next, 75)?.record).toBe(followed(next).record);
  });

  it('that is undone leads back to the very plan before', () => {
    const { record } = followed(begun);
    // As no version of the app would make it now.
    const steps = [
      { code: 'PLAIN', times: 70 },
      { code: 'INC', times: 3 },
      { code: 'PLAIN', times: 90 },
    ];
    const own: Work = { ...begun, plans: [{ ...followed(begun), record: { ...record, steps } }] };
    const next = changed(wider(cone, 400), own);
    const later = planFor(cone, goTo(next, 100))!;
    expect(later.record.steps).not.toEqual(steps);
    expect(changed(cone, next).plans).toEqual(own.plans);
  });

  it('of names alone leaves the pattern as it is', () => {
    const { design } = cone;
    const segments = design.shape.segments.map((one) => ({ ...one, name: 'Beak' }));
    const renamed = { ...cone, design: { ...design, shape: { ...design.shape, segments } } };
    expect(changed(renamed, begun).plans).toEqual([{ ...followed(begun), content: renamed }]);
  });

  it('cannot be planned for a shape that cannot be crocheted', () => {
    const { design } = cone;
    const flat = spaceNodes(design.shape, 0, 0);
    const nothing = wider({ ...cone, design: { ...design, shape: flat } }, 8 * Math.PI);
    const { plan, pattern } = workOut({ ...nothing, work: { ...begun, locked: 60 } });
    expect(plan).toBeNull();
    // The one that is followed is still to be seen.
    expect(pattern).toEqual(workOut(cone).pattern);
  });

  it('of an object that is mirrored as it is worked keeps its own side', () => {
    const { shape } = cone.design;
    const top = {
      ...cone,
      startsAt: 'bottom' as const,
      design: { ...cone.design, shape: setOffset(shape, 1, { x: 12, y: 7 }) },
    };
    const work = { ...begunWith(top), locked: 60 };
    const before = workOut({ ...top, work }).pattern!;
    const after = workOut({ ...wider(top, 330), work }).pattern!;
    const near = after.object.places.slice(0, 3 * 40);
    before.object.places.slice(0, 3 * 40).forEach((mm, i) => {
      expect(Math.abs(mm - near[i])).toBeLessThan(3);
    });
  });
});

it('goes back the way that it came, and at last to where nothing is begun', () => {
  const begun = goTo(goTo(begunWith(cone), 80), 20);
  expect(movesMade(begun)).toBe(20);
  expect(goTo(begun, 20)).toBe(begun);
  const before = goBack(begun)!;
  expect(movesMade(before)).toBe(80);
  expect(movesMade(goBack(before)!)).toBe(0);
  expect(goBack(goBack(before)!)).toBeNull();
});

it('tells which parts of the object are begun', () => {
  const content = contentOf('vase');
  const work = begunWith(content);
  const plan = followed(work);
  const [second] = plan.starts;
  expect([0, 1, second + 1, second + 2].map((moves) => partsBegun(plan, moves))).toEqual([
    ...[0, 1, 1, 2],
  ]);
  expect(partsBegun(plan, movesIn(plan.record))).toBe(content.design.shape.segments.length);
});

/** An object of so many stitches at most a few hundred, by larger ones. */
const inLargeStitches = (content: ProjectContent, by: number): ProjectContent => {
  const { gauge } = content.design;
  const large = { ...gauge, stitchWidth: by * gauge.stitchWidth, rowHeight: by * gauge.rowHeight };
  return { ...content, design: { ...content.design, gauge: large } };
};

const withShape = (content: ProjectContent, shape: ProjectContent['design']['shape']) => ({
  ...content,
  design: { ...content.design, shape },
});

const shownIn = (work: Work, size: Preferences['step']): Step | undefined =>
  stepsIn(work, size).find(({ first }) => first === movesMade(work));
const endOf = (step: Step) => step.first + step.moves;

it('keeps the step that is shown in one where a part begins in it now', () => {
  const hat = contentOf('round-hat');
  const begun = begunWith(hat);
  const shown = stepsIn(begun, '50').at(-3)!;
  const work = goTo(begun, shown.first);
  const added = withShape(hat, addPart(hat.design.shape));
  const next = changed(added, work, endOf(shown));
  expect({ ...shownIn(next, '50'), piece: null }).toEqual({ ...shown, piece: null });
  const [start] = followed(next).starts.slice(-1);
  expect(start).toBeGreaterThan(shown.first);
});

it('keeps several runs that are repeated in one step, though they are not repeated any more', () => {
  const hat = contentOf('mushroom-hat');
  const begun = begunWith(hat);
  const shown = stepsIn(begun, '50').find(
    ({ instruction }) => instruction.kind === 'work' && instruction.phrases.length > 2,
  )!;
  const work = goTo(begun, shown.first);
  const { generation } = hat.design;
  const method = 'even-rounds' as const;
  const even = { ...hat, design: { ...hat.design, generation: { ...generation, method } } };
  const next = changed(even, work, endOf(shown));
  expect({ ...shownIn(next, '50'), piece: null }).toEqual({ ...shown, piece: null });
});

it('leaves a part open that comes after what is made, and takes it away again', () => {
  const hat = contentOf('round-hat');
  const begun = begunWith(hat);
  const shown = stepsIn(begun, '50').at(-3)!;
  const added = withShape(hat, addPart(hat.design.shape));
  const next = changed(added, goTo(begun, shown.first), endOf(shown));
  expect(partsBegun(followed(next), endOf(shown))).toBe(2);
  expect(changed(hat, next, endOf(shown)).plans).toEqual(begun.plans);
  // All of the step is in the part that was there.
  const { pattern } = workOut({ ...added, work: { plans: next.plans, locked: endOf(shown) } });
  const counts = pattern!.sections.map(({ count }) => count);
  expect(counts[0] + counts[1]).toBe(shown.stitch + shown.stitches);
  const further = goTo(next, endOf(shown) + 1);
  expect(partsBegun(followed(further), movesMade(further))).toBe(3);
});

it('works whole rounds again after going back, however it was cut before', () => {
  let work = begunWith(contentOf('ball'));
  for (let i = 0; i < 45; i++) work = goTo(work, endOf(shownIn(work, '10')!));
  const sixth = stepsIn(begunWith(contentOf('ball')), 'round')[5];
  work = goTo(work, sixth.first);
  expect(shownIn(work, 'round')).toEqual(sixth);
  // What was done before it went back is no end of a step later on either.
  work = goTo(work, endOf(sixth));
  expect(stepsIn(work, 'round').find(({ first }) => first === sixth.first)).toEqual(sixth);
});

it('never changes what is made nor the step that is shown, whatever is done in whatever order', async () => {
  const share = fc.double({ min: 0, max: 1, noNaN: true });
  const plain = <K extends string>(kind: K) => fc.constant({ kind });
  const action = fc.oneof(
    { weight: 6, arbitrary: plain('done') },
    { weight: 3, arbitrary: plain('back') },
    {
      weight: 4,
      arbitrary: fc.record({
        kind: fc.constant('jump' as const),
        // Parts are added and removed behind the last ones, where the work seldom gets otherwise.
        share: fc.oneof(share, fc.double({ min: 0.8, max: 1, noNaN: true })),
      }),
    },
    {
      weight: 2,
      arbitrary: fc.record({
        kind: fc.constant('resize' as const),
        share,
        mm: fc.integer({ min: 60, max: 500 }),
      }),
    },
    { weight: 2, arbitrary: plain('add') },
    { weight: 2, arbitrary: plain('remove') },
    { weight: 1, arbitrary: plain('gauge') },
    { weight: 1, arbitrary: plain('method') },
    { weight: 2, arbitrary: plain('undo') },
    {
      weight: 2,
      arbitrary: fc.record({
        kind: fc.constant('size' as const),
        size: fc.constantFrom('10' as const, '20' as const, '50' as const, 'round' as const),
      }),
    },
    { weight: 1, arbitrary: plain('reopen') },
  );
  type Action = typeof action extends fc.Arbitrary<infer T> ? T : never;
  const changeOf = (content: ProjectContent, one: Action): ProjectContent | null => {
    const { shape, gauge, generation } = content.design;
    const count = shape.segments.length;
    switch (one.kind) {
      case 'resize':
        return withShape(
          content,
          resizeNode(shape, 1 + Math.floor(one.share * (count - 1)), one.mm),
        );
      case 'add':
        return canAddPart(shape) && count < 5 ? withShape(content, addPart(shape)) : content;
      case 'remove':
        return count > 1 ? withShape(content, removePart(shape, count - 1)) : content;
      case 'gauge': {
        const other = { ...gauge, stitchWidth: gauge.stitchWidth > 12 ? 11 : 14 };
        return { ...content, design: { ...content.design, gauge: other } };
      }
      case 'method': {
        const method = generation.method === 'spiral' ? 'even-rounds' : 'spiral';
        return { ...content, design: { ...content.design, generation: { ...generation, method } } };
      }
      default:
        return null;
    }
  };
  const objects = ['round-hat', 'vase', 'mushroom-hat'].map((id) =>
    inLargeStitches(contentOf(id), 2.5),
  );
  await fc.assert(
    fc.property(
      fc.constantFrom(...objects),
      fc.constantFrom<Preferences['step']>('10', '20', '50', 'round'),
      fc.array(action, { minLength: 5, maxLength: 30 }),
      (object, first, actions) => {
        const drawn: ProjectContent[] = [object];
        let work = begunWith(object);
        let size = first;
        for (const one of actions) {
          const before = work;
          const step = shownIn(work, size);
          const made = movesMade(work);
          const all = movesIn(followed(work).record);
          // There is always a step that begins where the work is, unless all is made.
          if (step === undefined) expect(made).toBe(all);
          const locked = step ? endOf(step) : made;
          const content = drawn[drawn.length - 1];
          const next = one.kind === 'undo' ? (drawn.at(-2) ?? content) : changeOf(content, one);
          if (one.kind === 'done') work = goTo(work, locked);
          else if (one.kind === 'back') work = goBack(work) ?? work;
          else if (one.kind === 'jump') {
            const steps = stepsIn(work, size);
            work = goTo(work, steps[Math.floor(one.share * (steps.length - 1))].first);
          } else if (one.kind === 'size') size = one.size;
          else if (one.kind === 'reopen') {
            expect(reopened({ ...content, work })).toEqual({ ok: true, content, work });
          } else if (next !== null && next !== content && locked < all) {
            // Of a piece whose last step is shown there is nothing left to change.
            const { shape } = followed(work).content.design;
            const kept = withPartsOf(shape, next.design.shape, partsBegun(followed(work), locked));
            const wanted = kept && withShape(next, kept);
            if (wanted === null || planFor(wanted, work, locked) === null) continue;
            if (one.kind === 'undo') drawn.pop();
            else drawn.push(wanted);
            drawn[drawn.length - 1] = wanted;
            const begun = partsBegun(followed(work), locked);
            work = changed(wanted, work, locked);
            expect(partsBegun(followed(work), locked)).toBe(begun);
            expect(movesMade(work)).toBe(made);
            // The run that it is a piece of can go on for longer or shorter.
            expect({ ...shownIn(work, size), piece: null, round: null }).toEqual({
              ...{ ...step, piece: null, round: null },
            });
            const [own, earlier] = [work, before].map((of) => codes(followed(of).record));
            expect(own.slice(0, Math.max(0, locked - 1))).toEqual(
              earlier.slice(0, Math.max(0, locked - 1)),
            );
          }
          // Each plan has the stitches that it took over from the one before.
          work.plans.slice(1).forEach((plan, i) => {
            const [own, earlier] = [codes(plan.record), codes(work.plans[i].record)];
            expect(own.slice(0, plan.kept!)).toEqual(earlier.slice(0, plan.kept!));
          });
        }
      },
    ),
    { numRuns: 100, seed: 5 },
  );
}, 60_000);
