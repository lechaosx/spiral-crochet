/** What each instruction does to the live edge, stated independently of the generator. */
const EFFECT: Readonly<Record<string, readonly [consumed: number, produced: number]>> = {
  PLAIN: [1, 1],
  INC: [1, 2],
  DEC: [2, 1],
};

export interface Replay {
  /** The stitches each stitch is worked into. */
  readonly parents: readonly (readonly number[])[];
  /** Stitches consumed and left live after every instruction. */
  readonly consumed: readonly number[];
  readonly live: readonly number[];
  /**
   * By boundary between stitches, boundary `i` being in front of stitch `i`: the boundary right
   * above it. Fractional in the middle of two stitches worked together.
   */
  readonly above: readonly number[];
}

/** An instruction, or what it does to the live edge where that is not fixed. */
export type Step = string | readonly [consumed: number, produced: number];

/** Works a pattern stitch by stitch with a queue of live stitches. */
export function replay(ringStitches: number, codes: readonly Step[]): Replay {
  const parents: number[][] = Array.from({ length: ringStitches }, () => []);
  const consumed: number[] = [];
  const live: number[] = [];
  const above = [ringStitches];
  let head = 0;
  codes.forEach((code, step) => {
    const [consumes, produces] = typeof code === 'string' ? EFFECT[code] : code;
    if (head + consumes > parents.length) throw new Error(`no stitch left to work into at ${step}`);
    const into = Array.from({ length: consumes }, (_, i) => head + i);
    for (let i = 1; i <= consumes; i++) above.push(parents.length + (produces * i) / consumes);
    for (let i = 0; i < produces; i++) parents.push(into);
    head += consumes;
    consumed.push(head);
    live.push(parents.length - head);
  });
  return { parents, consumed, live, above };
}

const interpolate = (values: readonly number[], at: number): number => {
  const i = Math.min(Math.floor(at), values.length - 2);
  return values[i] + (values[i + 1] - values[i]) * (at - i);
};

/**
 * The boundaries that a fabric column passes on its way up from a boundary of the ring, one row at
 * a time.
 */
export function columnFrom({ above }: Replay, boundary: number): number[] {
  const column = [boundary];
  while (column[column.length - 1] <= above.length - 1) {
    column.push(interpolate(above, column[column.length - 1]));
  }
  return column;
}

/** The boundary below each boundary, for all those past the ring. */
export function boundariesBelow({ above }: Replay, produced: number): number[] {
  const below: number[] = [];
  let i = 0;
  for (let boundary = Math.ceil(above[0]); boundary <= produced; boundary++) {
    while (i < above.length - 2 && above[i + 1] < boundary) i++;
    below[boundary] = i + (boundary - above[i]) / (above[i + 1] - above[i]);
  }
  return below;
}

/** Rows below every boundary, counted down its own column to the ring. */
export function rowsBelow(worked: Replay, ringStitches: number): number[] {
  const rows = Array.from({ length: ringStitches + 1 }, (_, i) => i / ringStitches);
  boundariesBelow(worked, worked.parents.length).forEach((below, boundary) => {
    rows[boundary] = interpolate(rows, below) + 1;
  });
  return rows;
}
