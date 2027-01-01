import { expect, it } from 'vitest';
import { KNOWN_STITCHES, readStitchText, stitchText } from '../src/editor/stitch-names.ts';

it.each([
  ['a name that is known', 'Treble Crochet (us)', 'TR', 'treble crochet (US)'],
  ['a name without its country', 'single crochet', 'SC', 'single crochet (US)'],
  ['a British name without its country', 'Half treble crochet', 'HTR', 'half treble crochet (UK)'],
  [
    'a name without its country after another short name',
    'T, half double crochet',
    'T',
    'half double crochet (US)',
  ],
  ['a short name that is known', 'hdc', 'HDC', 'half double crochet (US)'],
  ['both', 'MS, moss stitch', 'MS', 'moss stitch'],
  [
    'another short name for a known stitch',
    'htr, half treble crochet (UK)',
    'htr',
    'half treble crochet (UK)',
  ],
  ['a name with a comma', 'FS, front, then back', 'FS', 'front, then back'],
  ['a name alone', 'moss stitch', 'ST', 'moss stitch'],
  ['a short name alone', 'MS', 'MS', 'MS'],
  ['a short name and nothing after it', 'MS, ', 'MS', 'MS'],
  ['nothing before the comma', ', moss stitch', '', 'moss stitch'],
])('reads %s', (_, text, abbreviation, name) => {
  expect(readStitchText(text)).toEqual({ name, abbreviation });
});

it.each([
  ...KNOWN_STITCHES,
  { name: 'moss stitch', abbreviation: 'ST' },
  { name: 'MS', abbreviation: 'MS' },
])('reads what it has written for $name', (stitch) => {
  expect(readStitchText(stitchText(stitch))).toEqual(stitch);
});
