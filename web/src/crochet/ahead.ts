import { TILES } from '@spiral-crochet/core';
import type { PatternSummary } from '../pattern/summary.ts';

/** What is still to be made from a stitch on. */
export function countAhead({ object }: PatternSummary, from: number) {
  const { kind, operation, count } = object.stitches;
  let [increases, decreases] = [0, 0];
  for (let i = from; i < count; i++) {
    if (kind[i] === TILES.plain || operation[i] === operation[i - 1]) continue;
    if (kind[i] === TILES.increase) increases++;
    else decreases++;
  }
  const rounds = object.rounds.filter((first) => first >= from).length;
  return { stitches: count - from, rounds, increases, decreases };
}
