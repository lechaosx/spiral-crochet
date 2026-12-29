export const show = (value: number, digits = 2) => Number(value.toFixed(digits));

export function print<T>(
  title: string,
  items: readonly T[],
  name: (item: T) => string,
  row: (item: T) => object,
) {
  console.log(`\n${title}`);
  console.table(Object.fromEntries(items.map((item) => [name(item), row(item)])));
}

/** Normally distributed numbers that are the same on every run. */
export function noise(seed: number): () => number {
  let state = seed;
  const uniform = () => {
    // Mulberry32.
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
}
