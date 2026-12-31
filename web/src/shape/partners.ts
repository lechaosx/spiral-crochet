import type { Shape } from './nodes.ts';

/**
 * For every part the one that it was before, or null if it is new. Parts are known by their place from
 * either end while they are as they were, and else by a name that no other part has. What is left between
 * two that are known was added if there was nothing before, and removed if there is nothing now.
 * Anything else could be either, and then all of it is null.
 */
export function partnersOf(before: Shape, after: Shape): readonly (number | null)[] | null {
  const [old, next] = [partsOf(before), partsOf(after)];
  const known = next.map(({ name }) => {
    const isOne = [old, next].every((all) => all.filter((one) => one.name === name).length === 1);
    return name !== null && isOne ? old.findIndex((one) => one.name === name) : null;
  });
  const isSame = (i: number, j: number) =>
    next[i]?.name === old[j]?.name && next[i]?.drawn === old[j]?.drawn;
  const least = Math.min(old.length, next.length);
  let first = 0;
  while (first < least && isSame(first, first)) known[first] = first++;
  const more = next.length - old.length;
  for (let i = next.length - 1; i >= first && i - more >= first && isSame(i, i - more); i--) {
    known[i] = i - more;
  }

  let [from, fromOld] = [0, 0];
  for (const [i, partner] of [...known, old.length].entries()) {
    if (partner === null) continue;
    const [now, then] = [next.slice(from, i), old.slice(fromOld, partner)];
    if (partner < fromOld) return null;
    if (now.length > 0 && then.length > 0) {
      const isOnlyRenamed = now.every(({ drawn }, k) => drawn === then[k]?.drawn);
      const isOnlyChanged = now.length === 1 && now[0].name === then[0].name;
      if (now.length !== then.length || !(isOnlyRenamed || isOnlyChanged)) return null;
      now.forEach((_, k) => {
        known[from + k] = fromOld + k;
      });
    }
    [from, fromOld] = [i + 1, partner + 1];
  }
  return known;
}

/** Adding a part after another makes a corner between them, which leaves the other as it was. */
const partsOf = ({ segments }: Shape) =>
  segments.map(({ name, to, ...side }) => ({
    name,
    drawn: JSON.stringify([side, { ...to, join: null }]),
  }));
