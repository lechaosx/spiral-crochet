import type { Design } from '../src/design.ts';
import { rowAt, type Surface } from '../src/surface.ts';

/** Spreads the change from one stitch count to the next evenly over a round. */
function workRound(before: number, wanted: number): { codes: string[]; count: number } {
  const change = Math.max(-Math.floor(before / 2), Math.min(before, wanted - before));
  const operation = change > 0 ? 'INC' : 'DEC';
  const consumes = change > 0 ? 1 : 2;
  const shapings = Math.abs(change);
  const plain = before - shapings * consumes;
  const codes: string[] = [];
  for (let i = 0; i < shapings; i++) {
    const until = Math.round((plain * (i + 0.5)) / shapings);
    while (codes.length < until + i) codes.push('PLAIN');
    codes.push(operation);
  }
  while (codes.length < plain + shapings) codes.push('PLAIN');
  return { codes, count: before + change };
}

/**
 * The conventional method: a whole stitch count for every round, taken from the circumference of
 * the shape at the round's finished edge, with the shaping spread evenly over the round.
 */
export function workInRounds(
  surface: Surface,
  { gauge, shape }: Design,
): { ringStitches: number; codes: string[] } {
  const countAt = (row: number) => {
    const { radius, fullness } = rowAt(surface, row * gauge.rowHeight).value;
    return Math.max(3, Math.round((2 * Math.PI * radius * (1 + fullness)) / gauge.stitchWidth));
  };
  const rounds = surface.length / gauge.rowHeight - (shape.end === 'closed' ? 1 : 0);
  const ringStitches = countAt(1);
  const codes: string[] = [];
  let count = ringStitches;
  for (let round = 2; round <= rounds + 1e-9; round++) {
    const next = workRound(count, countAt(round));
    codes.push(...next.codes);
    count = next.count;
  }
  return { ringStitches, codes };
}
