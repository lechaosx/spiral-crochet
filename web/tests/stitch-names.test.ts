import { describe, expect, it } from 'vitest';
import { renameStitch } from '../src/editor/stitch-names.ts';

describe('naming the stitch', () => {
  const british = { name: 'double crochet (UK)', abbreviation: 'DC' };

  it.each(['treble crochet (US)', 'Treble Crochet (us)'])(
    'fills in what %s is short for',
    (name) => {
      expect(renameStitch(british, name)).toEqual({
        name: 'treble crochet (US)',
        abbreviation: 'TR',
      });
    },
  );

  it('does not keep the short name of another stitch', () => {
    const moss = { name: 'moss stitch', abbreviation: 'ST' };
    expect(renameStitch(british, 'moss stitch')).toEqual(moss);
    expect(renameStitch({ ...british, abbreviation: 'dc' }, 'moss stitch')).toEqual(moss);
  });

  it('keeps a short name that the user has typed', () => {
    const typed = { name: 'moss stitch', abbreviation: 'MS' };
    expect(renameStitch(typed, 'linen stitch')).toEqual({ ...typed, name: 'linen stitch' });
    expect(renameStitch({ ...british, abbreviation: 'MS' }, 'moss stitch')).toEqual(typed);
  });
});
