import type { Design } from '../src/design.ts';
import { fabricPerRadian, followColumn, rowAt, type Surface, tangentsAt } from '../src/surface.ts';
import { boundariesBelow, columnFrom, type Replay, replay, rowsBelow } from './replay.ts';

// Everything here is measured from the instructions and the shape alone. It knows nothing about the
// positions that the generator worked with.

export interface Accuracy {
  /** Difference between the live stitches and those that fit the surface there, in stitches. */
  readonly largest: number;
  readonly rms: number;
}

/** Rows below a boundary, by which its distance from the tip is known; null where that is open. */
type RowsAt = (boundary: number) => number | null;

/**
 * The primary way to locate a row: follow the column above one boundary of the ring, as a stitch
 * marker that is moved up does. It gains a row each time it is passed, and the stitches between two
 * passes share that row evenly.
 */
function byMarker(worked: Replay, ringStitches: number, start: number): RowsAt {
  const passes = columnFrom(worked, start);
  let row = 0;
  return (boundary) => {
    if (boundary < start) return null;
    while (row > 0 && passes[row] > boundary) row--;
    while (row < passes.length - 2 && passes[row + 1] <= boundary) row++;
    const share = (boundary - passes[row]) / (passes[row + 1] - passes[row]);
    return start / ringStitches + row + share;
  };
}

function countAccuracy(
  surface: Surface,
  { gauge, shape }: Design,
  { consumed, live }: Replay,
  rowsAt: RowsAt,
): Accuracy {
  const last = surface.length - (shape.end === 'closed' ? gauge.rowHeight : 0);
  const fitting = (rows: number) => {
    const { radius, fullness } = rowAt(surface, (rows + 0.5) * gauge.rowHeight).value;
    return Math.max(3, (2 * Math.PI * radius * (1 + fullness)) / gauge.stitchWidth);
  };
  let largest = 0;
  let squares = 0;
  let count = 0;
  consumed.forEach((boundary, i) => {
    const rows = rowsAt(boundary);
    // The live edge climbs one row on its way around. The level finish is left out.
    if (rows === null || (rows + 1.5) * gauge.rowHeight > last + 1e-9) return;
    let fit = 0;
    for (let k = 0; k < 16; k++) fit += fitting(rows + (k + 0.5) / 16) / 16;
    const error = live[i] - fit;
    largest = Math.max(largest, Math.abs(error));
    squares += error * error;
    count++;
  });
  return { largest, rms: count === 0 ? 0 : Math.sqrt(squares / count) };
}

export interface CountAccuracy extends Accuracy {
  /** The largest error found with the marker started at any other stitch of the ring. */
  readonly anyMarker: number;
  /** The same with every stitch exactly one row above its own parents, and nothing evened out. */
  readonly unevened: Accuracy;
}

export function measureCount(
  surface: Surface,
  design: Design,
  ringStitches: number,
  codes: readonly string[],
): CountAccuracy {
  const worked = replay(ringStitches, codes);
  const measure = (rowsAt: RowsAt) => countAccuracy(surface, design, worked, rowsAt);
  const markers = Array.from({ length: ringStitches }, (_, start) =>
    measure(byMarker(worked, ringStitches, start)),
  );
  const rows = rowsBelow(worked, ringStitches);
  return {
    ...markers[0],
    anyMarker: Math.max(...markers.map(({ largest }) => largest)),
    unevened: measure((boundary) => rows[boundary]),
  };
}

export interface Placement {
  /** Furthest that stitches have been pushed along their rows off the fabric columns, in stitches. */
  readonly lean: number;
  /** Furthest that this moves the centre of a row off the intended one, in mm. */
  readonly offCentreMm: number;
  /** Where the centre of the last measured row ends up instead of the intended place, in mm. */
  readonly finalOffset: { readonly x: number; readonly y: number };
}

/**
 * Where shaping lands around the row. The stitches of each row are spread evenly over it, and
 * compared with the fabric columns coming up from the stitches below. Differences add up from row
 * to row: nothing but shaping in the right place takes them back.
 */
export function measurePlacement(
  surface: Surface,
  { gauge, shape }: Design,
  ringStitches: number,
  codes: readonly string[],
): Placement {
  const last = surface.length - (shape.end === 'closed' ? gauge.rowHeight : 0);
  const worked = replay(ringStitches, codes);
  const passes = columnFrom(worked, 0);
  const below = boundariesBelow(worked, worked.parents.length);
  const distanceAt = (turn: number) => Math.min((turn + 0.5) * gauge.rowHeight, last);
  const columnAbove = (turn: number) => {
    let to = turn + 1;
    for (let round = 0; round < 5; round++) {
      const [from, until] = [distanceAt(turn), distanceAt(to)];
      const step = gauge.rowHeight / 2;
      to = 1 + followColumn(surface, from, until, 2 * Math.PI * turn, step) / (2 * Math.PI);
    }
    return to;
  };

  /** Shares of a row's length up to evenly spaced turns between `from` and `to`. */
  const SAMPLES = 256;
  const layRow = (from: number, to: number) => {
    const turnOf = (i: number) => from + ((to - from) * i) / SAMPLES;
    const lengths = [0];
    for (let i = 0; i < SAMPLES; i++) {
      const turn = turnOf(i + 0.5);
      const { radius, fullness } = rowAt(surface, distanceAt(turn)).value;
      const length = fabricPerRadian(surface, distanceAt(turn), 2 * Math.PI * turn);
      lengths.push(lengths[i] + length / (radius * (1 + fullness)));
    }
    const total = lengths[SAMPLES];
    return {
      shareAt(turn: number) {
        const at = ((turn - from) / (to - from)) * SAMPLES;
        const i = Math.min(SAMPLES - 1, Math.max(0, Math.floor(at)));
        return (lengths[i] + (lengths[i + 1] - lengths[i]) * (at - i)) / total;
      },
      turnAt(share: number) {
        let i = 0;
        while (i < SAMPLES - 1 && lengths[i + 1] < share * total) i++;
        return turnOf(i + (share * total - lengths[i]) / (lengths[i + 1] - lengths[i]));
      },
    };
  };

  const turns: number[] = [];
  const leans: number[] = [];
  let start = 0;
  let largestLean = 0;
  let offCentreMm = 0;
  const offset = { x: 0, y: 0 };
  for (let row = 0; row < passes.length - 1; row++) {
    const end = columnAbove(start);
    const laid = layRow(start, end);
    const perRow = passes[row + 1] - passes[row];
    const [slipped, leaning]: number[][] = [[], []];
    const along: { x: number; y: number }[] = [];
    let widthMm = 0;
    const first = Math.ceil(passes[row]);
    for (let i = first; i <= passes[row + 1]; i++) {
      const share = (i - passes[row]) / perRow;
      const turn = laid.turnAt(share);
      turns[i] = turn;
      if (row === 0) {
        leans[i] = 0;
        continue;
      }
      const under = Math.floor(below[i]);
      const part = below[i] - under;
      const at = (values: readonly number[]) =>
        part === 0 ? values[under] : values[under] * (1 - part) + values[under + 1] * part;
      const slip = (share - laid.shareAt(columnAbove(at(turns)))) * perRow;
      leans[i] = at(leans) + slip;

      const { x, y } = tangentsAt(surface, distanceAt(turn), 2 * Math.PI * turn).along;
      along.push({ x: x / Math.hypot(x, y), y: y / Math.hypot(x, y) });
      widthMm = (2 * Math.PI * rowAt(surface, distanceAt(turn)).value.radius) / perRow;
      slipped.push(slip);
      leaning.push(leans[i]);
    }
    if (row > 0) {
      const shift = sidewaysPart(slipped, along);
      offset.x -= shift.x * widthMm;
      offset.y -= shift.y * widthMm;
      offCentreMm = Math.max(offCentreMm, Math.hypot(offset.x, offset.y));
      const sideways = sidewaysPart(leaning, along);
      const mean = leaning.reduce((sum, lean) => sum + lean, 0) / leaning.length;
      leaning.forEach((lean, k) => {
        const { x, y } = along[k];
        const rest = lean - mean - sideways.x * x - sideways.y * y;
        largestLean = Math.max(largestLean, Math.abs(rest));
        // Lean fades where columns end in decreases, but the offset of the row stays.
        leans[first + k] = rest - (offset.x * x + offset.y * y) / widthMm;
      });
    }
    start = end;
  }
  return { lean: largestLean, offCentreMm, finalOffset: offset };
}

/** The shift of the whole row that best explains how far its stitches moved along it. */
function sidewaysPart(moved: readonly number[], along: readonly { x: number; y: number }[]) {
  const sum = (term: (k: number) => number) => moved.reduce((total, _, k) => total + term(k), 0);
  const [xx, yy] = [sum((k) => along[k].x ** 2), sum((k) => along[k].y ** 2)];
  const xy = sum((k) => along[k].x * along[k].y);
  const [xs, ys] = [sum((k) => along[k].x * moved[k]), sum((k) => along[k].y * moved[k])];
  const determinant = xx * yy - xy * xy;
  return { x: (xs * yy - ys * xy) / determinant, y: (ys * xx - xs * xy) / determinant };
}

/** Share of shaping that sits within a stitch of shaping a number of turns before. */
export function ridgeShare(
  ringStitches: number,
  codes: readonly string[],
  turnsBefore = 1,
): number {
  const worked = replay(ringStitches, codes);
  const rowsAt = byMarker(worked, ringStitches, 0);
  const shaped = codes.flatMap((code, i) =>
    code === 'PLAIN' ? [] : [{ turn: rowsAt(worked.consumed[i])!, width: 1 / worked.live[i] }],
  );
  const stacked = shaped.filter(({ turn, width }) =>
    shaped.some((other) => Math.abs(turn - turnsBefore - other.turn) <= width),
  );
  return shaped.length === 0 ? 0 : stacked.length / shaped.length;
}
