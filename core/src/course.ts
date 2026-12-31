import type { WorkedOperation } from './pattern.ts';
import { columnAhead, distanceAt, evenedAt, fittedAt, type Spiral, turnAt } from './spiral.ts';
import type { Operation } from './stitches.ts';
import { rowAt, tangentsAt } from './surface.ts';

/**
 * A pattern being worked along the spiral. Boundaries separate the stitches: stitch `i` lies between
 * boundaries `i` and `i + 1`.
 *
 * Where a stitch sits follows from the stitches it is worked into. The column through the start of
 * the ring crosses the live edge once per turn, at a boundary that the operations determine. The
 * stitches between two crossings make up one lap and share it evenly. A lap is therefore known
 * before the first stitch is worked into it.
 */
export interface Course {
  readonly spiral: Spiral;
  readonly ringStitches: number;
  readonly operations: Omit<WorkedOperation, 'target'>[];
  consumed: number;
  produced: number;
  /** The lap being worked into. Its ends can lie within a stitch, where a decrease spans them. */
  lap: Lap;
  /** The laps before it. */
  readonly pastLaps: Lap[];
  /** By boundary: its turn. Final up to the end of the lap being worked into. */
  readonly turns: number[];
  /** By boundary: the stitches that fit along the edge up to it. */
  readonly fitted: number[];
  /** By boundary: the live stitches that fit the surface with the stitches before it consumed. */
  readonly targets: number[];
  /**
   * By boundary: how far the stitches below it have been pushed along their rows, ahead of the
   * fabric columns of the intended shape, in stitches and against the average of the lap. This is
   * the shaping that is still missing or in excess. The part that moves the row sideways is that of
   * `offsets`. All zero on a surface of revolution, where
   * every place in a row is as good as any other.
   */
  readonly leans: number[];
  /** By boundary: how far the row is off the intended centre because of the lean, in mm. */
  readonly offsets: Offset[];
}

export interface Lap {
  readonly from: number;
  readonly to: number;
  readonly fromTurn: number;
  readonly toTurn: number;
  /** How far lean has carried the row off the intended centre at the start and end, in mm. */
  readonly offset: Offset;
  readonly endOffset: Offset;
}

interface Offset {
  readonly x: number;
  readonly y: number;
}

const CENTRED: Offset = { x: 0, y: 0 };

export function startCourse(spiral: Spiral, ringStitches: number): Course {
  const course: Course = {
    spiral,
    ringStitches,
    operations: [],
    consumed: 0,
    produced: ringStitches,
    lap: {
      from: 0,
      to: ringStitches,
      fromTurn: 0,
      toTurn: columnAhead(spiral, 0),
      offset: CENTRED,
      endOffset: CENTRED,
    },
    pastLaps: [],
    turns: [],
    fitted: [],
    targets: [],
    leans: [],
    offsets: [],
  };
  layLap(course);
  return course;
}

export function workOperation(course: Course, operation: Operation): void {
  const { operations, consumed: firstParent, produced: firstChild } = course;
  course.consumed += operation.consumes;
  course.produced += operation.produces;
  const live = course.produced - course.consumed;
  operations.push({ ...operation, firstParent, firstChild, live });
}

/**
 * Works into the rest of the present lap and moves on to the next one. `work` consumes stitches up
 * to the given boundary, or past it with an operation that spans it. The stitches past the end of the
 * lap that it can reach are laid ahead, in the middle of the lap anew.
 */
export function workLap(course: Course, work: (until: number) => void): void {
  const { from, to } = course.lap;
  for (const until of [Math.ceil((from + to) / 2), Math.ceil(to)]) {
    layAhead(course);
    work(until);
  }
  if (course.consumed >= to) nextLap(course);
}

/** Moves on to the next lap, once all stitches of the present one are consumed. */
export function nextLap(course: Course): void {
  const { spiral, operations, lap } = course;
  let i = operations.length - 1;
  while (i > 0 && operations[i].firstParent >= lap.to) i--;
  const { firstParent, consumes, firstChild, produces } = operations[i];
  course.pastLaps.push(lap);
  course.lap = {
    from: lap.to,
    to: firstChild + (produces * (lap.to - firstParent)) / consumes,
    fromTurn: lap.toTurn,
    toTurn: columnAhead(spiral, lap.toTurn),
    offset: lap.endOffset,
    endOffset: lap.endOffset,
  };
  layLap(course);
}

/**
 * The end of the last stitch to work into. The taper is worked into the turn before the edge levels
 * off, so it is the one that ends nearest to that point.
 */
export function lastToWorkInto({ consumed, lap, turns, spiral: { levelTurn } }: Course): number {
  let last = consumed;
  const isCloser = (a: number, b: number) =>
    Math.abs(turns[a] - levelTurn) < Math.abs(turns[b] - levelTurn);
  while (last < lap.to && isCloser(last + 1, last)) last++;
  return last;
}

/** Lays the stitches left on the live edge after the last operation. */
export function layLiveEdge(course: Course): void {
  const { spiral, consumed, produced, lap, turns } = course;
  if (produced <= lap.to) return;
  course.lap = {
    from: lap.to,
    to: produced,
    fromTurn: lap.toTurn,
    toTurn: columnAhead(spiral, turns[consumed]),
    offset: lap.endOffset,
    endOffset: lap.endOffset,
  };
  layLap(course);
}

/**
 * Lays the stitches already made past the end of the lap, for planning ahead. How many will share
 * the next lap is not known yet, so as many as fit are assumed, with those still to be made spread
 * evenly.
 */
export function layAhead(course: Course): void {
  const { spiral, consumed, produced, lap, fitted, targets, leans, offsets } = course;
  if (produced <= lap.to) return;
  const start = evenedAt(spiral, lap.toTurn);
  const end = columnAhead(spiral, lap.toTurn);
  const fitting = fittedAt(spiral, end) - fittedAt(spiral, lap.toTurn);
  const perStitch = (evenedAt(spiral, end) - start) / fitting;
  const turnOf = (i: number) => turnAt(spiral, start + (i - lap.to) * perStitch);
  const first = Math.floor(lap.to) + 1;
  for (let i = first; i <= produced; i++) {
    layBoundary(course, i, turnOf(i));
    leans[i] = leanFromBelow(course, i).lean;
    offsets[i] = lap.endOffset;
  }
  if (spiral.surface.isRevolution) return;

  // Lean counts against the average of the whole lap.
  let sum = 0;
  for (let i = first; i <= produced; i++) sum += leans[i];
  const toMake = lap.to + fitting - produced;
  for (let i = produced + 1; i <= lap.to + fitting; i++) {
    const parent = consumed + ((i - produced) * (lap.to - consumed)) / toMake;
    const under = Math.floor(parent);
    const share = parent - under;
    const oneRowOn = (at: number) => fitted[at] + targets[at] - leans[at];
    const below =
      share === 0 ? oneRowOn(under) : (1 - share) * oneRowOn(under) + share * oneRowOn(under + 1);
    sum += fittedAt(spiral, turnOf(i)) - below;
  }
  const mean = sum / (Math.floor(lap.to + fitting) - first + 1);
  for (let i = first; i <= produced; i++) leans[i] -= mean;
}

function layBoundary({ spiral, turns, fitted, targets }: Course, i: number, turn: number): void {
  turns[i] = turn;
  fitted[i] = fittedAt(spiral, turn);
  targets[i] = fittedAt(spiral, columnAhead(spiral, turn)) - fitted[i];
}

/** How far a boundary slips along the row below it, and the lean this adds up to. */
function leanFromBelow(course: Course, i: number): { slip: number; lean: number } {
  const { spiral, operations, fitted, targets, leans } = course;
  if (spiral.surface.isRevolution || operations.length === 0) return { slip: 0, lean: 0 };
  const { firstParent, consumes, firstChild, produces } = operations[makerOf(operations, i)];
  const share = produces === 0 ? 0 : (i - firstChild) / produces;
  const between = (at: (parent: number) => number) =>
    (1 - share) * at(firstParent) + share * at(firstParent + consumes);
  const slip = fitted[i] - between((parent) => fitted[parent] + targets[parent]);
  return { slip, lean: between((parent) => leans[parent]) + slip };
}

function layLap(course: Course): void {
  const { spiral, lap, turns, leans, offsets, operations } = course;
  const { surface, stitchWidth } = spiral;
  const start = evenedAt(spiral, lap.fromTurn);
  const perStitch = (evenedAt(spiral, lap.toTurn) - start) / (lap.to - lap.from);
  const first = Math.ceil(lap.from);
  const last = Math.floor(lap.to);
  for (let i = first; i <= last; i++) {
    layBoundary(course, i, turnAt(spiral, start + (i - lap.from) * perStitch));
  }
  if (surface.isRevolution || operations.length === 0) {
    for (let i = first; i <= last; i++) {
      leans[i] = 0;
      offsets[i] = lap.offset;
    }
    return;
  }

  const slips: number[] = [];
  const leaning: number[] = [];
  // Unit vector along the row, in stitches per mm.
  const along: Offset[] = [];
  for (let i = first; i <= last; i++) {
    const { slip, lean } = leanFromBelow(course, i);
    slips.push(slip);
    leaning.push(lean);
    const distance = distanceAt(spiral, turns[i]);
    const { x, y } = tangentsAt(surface, distance, 2 * Math.PI * turns[i]).along;
    // A row at a pole is a point without direction.
    const size = Math.hypot(x, y) || 1;
    const perMm = (1 + rowAt(surface, distance).value.fullness) / stitchWidth;
    along.push({ x: (x / size) * perMm, y: (y / size) * perMm });
  }
  // The sideways shift of the lap that explains the slips best.
  const shift = sidewaysShift(slips, along);
  const endOffset = { x: lap.offset.x + shift.x, y: lap.offset.y + shift.y };
  // Lean fades where columns end in decreases. The offset of the row does not, so it replaces the
  // part of the lean that moves the row sideways.
  const carried = sidewaysShift(leaning, along);
  const lost = { x: endOffset.x - carried.x, y: endOffset.y - carried.y };
  const mean = leaning.reduce((sum, lean) => sum + lean / leaning.length, 0);
  for (let i = first; i <= last; i++) {
    const share = (i - lap.from) / (lap.to - lap.from);
    const { x, y } = along[i - first];
    leans[i] = leaning[i - first] - mean + lost.x * x + lost.y * y;
    offsets[i] = {
      x: lap.offset.x + share * shift.x,
      y: lap.offset.y + share * shift.y,
    };
  }
  course.lap = { ...lap, endOffset };
}

/** Index of the operation that made the stitch before a boundary. */
function makerOf(operations: Course['operations'], boundary: number): number {
  let low = 0;
  let high = operations.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (operations[middle].firstChild + operations[middle].produces < boundary) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The shift of a whole row, in mm, that best explains how far its stitches moved along the row. */
function sidewaysShift(moved: readonly number[], along: readonly Offset[]): Offset {
  let [xx, xy, yy, xs, ys] = [0, 0, 0, 0, 0];
  moved.forEach((stitches, k) => {
    const { x, y } = along[k];
    xx += x * x;
    xy += x * y;
    yy += y * y;
    xs += x * stitches;
    ys += y * stitches;
  });
  const determinant = xx * yy - xy * xy;
  if (determinant < 1e-9) return CENTRED;
  return { x: (xs * yy - ys * xy) / determinant, y: (ys * xx - xs * xy) / determinant };
}
