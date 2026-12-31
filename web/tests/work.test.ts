import type { Worked } from '@spiral-crochet/core';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { placeAfter, stepsOf } from '../src/crochet/steps.ts';
import { type Asked, type Offer, patternOf } from '../src/pattern/rest.ts';
import { workOut } from '../src/pattern/summary.ts';
import { readProjectFile, writeProjectFile } from '../src/projects/file.ts';
import type { Creation, ProjectContent } from '../src/projects/project.ts';
import { STARTING_SHAPES } from '../src/projects/starting-shapes.ts';
import {
  followed,
  goOn,
  hasSameParts,
  isSameObject,
  jumpTo,
  movesIn,
  operationsMade,
  take,
  takeBack,
  type Work,
  withNamesOf,
} from '../src/projects/work.ts';
import { resizeNode, setOffset, spaceNodes } from '../src/shape/edits.ts';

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
  steps.flatMap((step) =>
    'times' in step ? Array<string>(step.times).fill(step.code) : [`${step.liveStitches}`],
  );
const offerFor = (content: ProjectContent, work: Work | null, counted: number | null = null) => {
  const asked: Asked = { ...content, work: work && { ...work, counted } };
  return patternOf(asked).offer;
};
const taken = (content: ProjectContent, work: Work | null, counted: number | null = null) => {
  const offer = offerFor(content, work, counted)!;
  return take(work, { content, record: offer.record, kept: offer.kept }, offer.made);
};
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

describe('an accepted pattern', () => {
  it('is the one that was shown', () => {
    for (const { content } of STARTING_SHAPES) {
      const { offer, pattern } = workOut(content);
      const work = take(null, { content, record: offer!.record, kept: null }, offer!.made);
      expect(work.made).toBe(0);
      const again = workOut({ ...content, work: { ...work, counted: null } });
      expect(again.pattern).toEqual(pattern);
      expect(again.offer?.isOther).toBe(false);
    }
  });

  it('survives an export and import bit for bit, though none would be made like it now', () => {
    const offer = offerFor(cone, null)!;
    const steps = [
      { code: 'PLAIN', times: 11 },
      { code: 'INC', times: 1 },
      { liveStitches: 8 },
      { code: 'PLAIN', times: 170 },
    ];
    const record = { ...offer.record, ringStitches: 5, steps };
    const work: Work = {
      plans: [{ content: cone, record, kept: null }],
      made: 9,
      jump: { from: 3, to: 9 },
    };
    const read = reopened({ ...cone, work });
    expect(read).toEqual({ ok: true, content: cone, work });
    const { offer: kept, pattern } = workOut({ ...read.content, work: { ...work, counted: null } });
    expect(kept).toEqual({ record, kept: null, made: 9, isOther: false });
    expect(pattern?.stitches).toBe(5 + 11 + 2 + 2 + 170);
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
    ['a place behind the end', (work: Work) => ({ ...work, made: 1e6 })],
    ['nothing', () => undefined],
  ])('with %s is refused with a reason', (_, damage) => {
    const file = JSON.parse(writeProjectFile({ ...cone, work: taken(cone, null) }));
    file.work = damage(file.work);
    expect(readProjectFile(JSON.stringify(file))).toEqual({
      ok: false,
      reason: expect.stringContaining('crocheted stitches'),
    });
  });
});

describe('a change ahead', () => {
  const begun = goOn(taken(cone, null), 60);

  it('is one of the shape, the size of a stitch, the way to work or where it begins', () => {
    const { design } = cone;
    const { gauge, generation } = design;
    const named = { ...design, name: 'Hat', generation: { ...generation, stitch: LINEN } };
    expect(isSameObject(cone, { ...cone, design: named })).toBe(true);
    for (const other of [
      wider(cone, 400),
      { ...cone, design: { ...design, gauge: { ...gauge, stitchWidth: gauge.stitchWidth + 1 } } },
      { ...cone, design: { ...design, generation: { ...generation, ridgeAvoidance: 0.123 } } },
      { ...cone, startsAt: cone.startsAt === 'top' ? ('bottom' as const) : ('top' as const) },
    ]) {
      expect(isSameObject(cone, other)).toBe(false);
    }
  });

  it('is none once every stitch is made', () => {
    const { record } = followed(begun);
    for (const made of [movesIn(record) - 1, movesIn(record)]) {
      const offer = offerFor(wider(cone, 400), goOn(begun, made));
      expect(offer).toEqual({ record, kept: null, made, isOther: false });
    }
  });

  it('is another plan for the rest', () => {
    const change = wider(cone, 400);
    const offer = offerFor(change, begun)!;
    expect(offer).toMatchObject({ kept: 59, made: 60, isOther: true });
    expect(codes(offer.record).slice(0, 59)).toEqual(codes(followed(begun).record).slice(0, 59));
    const next = taken(change, begun);
    expect(next.plans).toHaveLength(2);
    expect(offerFor(change, next)?.isOther).toBe(false);
  });

  it('that is undone leads back to the very plan before', () => {
    const strange = { ...followed(begun).record };
    // As if an earlier version of the app had made it.
    const steps = [
      { code: 'PLAIN', times: 70 },
      { code: 'INC', times: 3 },
      ...[{ code: 'PLAIN', times: 90 }],
    ];
    const own: Work = { ...begun, plans: [{ ...followed(begun), record: { ...strange, steps } }] };
    const next = taken(wider(cone, 400), own);
    const back = offerFor(cone, goOn(next, 65))!;
    expect(back.record.steps).not.toEqual(steps);
    const straight = offerFor(cone, next)!;
    expect(straight.record.steps).toEqual(steps);
    expect(straight.kept).toBeNull();
    expect(taken(cone, next).plans).toEqual(own.plans);
  });

  it('of names alone is no other plan', () => {
    const { design } = cone;
    const segments = design.shape.segments.map((one) => ({ ...one, name: 'Beak' }));
    const renamed = { ...cone, design: { ...design, shape: { ...design.shape, segments } } };
    expect(offerFor(renamed, begun)?.isOther).toBe(false);
    expect(withNamesOf(followed(begun), renamed)).toEqual(renamed);
  });

  it('that changes nothing of what is worked is no other plan', () => {
    const nudged = wider(cone, 100 * Math.PI + 1e-7);
    expect(offerFor(nudged, begun)?.isOther).toBe(false);
  });

  it('before anything is begun makes the pattern anew', () => {
    const accepted = taken(cone, null);
    const change = wider(cone, 400);
    const { record: fresh } = offerFor(change, null)!;
    expect(offerFor(change, accepted)).toEqual({
      record: fresh,
      kept: null,
      made: 0,
      isOther: true,
    });
    expect(taken(change, accepted).plans).toHaveLength(1);
  });

  it('cannot be planned for a shape that cannot be crocheted', () => {
    const { design } = cone;
    const flat = spaceNodes(design.shape, 0, 0);
    const nothing = wider({ ...cone, design: { ...design, shape: flat } }, 8 * Math.PI);
    expect(offerFor(nothing, begun)).toBeNull();
  });

  it('of an object that is mirrored as it is worked keeps its own side', () => {
    const { shape } = cone.design;
    const top = {
      ...cone,
      startsAt: 'bottom' as const,
      design: { ...cone.design, shape: setOffset(shape, 1, { x: 12, y: 7 }) },
    };
    const work = goOn(taken(top, null), 60);
    const before = workOut({ ...top, work: { ...work, counted: null } }).pattern!;
    const after = workOut({ ...wider(top, 330), work: { ...work, counted: null } }).pattern!;
    const near = after.object.places.slice(0, 3 * 40);
    before.object.places.slice(0, 3 * 40).forEach((mm, i) => {
      expect(Math.abs(mm - near[i])).toBeLessThan(3);
    });
  });
});

it('locks what is drawn of the parts that are begun, and nothing after them', () => {
  const { shape } = contentOf('vase').design;
  const last = shape.segments.length;
  const isLocked = (next: typeof shape, parts: number) => !hasSameParts(shape, next, parts);
  expect(isLocked(resizeNode(shape, last, 300), last - 1)).toBe(false);
  expect(isLocked(resizeNode(shape, last, 300), last)).toBe(true);
  expect(isLocked(resizeNode(shape, 0, 20), 1)).toBe(true);
  expect(isLocked(resizeNode(shape, 0, 20), 0)).toBe(false);
  expect(isLocked(spaceNodes(shape, 1, 90), 1)).toBe(false);
  expect(isLocked(spaceNodes(shape, 1, 90), 2)).toBe(true);
});

describe('a count of the live stitches', () => {
  const begun = goOn(taken(cone, null), 80);
  const live = (work: Work) => {
    const steps = stepsOf(followed(work).record, { piece: 1, hasRounds: false, starts: [] });
    return placeAfter(steps, work.made).around;
  };

  it('that agrees changes nothing', () => {
    expect(offerFor(cone, begun, live(begun))).toMatchObject({ isOther: false, made: 80 });
  });

  it('that does not is kept in the pattern, and can be corrected or taken back', () => {
    const counted = taken(cone, begun, live(begun) - 2);
    expect(counted.made).toBe(81);
    expect(codes(followed(counted).record)[79]).toBe(`${live(begun) - 2}`);
    expect(takeBack(counted, 5)).toEqual(begun);
    const corrected = taken(cone, counted, live(begun) + 1);
    expect(codes(followed(corrected).record).slice(79, 81)).toEqual([
      `${live(begun) + 1}`,
      expect.not.stringMatching(/^\d/),
    ]);
    expect(taken(cone, counted, live(begun))).toEqual(begun);
  });
});

it('takes back a place that was set by hand, and then step by step', () => {
  const begun = goOn(taken(cone, null), 80);
  const away = jumpTo(begun, 20);
  expect(away.made).toBe(20);
  expect(takeBack(away, 15).made).toBe(80);
  expect(takeBack(goOn(away, 26), 20).made).toBe(20);
  expect(jumpTo(begun, 80)).toBe(begun);
});

it('never changes a stitch that is worked, whatever is done in whatever order', async () => {
  const part = fc.double({ min: 0, max: 1, noNaN: true });
  const action = fc.oneof(
    { weight: 6, arbitrary: fc.constant({ kind: 'done' } as const) },
    { weight: 3, arbitrary: fc.constant({ kind: 'back' } as const) },
    { weight: 2, arbitrary: fc.record({ kind: fc.constant('jump' as const), part }) },
    {
      weight: 2,
      arbitrary: fc.record({
        kind: fc.constant('edit' as const),
        mm: fc.integer({ min: 60, max: 500 }),
      }),
    },
    { weight: 1, arbitrary: fc.constant({ kind: 'rounds' } as const) },
    { weight: 1, arbitrary: fc.constant({ kind: 'undo' } as const) },
    { weight: 2, arbitrary: fc.constant({ kind: 'take' } as const) },
    {
      weight: 1,
      arbitrary: fc.record({
        kind: fc.constant('count' as const),
        off: fc.integer({ min: -3, max: 4 }),
      }),
    },
    { weight: 1, arbitrary: fc.constant({ kind: 'reopen' } as const) },
  );
  const worked = (work: Work) => codes(followed(work).record).slice(0, operationsMade(work));
  await fc.assert(
    fc.property(fc.array(action, { minLength: 5, maxLength: 30 }), (actions) => {
      const drawn = [cone];
      let work = taken(cone, null);
      for (const one of actions) {
        const content = drawn[drawn.length - 1];
        const before = work;
        const { record } = followed(work);
        const steps = stepsOf(record, { piece: 7, hasRounds: false, starts: [] });
        const { index, within } = placeAfter(steps, work.made);
        if (one.kind === 'done' && index < steps.length) {
          work = goOn(work, steps[index].first + steps[index].moves);
        } else if (one.kind === 'back') {
          const from = within > 0 ? steps[index].first : (steps[index - 1]?.first ?? 0);
          work = takeBack(work, from);
        } else if (one.kind === 'jump') {
          work = jumpTo(work, Math.round(one.part * movesIn(record)));
        } else if (one.kind === 'edit') {
          drawn.push(wider(content, one.mm));
        } else if (one.kind === 'rounds') {
          const { design } = content;
          const method = design.generation.method === 'spiral' ? 'even-rounds' : 'spiral';
          drawn.push({
            ...content,
            design: { ...design, generation: { ...design.generation, method } },
          });
        } else if (one.kind === 'undo' && drawn.length > 1) {
          drawn.pop();
        } else if (one.kind === 'reopen') {
          const read = reopened({ ...content, work });
          expect(read).toEqual({ ok: true, content, work });
        } else if (one.kind === 'take' || one.kind === 'count') {
          const { around } = placeAfter(steps, work.made);
          const counted = one.kind === 'count' ? Math.max(3, around + one.off) : null;
          const offer: Offer | null = offerFor(content, work, work.made === 0 ? null : counted);
          if (offer === null) continue;
          work = take(work, { content, record: offer.record, kept: offer.kept }, offer.made);
          const kept = Math.min(worked(before).length, worked(work).length);
          // A count that is corrected replaces the one before.
          const isCount = (code: string | undefined) => /^\d/.test(code ?? '');
          const same =
            kept - +(isCount(worked(before)[kept - 1]) || isCount(worked(work)[kept - 1]));
          expect(same).toBeGreaterThanOrEqual(worked(before).length - 1);
          expect(worked(work).slice(0, same)).toEqual(worked(before).slice(0, same));
        }
        if (one.kind !== 'take' && one.kind !== 'count' && one.kind !== 'back') {
          expect(work.plans).toBe(before.plans);
        }
        // Each plan has the stitches that were made by the one before.
        work.plans.slice(1).forEach((plan, i) => {
          const isCount = /^\d/.test(codes(plan.record)[plan.kept! - 1] ?? '');
          const shared = plan.kept! - +isCount;
          const [own, earlier] = [codes(plan.record), codes(work.plans[i].record)];
          expect(own.slice(0, shared)).toEqual(earlier.slice(0, shared));
        });
      }
    }),
    { numRuns: 60, seed: 5 },
  );
}, 60_000);
