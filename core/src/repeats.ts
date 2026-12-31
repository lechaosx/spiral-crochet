/** Something out of a sequence, or a part of it that comes several times in a row. */
export type Folded<T> = { readonly item: T } | Repeat<T>;

export interface Repeat<T> {
  readonly body: readonly Folded<T>[];
  readonly times: number;
}

/** Items in the longest part that is looked for. Longer ones are hard to follow. */
const LONGEST_BODY = 12;

/**
 * Writes a sequence with as few items as repeats allow, also inside one another. A repeat counts the
 * items of its body once. Items are the same if they are equal.
 *
 * Goes through the sequence from its end, where what follows is known already. What is written first
 * is one item, or several copies of the next few. All copies cost the same, so for every length of a
 * body it is enough to remember which number of copies leaves the cheapest rest.
 */
export function foldRepeats<T>(items: readonly T[]): Folded<T>[] {
  const count = items.length;
  const longest = Math.min(LONGEST_BODY, count >> 1);
  const width = longest + 1;
  /** Cost of the next items from each place, by how many they are. */
  const costs = new Uint8Array(count * width);
  /** Cost of everything from a place on, and the first block that this takes. */
  const best = new Uint32Array(count + 1);
  const ends = new Uint32Array(count);
  const bodies = new Uint8Array(count);
  /** For every length, how many items from the present place on equal those that much further. */
  const same = new Uint32Array(width);
  /** For every length and remainder of the place, the cheapest end of the copies. */
  const cheapest = new Uint32Array(width * width);

  for (let from = count - 1; from >= 0; from--) {
    for (let length = 1; length <= longest; length++) {
      const isSame = from + length < count && items[from] === items[from + length];
      same[length] = isSame ? same[length] + 1 : 0;
    }
    const own = from * width;
    for (let length = 1; length <= Math.min(longest, count - from); length++) {
      let cost = length;
      for (let part = 1; part < length; part++) {
        cost = Math.min(cost, costs[own + part] + costs[own + part * width + length - part]);
        if (length % part === 0 && same[part] >= length - part) {
          cost = Math.min(cost, costs[own + part]);
        }
      }
      costs[own + length] = cost;
    }

    best[from] = best[from + 1] + 1;
    ends[from] = from + 1;
    for (let length = 1; length <= longest; length++) {
      if (same[length] < length) continue;
      const slot = length * width + (from % length);
      const twice = from + 2 * length;
      if (same[length] < 2 * length || best[twice] < best[cheapest[slot]]) cheapest[slot] = twice;
      const cost = costs[own + length] + best[cheapest[slot]];
      if (cost < best[from]) {
        best[from] = cost;
        ends[from] = cheapest[slot];
        bodies[from] = length;
      }
    }
  }

  const folded: Folded<T>[] = [];
  for (let from = 0; from < count; from = ends[from]) {
    const length = bodies[from];
    folded.push(
      length === 0
        ? { item: items[from] }
        : {
            body: foldRepeats(items.slice(from, from + length)),
            times: (ends[from] - from) / length,
          },
    );
  }
  return folded;
}

/** Items that are written, each once however often it is repeated. */
export const countItems = <T>(folded: readonly Folded<T>[]): number =>
  folded.reduce((sum, one) => sum + ('item' in one ? 1 : countItems(one.body)), 0);
