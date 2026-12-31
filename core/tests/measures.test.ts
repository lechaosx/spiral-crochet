import { expect, it } from 'vitest';
import { stackedShare } from '../src/measures.ts';
import type { Pattern } from '../src/pattern.ts';

interface Worked {
  /** Turns of the stitches that it is worked into. */
  readonly into: readonly number[];
  readonly makes: number;
}

/** A pattern with ten stitches around, of which only those given are of interest. */
function patternOf(worked: readonly Worked[]): Pattern {
  const turns = worked.flatMap(({ into }) => into);
  let consumed = 0;
  const operations = worked.map(({ into, makes }) => {
    const firstParent = consumed;
    consumed += into.length;
    return { firstParent, consumes: into.length, produces: makes, live: 10 };
  });
  return { operations, stitches: turns.map((turn) => ({ turn })) } as unknown as Pattern;
}

const plain = (turn: number): Worked => ({ into: [turn], makes: 1 });
const increase = (turn: number): Worked => ({ into: [turn], makes: 2 });
const decrease = (turn: number): Worked => ({ into: [turn - 0.05, turn + 0.05], makes: 1 });
const missed = (turn: number): Worked => ({ into: [turn], makes: 0 });

it.each([
  ['right above', [increase(0.5), plain(1), increase(1.5)], 1 / 2],
  ['nearly a stitch before', [increase(0), increase(0.5), increase(1.42)], 1 / 3],
  ['nearly a stitch after', [increase(0.5), increase(1.58)], 1 / 2],
  ['more than a stitch after', [increase(0.5), increase(1.62)], 0],
  ['with its middle nearly a stitch before', [increase(0.5), decrease(1.42)], 1 / 2],
  ['above one that is itself above another', [2, 3, 4].map((turn) => increase(turn)), 2 / 3],
  ['beside a correction of the count', [increase(0.5), missed(1), increase(1.5)], 1 / 2],
])('counts an increase or decrease %s', (_, worked, share) => {
  expect(stackedShare(patternOf(worked))).toBeCloseTo(share, 9);
});

it('has nothing to say about a pattern without increases or decreases', () => {
  expect(stackedShare(patternOf([plain(0.5), missed(1), plain(1.5)]))).toBeNull();
});
