import { describe, expect, it } from 'vitest';
import earlierHat from '../examples/earlier-hat.json' with { type: 'json' };
import { type MaterialProfile, parseProfile, startingProfile } from '../src/index.ts';

const LABELS = {
  name: 'Cotton',
  yarn: 'Cotton DK',
  hookMm: 5,
  stitch: { name: 'double crochet (US)', abbreviation: 'DC' },
  tension: 'loose',
};

const working = (id: string, change: object = {}) => ({
  id,
  continues: null,
  unravelled: false,
  counts: [{ round: 1, stitches: 6 }],
  measurements: [],
  ...change,
});

const withWorkings = (...workings: object[]) => ({
  ...startingProfile(LABELS),
  pieces: [{ id: 'swatch', isFlat: false, workings, remarks: [] }],
});

describe('a material profile', () => {
  it('is read back as it was saved', () => {
    for (const profile of [startingProfile(LABELS), earlierHat as unknown as MaterialProfile]) {
      expect(parseProfile(JSON.parse(JSON.stringify(profile)))).toEqual({ ok: true, profile });
    }
  });

  const measured = (reading: object) =>
    withWorkings(
      working('a', {
        measurements: [{ quantity: 'thickness', reading, round: null, doubt: null, note: '' }],
      }),
    );
  const at = ['pieces', 0, 'workings'];
  it.each([
    ['an unknown version', { ...startingProfile(LABELS), version: 2 }, ['version']],
    [
      'a range that goes down',
      measured({ kind: 'range', fromMm: 5, toMm: 4, isApproximate: false }),
      [...at, 0, 'measurements', 0, 'reading'],
    ],
    [
      'a working that continues a later one',
      withWorkings(
        working('a', { continues: { working: 'b', round: 1 }, counts: [] }),
        working('b'),
      ),
      [...at, 0, 'continues'],
    ],
    [
      'rounds before the one that is continued',
      withWorkings(working('a'), working('b', { continues: { working: 'a', round: 1 } })),
      [...at, 1, 'counts'],
    ],
    [
      'a ruler without the number of stitches under it',
      withWorkings(
        working('a', {
          measurements: [
            {
              quantity: 'counted-stitches',
              reading: { kind: 'approximate', mm: 100 },
              round: null,
              doubt: null,
              note: '',
            },
          ],
        }),
      ),
      [...at, 0, 'measurements', 0, 'counted'],
    ],
    ['two workings with one id', withWorkings(working('a'), working('a')), [...at, 1, 'id']],
  ])('locates %s', (_, document, path) => {
    const parsed = parseProfile(document);
    expect(parsed.ok || parsed.issues.map((issue) => issue.path)).toEqual([path]);
  });
});
