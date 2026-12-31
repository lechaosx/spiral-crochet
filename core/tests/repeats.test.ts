import { expect, it } from 'vitest';
import { type Folded, foldRepeats } from '../src/repeats.ts';

const itemsIn = (folded: readonly Folded<string>[]): number =>
  folded.reduce((sum, one) => sum + ('item' in one ? 1 : itemsIn(one.body)), 0);

/** The fewest items that a text can be written with, found by trying everything. */
function fewestFor(text: string, known: Map<string, number>): number {
  if (text.length < 2) return text.length;
  let fewest = known.get(text) ?? text.length;
  if (known.has(text)) return fewest;
  for (let at = 1; at < text.length; at++) {
    const [head, tail] = [text.slice(0, at), text.slice(at)];
    fewest = Math.min(fewest, fewestFor(head, known) + fewestFor(tail, known));
    if (head.repeat(text.length / at) === text) fewest = Math.min(fewest, fewestFor(head, known));
  }
  known.set(text, fewest);
  return fewest;
}

it('writes every sequence with as few items as it can, repeats within repeats included', () => {
  const known = new Map<string, number>();
  for (let length = 1; length <= 10; length++) {
    for (let i = 0; i < 2 ** length; i++) {
      const text = i.toString(2).padStart(length, '0');
      expect(itemsIn(foldRepeats([...text])), text).toBe(fewestFor(text, known));
    }
  }
});
