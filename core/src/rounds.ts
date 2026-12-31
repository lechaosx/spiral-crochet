import { type Course, type Lap, lastToWorkInto, nextLap, workOperation } from './course.ts';
import { lastIndexAtOrBelow } from './numerics.ts';
import { MINIMUM_LIVE } from './pattern.ts';
import { countItems, foldRepeats } from './repeats.ts';
import { fittingAt } from './spiral.ts';
import { DEC, INC, PLAIN } from './stitches.ts';

/** How far down a round keeps clear of shaping, in distances that it would have if scattered evenly. */
const REACH = 2.5;

/** How far shaping may stand off its place in a perfectly even round, in stitches. */
const LEEWAY = 1;

/**
 * What one more step in the text of a round costs. Shaping of a round below costs 1 where it is as
 * near as if all were scattered evenly, and four times as much at half that distance. This decides
 * between places that look nearly alike, so that a round begins right at the marker now and then.
 */
const STEP_COST = 0.05;

/** Places around a round, as ascending parts of it from 0 to 1. */
type Shares = readonly number[];

/**
 * Works the spiral on in rounds from where a course is to where the edge levels off. A round under way
 * is finished first. Each takes the whole number of stitches that fits it and the `surplus` wanted
 * there, with increases or decreases evenly spread over it, and starts them where they keep clear of
 * those below.
 */
export function workEvenRounds(course: Course, surplus: (turn: number) => number): void {
  const { spiral } = course;
  const { levelTurn, rowHeight, stitchWidth } = spiral;
  const below = course.pastLaps
    .map((lap) => sharesOf(course, lap))
    .filter((shares) => shares.length > 0)
    .reverse();
  /** Works into stitches up to `until`, where the edge starts at `turn` afterwards. */
  const work = (until: number, turn: number) => {
    const { lap } = course;
    const from = course.consumed;
    const around = lap.to - lap.from;
    const own = sharesOf(course, lap);
    const wanted = Math.max(MINIMUM_LIVE, fittingAt(spiral, turn) + surplus(turn));
    const change = changeOver(until - from, course.produced - from, wanted);
    const operation = change > 0 ? INC : DEC;
    const { consumes } = operation;
    const plain = until - from - Math.abs(change) * consumes;
    const height = rowHeight / stitchWidth;
    // The square of how far shaping would be from each other if it were scattered evenly
    const room = (around / Math.abs(change)) * height;
    const near = [own, ...below.slice(0, Math.ceil((REACH * Math.sqrt(room)) / height))];
    const shareAt = (stitch: number) => (stitch - lap.from) / around;
    const crowdingAt = (gone: number) =>
      (room * crowdingAbove(near, shareAt(from + gone + consumes / 2), around, height)) /
      Math.abs(change);
    arrange(plain, Math.abs(change), consumes, crowdingAt).forEach((gap, i, { length }) => {
      for (let k = 0; k < gap; k++) workOperation(course, PLAIN);
      if (i < length - 1) workOperation(course, operation);
    });
  };
  let end = endOfRound(course);
  while (course.lap.toTurn < levelTurn) {
    const { lap, turns } = course;
    work(end, end < lap.to ? turns[end] : lap.toTurn);
    end = course.produced;
    if (course.consumed < lap.to) continue;
    const shares = sharesOf(course, lap);
    if (shares.length > 0) below.unshift(shares);
    nextLap(course);
  }
  work(lastToWorkInto(course), levelTurn);
}

/**
 * The stitch up to which the round under way is worked into, or the next one if none is. That is where
 * the round began, which can be a stitch off the end of the lap where a decrease spanned it.
 */
function endOfRound({ operations, consumed, produced }: Course): number {
  let end = 0;
  for (const { firstParent, firstChild, consumes } of operations) {
    if (firstParent >= end && consumes > 0) end = firstChild;
  }
  return consumed >= end ? produced : end;
}

/** Where in a lap there is shaping so far. */
function sharesOf({ operations }: Course, { from, to }: Lap): Shares {
  const firstInto = (stitch: number) => {
    let [low, high] = [0, operations.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (operations[middle].firstParent < stitch) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  return operations
    .slice(firstInto(from), firstInto(to))
    .filter(({ consumes, produces }) => consumes > 0 && consumes !== produces)
    .map(({ firstParent, consumes }) => (firstParent + consumes / 2 - from) / (to - from));
}

/** How many stitches to add or take away while working into some, to come as close as possible. */
function changeOver(stitches: number, live: number, fitting: number): number {
  // A size right between two whole counts would otherwise switch between them.
  const wanted = Math.abs(live - fitting) < 0.5 + 1e-6 ? live : Math.round(fitting);
  return Math.max(-Math.floor(stitches / 2), Math.min(stitches, wanted - live));
}

/**
 * Plain stitches before each increase or decrease of a round, and after the last. `crowdingAt` is
 * what it costs to put one after a number of stitches.
 */
function arrange(
  plain: number,
  shapings: number,
  consumes: number,
  crowdingAt: (gone: number) => number,
): readonly number[] {
  if (shapings === 0) return [plain];
  let best: readonly number[] = [];
  let least = Number.POSITIVE_INFINITY;
  for (const [split, ...others] of turnsOf(evenGaps(plain, shapings))) {
    const place = (lead: number) => [lead, ...others, split - lead];
    const inside = stepsIn(place(1));
    for (let lead = 0; lead <= split; lead++) {
      const gaps = place(lead);
      const isAtMarker = lead === 0 || lead === split;
      let cost = STEP_COST * (isAtMarker ? stepsIn(gaps) : inside);
      let gone = 0;
      for (let i = 0; i < shapings; i++) {
        gone += gaps[i];
        cost += crowdingAt(gone);
        gone += consumes;
      }
      // Rounding must not decide between places that are equally good.
      if (cost > least - 1e-9) continue;
      best = gaps;
      least = cost;
    }
  }
  return best;
}

/** Plain stitches between shaping all the way around, as a part that is repeated. */
interface Gaps {
  readonly body: readonly number[];
  readonly times: number;
}

/**
 * Gaps that differ by one stitch at most. Long ones stand side by side, which is quick to read, or
 * are mixed evenly where that would put shaping too far off its place.
 */
function evenGaps(plain: number, shapings: number): Gaps {
  const short = Math.floor(plain / shapings);
  const rest = plain % shapings;
  const times = greatestDivisor(shapings, rest);
  const [size, long] = [shapings / times, rest / times];
  const isGrouped = (long * (size - long)) / size <= 2 * LEEWAY;
  const isLong = (i: number) =>
    isGrouped ? i < long : Math.floor(((i + 1) * long) / size) > Math.floor((i * long) / size);
  return { body: Array.from({ length: size }, (_, i) => short + (isLong(i) ? 1 : 0)), times };
}

const greatestDivisor = (a: number, b: number): number => (b === 0 ? a : greatestDivisor(b, a % b));

/**
 * Ways to begin with another gap, which the marker then divides. Those at either end of the long or
 * the short ones leave the shortest text.
 */
function turnsOf({ body, times }: Gaps): readonly (readonly number[])[] {
  const all = Array.from({ length: times }, () => body).flat();
  const firsts = body.flatMap((gap, i) => {
    const isInside = gap === body.at(i - 1) && gap === body[(i + 1) % body.length];
    return isInside && i > 0 ? [] : [i];
  });
  return firsts.map((first) => [...all.slice(first), ...all.slice(0, first)]);
}

/** Steps in the text of a round, with those that are repeated counted once. */
function stepsIn(gaps: readonly number[]): number {
  const last = gaps[gaps.length - 1];
  // Plain stitches at the end are a step without shaping, unlike any other.
  const steps = [...gaps.slice(0, -1), ...(last === 0 ? [] : [-last])];
  return countItems(foldRepeats(steps));
}

/** How close a place is to shaping of its own round and those below, from the last one down. */
function crowdingAbove(
  rounds: readonly Shares[],
  share: number,
  around: number,
  rowHeight: number,
): number {
  let crowding = 0;
  rounds.forEach((shares, i) => {
    if (shares.length === 0) return;
    const before = lastIndexAtOrBelow(shares, share);
    const nearest = Math.min(
      ...[shares[before], shares[(before + 1) % shares.length]].map((other) => {
        const apart = Math.abs(share - other);
        return Math.min(apart, 1 - apart);
      }),
    );
    crowding += 1 / ((nearest * around) ** 2 + (i * rowHeight) ** 2);
  });
  return crowding;
}
