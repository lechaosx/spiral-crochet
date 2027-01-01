import {
  type Curve,
  type CurveSample,
  type Design,
  type DesignNode,
  directionsOf,
  type Join,
  type JoinObstacle,
  joinObstacle,
  LARGEST_BEND,
  type MeridianPoint,
  type RowProfile,
  type SideCurve,
  sampleCurve,
} from '@spiral-crochet/core';
import {
  nodesOf,
  normalAngle,
  type Placement,
  positionsOf,
  type Shape,
  type Side,
  sketchOf,
  withNode,
  withSegment,
} from './nodes.ts';

const TURN = 2 * Math.PI;

export const withShape = (design: Design, shape: Shape): Design => ({ ...design, shape });

const lastNode = ({ segments }: Shape) => segments.length;

/** Height from one end of a segment to the other. */
export function riseOf(shape: Shape, segment: number): number {
  const positions = positionsOf(shape);
  return positions[segment + 1].z - positions[segment].z;
}

/** Length of a part along the fabric. One that is set too short is drawn as if it were long enough. */
export function fabricOf(shape: Shape, segment: number): number {
  const { placement } = shape.segments[segment];
  return placement.kind === 'fabricLength' ? placement.mm : sketchOf(shape)[segment].fabricMm;
}

/** States how far a node is from the one before as fabric length or as height, leaving it in place. */
export function measurePlacement(shape: Shape, segment: number, kind: Placement['kind']): Shape {
  const { fabricMm } = sketchOf(shape)[segment];
  const rise = riseOf(shape, segment);
  const placement: Placement =
    kind === 'rise'
      ? { kind, mm: rise }
      : { kind, mm: Math.max(0.1, fabricMm), direction: rise < 0 ? 'backward' : 'forward' };
  return withSegment(shape, segment, { placement });
}

/** Whether a part is as wide at its end as where it begins, apart from what cannot be measured. */
const isEven = (shape: Shape, segment: number): boolean =>
  sizeOf(shape, segment) > 0 &&
  Math.abs(sizeOf(shape, segment) - sizeOf(shape, segment + 1)) < 0.05;

/** A node that is to get a size, and the ends of the even parts that follow it. None of them closes along. */
function evenFrom(shape: Shape, index: number, circumferenceMm: number): number[] {
  const nodes = [index];
  if (circumferenceMm === 0) return nodes;
  for (let node = index; node < lastNode(shape) && isEven(shape, node); node++)
    nodes.push(node + 1);
  return nodes;
}

/**
 * Moves neighbouring nodes by the same amount. What was worked before them stands still, and what
 * follows moves along: its parts keep their lengths, and even ones stay even. Lengths of fabric that
 * are fixed up to there become what they are drawn with, as a side can bend another way after it.
 *
 * Nothing comes before the first node, so there the nodes that follow stay where they are.
 */
function moveNodes(shape: Shape, first: number, last: number, by: MeridianPoint): Shape {
  const positions = positionsOf(shape);
  let next = shape;
  for (let index = first; index <= last; index++) {
    const mm = TURN * Math.max(0, positions[index].r + by.r);
    const along = index === last ? evenFrom(shape, index, mm) : [index];
    next = along.reduce((moved, node) => resizeNode(moved, node, mm), next);
  }
  if (first === 0 && last === lastNode(shape)) return next;

  // The section that sets where the nodes are, which is the one behind them at the start.
  const own = first === 0 ? last : first - 1;
  const before = shape.segments.slice(0, own + 1);
  const rises = before.map((_, segment) => riseOf(shape, segment));
  rises[own] += first === 0 ? -by.z : by.z;
  const placed = rises.reduce(
    (moved, mm, segment) => withSegment(moved, segment, { placement: { kind: 'rise', mm } }),
    next,
  );
  return before.reduce((moved, { placement }, segment) => {
    if (placement.kind === 'rise') return moved;
    const measured = measurePlacement(placed, segment, placement.kind).segments[segment];
    const isSame = Math.abs(measured.placement.mm - placement.mm) < 1e-4;
    return withSegment(moved, segment, { placement: isSame ? placement : measured.placement });
  }, placed);
}

export function moveNode(shape: Shape, index: number, to: MeridianPoint): Shape {
  const at = positionsOf(shape)[index];
  return moveNodes(shape, index, index, { r: to.r - at.r, z: to.z - at.z });
}

/** Moves a section with both of its nodes. */
export const moveSection = (shape: Shape, segment: number, by: MeridianPoint): Shape =>
  moveNodes(shape, segment, segment + 1, by);

/** Changes a size in place. Nodes behind a section with a fixed fabric length move along. */
export const resizeNode = (shape: Shape, index: number, circumferenceMm: number): Shape =>
  withNode(shape, index, (node) => ({ ...node, circumferenceMm }));

/** Changes a size, and with it that of the even parts that begin there. */
export const resizeEven = (shape: Shape, index: number, circumferenceMm: number): Shape =>
  evenFrom(shape, index, circumferenceMm).reduce(
    (next, node) => resizeNode(next, node, circumferenceMm),
    shape,
  );

/** Changes the distance between two nodes and moves everything behind them along. */
export const spaceNodes = (shape: Shape, segment: number, mm: number): Shape => {
  const { placement } = shape.segments[segment];
  return withSegment(shape, segment, { placement: { ...placement, mm } });
};

/** Gives a part a length along the fabric, which it keeps when something else changes. */
export const setFabricLength = (shape: Shape, segment: number, mm: number): Shape =>
  spaceNodes(measurePlacement(shape, segment, 'fabricLength'), segment, mm);

/** Gives a part a height, which it keeps when something else changes. */
export const setRise = (shape: Shape, segment: number, mm: number): Shape =>
  spaceNodes(measurePlacement(shape, segment, 'rise'), segment, mm);

const directionOf = (from: MeridianPoint, to: MeridianPoint): number =>
  (Math.atan2(to.r - from.r, to.z - from.z) * 360) / TURN;
const distanceOf = (from: MeridianPoint, to: MeridianPoint): number =>
  Math.hypot(to.r - from.r, to.z - from.z);

const handle = (angle: number, reach: number): Handle => ({
  angle: normalAngle(angle),
  reach: Math.min(3, Math.max(0.01, reach)),
});

/** Handles that draw the part of a curve between two of its parameters. */
function handlesWithin(curve: Curve, from: number, to: number) {
  const [start, end] = [sampleCurve(curve, from), sampleCurve(curve, to)];
  const chord = distanceOf(start, end);
  const along = ({ dr, dz }: CurveSample) =>
    handle((Math.atan2(dr, dz) * 360) / TURN, (Math.hypot(dr, dz) * (to - from)) / 3 / chord);
  return { out: along(start), in: along(end) };
}

/** Angle from the straight line between the ends of an arc to its start. */
const bendOf = (curve: Curve): number =>
  normalAngle(directionsOf(curve).out - directionOf(curve[0], curve[curve.length - 1]));

/** Whether two sides meet at a node in one direction, as they are drawn. */
export const isSmooth = (shape: Shape, index: number): boolean =>
  index > 0 && index < lastNode(shape) && sketchOf(shape)[index - 1].join !== 'corner';

/**
 * Stores the directions and bends that joins at some nodes gave the arcs and free sides there, so that
 * those stay as they are drawn when a join or a side there changes. A curvature cannot be stored, so a
 * free side that loses one still changes a little.
 */
function asDrawn(shape: Shape, ...nodes: readonly number[]): Shape {
  let next = shape;
  const isJoined = (node: number) =>
    node > 0 && node < lastNode(shape) && nodesOf(shape)[node].join !== 'corner';
  for (const node of nodes.filter(isJoined)) {
    for (const [segment, side] of [
      [node - 1, 'in'],
      [node, 'out'],
    ] as const) {
      const { curve } = next.segments[segment];
      const drawn = sketchOf(shape)[segment].curve;
      if (curve.kind === 'round') {
        next = withSegment(next, segment, { curve: { ...curve, bend: bendOf(drawn) } });
      } else if (curve.kind === 'free') {
        const end = handle(directionsOf(drawn)[side], reachOf(curve, side));
        next = withSegment(next, segment, { curve: { ...curve, [side]: end } });
      }
    }
  }
  return next;
}

type FreeCurve = Extract<SideCurve, { kind: 'free' }>;
type Handle = NonNullable<FreeCurve['out']>;

/** Length of a handle, over the distance of the nodes. */
const reachOf = (curve: FreeCurve, side: Side): number => curve[side]?.reach ?? 1 / 3;

/** The curve on one side of a node, and which segment it is, if it is a free one. */
function freeCurveAt(shape: Shape, index: number, side: Side) {
  const segment = side === 'in' ? index - 1 : index;
  const curve = shape.segments[segment]?.curve;
  return curve?.kind === 'free' ? { segment, curve } : null;
}

/** How far from the ends of an arc its handles are, over the distance of those. */
const ARC_REACH = 1 / 3;

/** The handle that bends a free side or an arc at one of its nodes, or null if nothing can there. */
export function drawnHandle(shape: Shape, index: number, side: Side) {
  const free = freeCurveAt(shape, index, side);
  const segment = side === 'in' ? index - 1 : index;
  if (free === null && !(shape.segments[segment] && arcOf(shape, segment)?.isOwn)) return null;
  const drawn = sketchOf(shape)[segment].curve;
  const [start, end] = [drawn[0], drawn[drawn.length - 1]];
  const from = side === 'in' ? end : start;
  const angle = directionsOf(drawn)[side];
  const reach = free === null ? ARC_REACH : reachOf(free.curve, side);
  const extent = (side === 'in' ? -reach : reach) * distanceOf(start, end);
  const radians = (angle * TURN) / 360;
  const to = {
    r: from.r + extent * Math.sin(radians),
    z: from.z + extent * Math.cos(radians),
  };
  return { from, to, angle };
}

/**
 * Bends a side at one of its nodes by moving the end of its handle. Where a free one runs smoothly into
 * another free side, that one turns along. Next to any other side only the length can change. An arc
 * bends as much at its other end, and the length says nothing.
 */
export function moveHandle(shape: Shape, index: number, side: Side, to: MeridianPoint): Shape {
  const drawn = drawnHandle(shape, index, side);
  if (drawn === null) return shape;
  const { from, angle } = drawn;
  const dragged = side === 'in' ? directionOf(to, from) : directionOf(from, to);
  const free = freeCurveAt(shape, index, side);
  const positions = positionsOf(shape);
  if (free === null) {
    const segment = side === 'in' ? index - 1 : index;
    const along = directionOf(positions[segment], positions[segment + 1]);
    const bend = normalAngle(side === 'in' ? along - dragged : dragged - along);
    const size = Math.min(LARGEST_BEND, Math.max(SMALLEST_BEND, Math.abs(bend)));
    const curve: SideCurve = { kind: 'round', bend: bend < 0 ? -size : size };
    const made = withSegment(shape, segment, { curve });
    const isMet = offPlacement(made, segment) <= UNMOVED;
    return isMet ? made : withSegment(measurePlacement(shape, segment, 'rise'), segment, { curve });
  }
  const chord = distanceOf(positions[free.segment], positions[free.segment + 1]);
  const reach = distanceOf(from, to) / chord;

  const isJoined = isSmooth(shape, index);
  const otherSide = side === 'in' ? 'out' : 'in';
  const other = freeCurveAt(shape, index, otherSide);
  if (isJoined && other === null) {
    const along = Math.cos(((dragged - angle) * TURN) / 360) * reach;
    return withSegment(shape, free.segment, {
      curve: { ...free.curve, [side]: handle(angle, along) },
    });
  }
  const bent = withSegment(shape, free.segment, {
    curve: { ...free.curve, [side]: handle(dragged, reach) },
  });
  if (!isJoined || other === null) return bent;
  return withSegment(bent, other.segment, {
    curve: { ...other.curve, [otherSide]: handle(dragged, reachOf(other.curve, otherSide)) },
  });
}

/** How often the line from the first to the last point crosses itself. */
function crossingsOf(shape: Shape): number {
  const places = sketchOf(shape).flatMap(({ rows }) => rows);
  const isLeft = (a: RowProfile, b: RowProfile, c: RowProfile) =>
    Math.sign((b.radius - a.radius) * (c.z - a.z) - (b.z - a.z) * (c.radius - a.radius));
  let count = 0;
  for (let i = 1; i < places.length; i++) {
    const [a, b] = [places[i - 1], places[i]];
    for (let k = i + 2; k < places.length; k++) {
      const [c, d] = [places[k - 1], places[k]];
      if (isLeft(a, b, c) * isLeft(a, b, d) < 0 && isLeft(c, d, a) * isLeft(c, d, b) < 0) count++;
    }
  }
  return count;
}

/** The narrowest row of a side. */
const narrowest = (shape: Shape, segment: number): number =>
  Math.min(...sketchOf(shape)[segment].rows.map(({ radius }) => radius));

/** Whether each side of a changed shape still has room: around the centre line and beside the others. */
const hasRoom = (before: Shape, after: Shape): boolean =>
  before.segments.every((_, segment) => {
    const least = narrowest(before, segment);
    // A curve that is drawn beyond the centre line already may stay there.
    return narrowest(after, segment) >= (least > 0 ? least / 2 : least) - 1e-9;
  }) && crossingsOf(after) <= crossingsOf(before);

/**
 * Joins the sides at a point in another way. A free side that would swing through the centre line or
 * through another side for it has its handle there pulled in. Where that does not help, as an arc has no
 * handles, nothing changes.
 */
export function setJoin(shape: Shape, index: number, join: Join): Shape {
  const joined = (from: Shape) => withNode(from, index, (node) => ({ ...node, join }));
  if (join === 'corner') return joined(asDrawn(shape, index));
  const pulledIn = (share: number) =>
    (['in', 'out'] as const).reduce((next, side) => {
      const free = freeCurveAt(shape, index, side);
      if (free === null) return next;
      const { segment, curve } = free;
      const angle = curve[side]?.angle ?? directionsOf(sketchOf(shape)[segment].curve)[side];
      const end = handle(angle, share * reachOf(curve, side));
      return withSegment(next, segment, { curve: { ...curve, [side]: end } });
    }, shape);
  for (let share = 1; share > 0.01; share /= 2) {
    const made = joined(share === 1 ? shape : pulledIn(share));
    if (hasRoom(shape, made)) return made;
  }
  return shape;
}

/** What keeps the sides at a point from being joined in a way, or null if nothing does. */
export function whyNotJoined(
  shape: Shape,
  index: number,
  join: Join,
): JoinObstacle | { readonly kind: 'no-room' } | null {
  const obstacle = joinObstacle({ shape }, index, join);
  if (obstacle !== null || nodesOf(shape)[index].join === join) return obstacle;
  return setJoin(shape, index, join) === shape ? { kind: 'no-room' } : null;
}

/** Makes a side free, with the curve that it has now. */
function freed(shape: Shape, segment: number): SideCurve {
  if (shape.segments[segment].curve.kind === 'straight')
    return { kind: 'free', out: null, in: null };
  const drawn = sketchOf(shape)[segment].curve;
  const handles = handlesWithin(drawn, 0, 1);
  return { kind: 'free', ...(drawn.length > 4 ? fitted(drawn, handles) : handles) };
}

/**
 * Handles that come closest to a curve which has a curvature of its own at its ends, as two handles
 * cannot draw that. They keep its directions, and only their lengths are sought.
 */
function fitted(curve: Curve, start: { readonly out: Handle; readonly in: Handle }) {
  const placesOn = (one: Curve) =>
    Array.from({ length: 25 }, (_, i): MeridianPoint => sampleCurve(one, i / 24));
  const [from, to] = [curve[0], curve[curve.length - 1]];
  const wanted = placesOn(curve);
  const offOf = (reaches: readonly number[]) => {
    const [out, arriving] = [start.out, start.in].map(({ angle }, i) => {
      const radians = (angle * TURN) / 360;
      const extent = reaches[i] * distanceOf(from, to);
      return { r: extent * Math.sin(radians), z: extent * Math.cos(radians) };
    });
    const made = placesOn([
      from,
      { r: from.r + out.r, z: from.z + out.z },
      { r: to.r - arriving.r, z: to.z - arriving.z },
      to,
    ]);
    return Math.max(distanceToLine(wanted, made), distanceToLine(made, wanted));
  };
  let best = [start.out.reach, start.in.reach];
  let off = offOf(best);
  for (let step = 0.2; step > 0.002; ) {
    const tries = [-step, 0, step].flatMap((a) =>
      [-step, 0, step].map((b) => [a, b].map((by, i) => handle(0, best[i] + by).reach)),
    );
    const offs = tries.map(offOf);
    const least = Math.min(...offs);
    if (least < off) {
      best = tries[offs.indexOf(least)];
      off = least;
    } else step /= 2;
  }
  return { out: handle(start.out.angle, best[0]), in: handle(start.in.angle, best[1]) };
}

/** Less than this, in mm, comes from calculating alone. */
const UNMOVED = 0.01;

/** How far a side is from where another shape has it, both seen from where it begins. */
function sideMove(before: Shape, after: Shape, segment: number): number {
  const [from, to] = [before, after].map((shape) => {
    const { rows } = sketchOf(shape)[segment];
    return rows.map(({ radius, z }) => ({ r: radius, z: z - rows[0].z }));
  });
  return Math.max(distanceToLine(from, to), distanceToLine(to, from));
}

/** By how many mm the fabric of a side is off the length that it is placed by. A height always holds. */
function offPlacement(shape: Shape, segment: number): number {
  const { kind, mm } = shape.segments[segment].placement;
  return kind === 'rise' ? 0 : Math.abs(sketchOf(shape)[segment].fabricMm - mm);
}

/** Which sides take their directions from which: each kind follows those before it. */
const LEADING: readonly SideCurve['kind'][] = ['straight', 'round', 'oval', 'free'];

/**
 * Makes ways to tell sides to stay as they are drawn. What a side is changes only if it does not stay so
 * otherwise, as an oval that has turned. Of the one that is `exchanged` the height or the length alone
 * stays, whichever it is placed by. `off` is by how many mm they are still off, if any.
 */
function keeperOf(before: Shape, kept: readonly number[], exchanged: number | null = null) {
  const waysOf = (side: number): readonly ((shape: Shape) => Shape)[] => {
    const { curve } = before.segments[side];
    const as = (change: Partial<Shape['segments'][number]>) => (shape: Shape) =>
      withSegment(shape, side, change);
    if (side === exchanged) return [as({ placement: before.segments[side].placement })];
    const height = as({ placement: { kind: 'rise', mm: riseOf(before, side) } });
    if (curve.kind === 'straight') return [height];
    const free = as({ curve: freed(before, side) });
    // A free side follows also where the one before could not, and has no curvature of its own.
    const loosen = (shape: Shape) =>
      [side, side + 1].reduce((next, node) => {
        if (node === 0 || node === lastNode(before)) return next;
        const isCorner = sketchOf(before)[node - 1].join === 'corner';
        return withNode(next, node, (one) => ({
          ...one,
          join: isCorner || one.join === 'corner' ? 'corner' : 'smooth',
        }));
      }, shape);
    if (curve.kind === 'free') return [height, free, loosen];
    if (curve.kind === 'oval') return [free, height, loosen];
    const own = as({ curve: { ...curve, bend: bendOf(sketchOf(before)[side].curve) } });
    return [own, free, height, loosen];
  };
  const rankOf = (side: number) => LEADING.indexOf(before.segments[side].curve.kind);
  const sides = kept
    .map((side) => ({ side, ways: waysOf(side), rank: rankOf(side) }))
    .toSorted((a, b) => a.rank - b.rank);
  const offOf = (shape: Shape, side: number) =>
    side === exchanged ? offPlacement(shape, side) : sideMove(before, shape, side);
  /** Places the sides by their lengths again that were placed so. One that cannot have it keeps its height. */
  const placedAgain = (made: Shape) =>
    sides.reduce((shape, { side }) => {
      const { placement } = before.segments[side];
      if (shape.segments[side].placement.kind === placement.kind) return shape;
      const same = withSegment(shape, side, { placement });
      const isMet = offPlacement(same, side) <= offPlacement(before, side) + UNMOVED;
      return isMet ? same : shape;
    }, made);

  return (after: Shape): { readonly shape: Shape; readonly off: number } => {
    let shape = after;
    const left = sides.map(({ side, ways }) => ({ side, ways: [...ways] }));
    for (;;) {
      const next = left.find(({ side, ways }) => ways.length > 0 && offOf(shape, side) > UNMOVED);
      const way = next?.ways.shift();
      if (next === undefined || way === undefined) break;
      shape = way(shape);
    }
    const off = Math.max(...sides.map(({ side }) => offOf(shape, side)));
    return { shape: placedAgain(shape), off: off > UNMOVED ? off : 0 };
  };
}

/** Less of a bend than this would hardly show, in degrees. */
const SMALLEST_BEND = 2;

/** Directions that differ by less than this many degrees are one. */
const SAME_DIRECTION = 0.02;

/** The bend of an arc that stands out by some mm from the line between its ends. */
const bendFor = (mm: number, chord: number): number => (2 * Math.atan2(2 * mm, chord) * 360) / TURN;

/** How far a nearly straight side has to stand out, in mm, to be seen to be an arc. */
const LEAST_BULGE = 3;
/** A short one stands out less, as it bends by no more than this many degrees for it. */
const SHORT_BEND = 30;
/** A side that bends by this many degrees is no longer nearly straight. */
const CLEARLY_BENT = 5;

/** The curves of a kind that come close to how a side is drawn, or run on into the ones beside it. */
function curvesLike(shape: Shape, segment: number, kind: SideCurve['kind']): readonly SideCurve[] {
  if (kind === 'straight') return [{ kind }];
  if (kind === 'free') return [freed(shape, segment)];
  if (kind === 'oval')
    return [
      { kind, bulges: 'outward' },
      { kind, bulges: 'inward' },
    ];
  const { curve, rows } = sketchOf(shape)[segment];
  const [start, end] = [curve[0], curve[curve.length - 1]];
  const [chord, direction] = [distanceOf(start, end), directionOf(start, end)];
  const aside = rows.map(({ radius, z }) => {
    const radians = (direction * TURN) / 360;
    return (radius - start.r) * Math.cos(radians) - (z - start.z) * Math.sin(radians);
  });
  const nearest = bendFor(Math.max(0, ...aside) + Math.min(0, ...aside), chord);
  const least = Math.max(SMALLEST_BEND, Math.min(SHORT_BEND, bendFor(LEAST_BULGE, chord)));
  const isBent = Math.abs(nearest) >= Math.min(CLEARLY_BENT, least);
  const { out, in: arriving } = directionsOf(curve);
  const onward = [out - direction, direction - arriving].map(normalAngle);
  return [...(isBent ? [nearest, ...onward] : []), least, -least]
    .filter((bend) => Math.abs(bend) >= SMALLEST_BEND && Math.abs(bend) <= LARGEST_BEND)
    .map((bend) => ({ kind, bend }));
}

/** For one corner less a side may be this much further off, as a share of its length and in mm. */
const WORTH_OF_SMOOTH = { share: 0.05, most: 3 };
/** The same for each degree less that it turns at the corners. It decides between bulging in and out. */
const WORTH_OF_DEGREE = 0.01;

/**
 * Draws a side as another kind of curve, as close to how it was as that kind comes. Nothing changes where
 * `whyNotCurved` has a reason.
 */
export const setCurve = (shape: Shape, segment: number, kind: SideCurve['kind']): Shape =>
  kind === shape.segments[segment].curve.kind
    ? shape
    : exchanged(shape, segment, curvesLike(shape, segment, kind));

/** The curve of an arc or an oval that bulges to the other side. */
function turnedCurve(shape: Shape, segment: number): SideCurve | null {
  const { curve } = shape.segments[segment];
  if (curve.kind === 'round') return { ...curve, bend: -bendOf(sketchOf(shape)[segment].curve) };
  if (curve.kind !== 'oval') return null;
  return { ...curve, bulges: curve.bulges === 'inward' ? 'outward' : 'inward' };
}

/** Lets an arc or an oval bulge to the other side, unless `whyNotTurned` has a reason. */
export function turnOver(shape: Shape, segment: number): Shape {
  const curve = turnedCurve(shape, segment);
  return curve === null ? shape : exchanged(shape, segment, [curve]);
}

/** Whether a side can be another kind of curve without running through the centre line or another side. */
export const hasRoomFor = (shape: Shape, segment: number, kind: SideCurve['kind']): boolean =>
  kind === shape.segments[segment].curve.kind ||
  canExchange(shape, segment, curvesLike(shape, segment, kind));

/** Whether an arc or an oval has as much room on its other side. */
export function hasRoomToTurn(shape: Shape, segment: number): boolean {
  const curve = turnedCurve(shape, segment);
  return curve === null || canExchange(shape, segment, [curve]);
}

const canExchange = (shape: Shape, segment: number, curves: readonly SideCurve[]): boolean =>
  [shape, measurePlacement(shape, segment, 'rise')].some(
    (from) => !exchanges(from, segment, curves).next().done,
  );

/**
 * Gives a side the one of some curves that comes closest to how it is drawn. The others stay as they are
 * drawn. Where the side cannot run on smoothly into one of those, there is a corner. A fixed fabric
 * length stays, unless none of the curves can have it. Then the height is fixed instead.
 */
function exchanged(shape: Shape, segment: number, curves: readonly SideCurve[]): Shape {
  const byHeight = () => closest(measurePlacement(shape, segment, 'rise'), segment, curves);
  return closest(shape, segment, curves) ?? byHeight() ?? shape;
}

/** The shape with the one of some curves that comes closest, or null if none of them has room. */
function closest(shape: Shape, segment: number, curves: readonly SideCurve[]): Shape | null {
  const nodes = [segment, segment + 1].filter((node) => node > 0 && node < lastNode(shape));
  let best = { shape, off: Number.POSITIVE_INFINITY, cost: Number.POSITIVE_INFINITY };
  for (const { shape: made, off, price } of exchanges(shape, segment, curves)) {
    if (best.off === 0 && price > best.cost) break;
    const degrees = nodes.reduce((sum, node) => sum + turnAt(made, node), 0);
    const cost = sideMove(shape, made, segment) + price + WORTH_OF_DEGREE * degrees;
    if (off !== best.off ? off < best.off : cost < best.cost - UNMOVED) {
      best = { shape: made, off, cost };
    }
  }
  if (best.cost === Number.POSITIVE_INFINITY) return null;
  return nodes.reduce(
    (next, node) => withSmoothAt(shape, next, node),
    withJoinsOf(shape, best.shape),
  );
}

/** The ways to give a side one of some curves that has room, by what the joins that are lost for it cost. */
function* exchanges(shape: Shape, segment: number, curves: readonly SideCurve[]) {
  const nodes = [segment, segment + 1];
  const isInner = (node: number) => node > 0 && node < lastNode(shape);
  /** The join at an end, and what is left of it where that cannot be kept. */
  const [atStart, atEnd] = nodes.map((node): readonly Join[] => {
    const all: readonly Join[] = ['extra-smooth', 'smooth', 'corner'];
    const { join } = nodesOf(shape)[node];
    return isInner(node) ? all.slice(all.indexOf(join)) : [join];
  });
  const [start, end] = nodes.map((node) => positionsOf(shape)[node]);
  const length = distanceOf(start, end);
  const { share, most } = WORTH_OF_SMOOTH;
  /** What it costs to lose one degree of smoothness. A join that waits to hold again is worth any curve. */
  const [priceAtStart, priceAtEnd] = nodes.map((node) => {
    const isWaiting = isInner(node) && sketchOf(shape)[node - 1].join !== nodesOf(shape)[node].join;
    return isWaiting ? length : Math.min(most, share * length);
  });
  const joins = atStart
    .flatMap((first, i) =>
      atEnd.map((second, k) => ({
        joins: [first, second],
        price: i * priceAtStart + k * priceAtEnd,
      })),
    )
    .toSorted((a, b) => a.price - b.price);
  const drawn = asDrawn(shape, ...nodes);
  const keepOthers = keeperOf(shape, [...shape.segments.keys()], segment);

  const least = Math.min(0, narrowest(shape, segment)) - 1e-9;
  const crossings = crossingsOf(shape);

  for (const { joins: wanted, price } of joins) {
    const joined = nodes.reduce(
      (next, node, i) => withNode(next, node, (one) => ({ ...one, join: wanted[i] })),
      drawn,
    );
    for (const curve of curves) {
      const { shape: made, off } = keepOthers(withSegment(joined, segment, { curve }));
      const sketch = sketchOf(made);
      const isJoined = nodes.every(
        (node, i) => !isInner(node) || sketch[node - 1].join === wanted[i],
      );
      // An arc that follows the side beside it can bend another way than it was to.
      const isAsked =
        curve.kind !== 'round' ||
        Math.abs(bendOf(sketch[segment].curve) - curve.bend) < SAME_DIRECTION;
      if (
        !isJoined ||
        !isAsked ||
        offPlacement(made, segment) > offPlacement(shape, segment) + UNMOVED
      )
        continue;
      const hasRoom = narrowest(made, segment) >= least && crossingsOf(made) <= crossings;
      if (hasRoom) yield { shape: made, off, price };
    }
  }
}

/** Whether the first parts of two shapes look the same, with all that is spread along them. */
function isDrawnAlike(a: Shape, b: Shape, count: number): boolean {
  const [before, after] = [a, b].map((shape) => sketchOf(shape).slice(0, count));
  return before.every(({ rows }, segment) => {
    const others = after[segment]?.rows;
    if (others === undefined || sideMove(a, b, segment) > HARDLY_SEEN) return false;
    return [0, 0.25, 0.5, 0.75, 1].every((share) => {
      const [one, other] = [rows, others].map((all) => all[Math.round(share * (all.length - 1))]);
      const isNear = (key: keyof RowProfile, by: number) => Math.abs(one[key] - other[key]) <= by;
      const isShaped = (['aspect', 'squareness', 'fullness'] as const).every((key) =>
        isNear(key, 0.02),
      );
      const isAtEnd = share % 1 === 0;
      const isPlaced = (['radius', 'z'] as const).every((key) => !isAtEnd || isNear(key, UNMOVED));
      return isShaped && isPlaced && isNear('x', HARDLY_SEEN) && isNear('y', HARDLY_SEEN);
    });
  });
}

/**
 * A shape with its first parts drawn as in another one, whatever an edit of the rest has done to them. A
 * free side after them takes on their direction. Any other that no longer meets them smoothly meets them
 * at a corner. Null if they cannot stay, as extra fabric or an outline eases over the point behind them,
 * or if it has fewer parts.
 */
export function withPartsOf(from: Shape, shape: Shape, count: number): Shape | null {
  if (shape.segments.length < count) return null;
  const isKept = (one: Shape) => isDrawnAlike(from, one, count);
  if (count === 0 || isKept(shape)) return shape;
  const keep = keeperOf(from, [...from.segments.keys()].slice(0, count));
  const drawn = asDrawn(shape, count);
  const parted: Shape = {
    ...drawn,
    tip: from.tip,
    segments: drawn.segments.map((segment, i) =>
      i < count ? { ...from.segments[i], name: segment.name } : segment,
    ),
  };
  const next = shape.segments[count]?.curve;
  const { angle } = handle(directionsOf(sketchOf(from)[count - 1].curve).in, 1);
  const directed =
    next?.kind === 'free'
      ? withSegment(parted, count, {
          curve: { ...next, out: { angle, reach: reachOf(next, 'out') } },
        })
      : parted;
  const { join } = nodesOf(shape)[count];
  const all: readonly Join[] = ['extra-smooth', 'smooth', 'corner'];
  for (const wanted of all.slice(all.indexOf(join))) {
    const start = wanted === 'corner' ? parted : directed;
    const made = keep(withNode(start, count, (node) => ({ ...node, join: wanted }))).shape;
    if (isKept(made) && (wanted === 'corner' || hasRoom(shape, made))) return made;
  }
  return null;
}

/** By how many degrees the side turns at an inner node. */
function turnAt(shape: Shape, node: number): number {
  const [arriving, leaving] = sketchOf(shape).slice(node - 1);
  return Math.abs(normalAngle(directionsOf(leaving.curve).out - directionsOf(arriving.curve).in));
}

/** Joins two sides smoothly that come to run on into each other, and did not in another shape. */
function withSmoothAt(before: Shape, shape: Shape, node: number): Shape {
  if (sketchOf(shape)[node - 1].join !== 'corner') return shape;
  if (turnAt(shape, node) > SAME_DIRECTION || turnAt(before, node) <= SAME_DIRECTION) return shape;
  const smooth = withNode(shape, node, (one) => ({ ...one, join: 'smooth' }));
  const isAlike = shape.segments.every((_, side) => sideMove(shape, smooth, side) <= UNMOVED);
  return isAlike && sketchOf(smooth)[node - 1].join === 'smooth' ? smooth : shape;
}

/** Asks for the joins of another shape again wherever that changes nothing yet, so that they can return. */
const withJoinsOf = (from: Shape, shape: Shape): Shape =>
  nodesOf(from).reduce((next, { join }, index) => {
    if (nodesOf(next)[index].join === join) return next;
    const asked = withNode(next, index, (node) => ({ ...node, join }));
    const isAlike = shape.segments.every(
      (_, segment) =>
        sketchOf(asked)[segment].join === sketchOf(next)[segment].join &&
        sideMove(next, asked, segment) <= UNMOVED,
    );
    return isAlike ? asked : next;
  }, shape);

/** Gives a side another curve between the same places. A fixed fabric length becomes the new one. */
export function reshaped(shape: Shape, segment: number, curve: SideCurve): Shape {
  const { kind } = shape.segments[segment].placement;
  const placed = withSegment(shape, segment, {
    placement: { kind: 'rise', mm: riseOf(shape, segment) },
    curve,
  });
  return kind === 'rise' ? placed : measurePlacement(placed, segment, kind);
}

/** The side to which an arc or an oval bulges, null for other curves. */
export function bulgeOf(shape: Shape, segment: number): 'outward' | 'inward' | null {
  const { curve } = shape.segments[segment];
  if (curve.kind === 'oval') return curve.bulges;
  if (curve.kind !== 'round') return null;
  return bendOf(sketchOf(shape)[segment].curve) < 0 ? 'inward' : 'outward';
}

/** The bend that an arc is drawn with, and whether it is its own or that of a side it runs on from. */
export function arcOf(shape: Shape, segment: number) {
  const { curve } = shape.segments[segment];
  if (curve.kind !== 'round') return null;
  const bend = bendOf(sketchOf(shape)[segment].curve);
  const other = curve.bend > 0 ? curve.bend - 1 : curve.bend + 1;
  const bent = withSegment(shape, segment, { curve: { ...curve, bend: other } });
  return { bend, isOwn: Math.abs(bendOf(sketchOf(bent)[segment].curve) - bend) > 0.5 };
}

/** An oval between two nodes on one level or of one size is a straight line. */
export function canBeOval(shape: Shape, segment: number): boolean {
  const [from, to] = positionsOf(shape).slice(segment);
  return Math.abs(to.r - from.r) >= 0.1 && Math.abs(to.z - from.z) >= 0.1;
}

/** Splits a side at a share of its curve into two that draw the same. */
function splitCurve(
  shape: Shape,
  segment: number,
  t: number,
): { at: MeridianPoint; curves: readonly [SideCurve, SideCurve]; join: Join } {
  const { curve } = shape.segments[segment];
  const drawn = sketchOf(shape)[segment].curve;
  const middle = sampleCurve(drawn, t);
  if (curve.kind === 'straight') return { at: middle, curves: [curve, curve], join: 'corner' };
  if (curve.kind === 'round') {
    const bend = bendOf(drawn);
    const [start, end] = [drawn[0], drawn[drawn.length - 1]];
    const radians = (bend * TURN) / 360;
    const length =
      Math.abs(bend) < 1e-6
        ? t * distanceOf(start, end)
        : (distanceOf(start, end) * Math.sin(radians * t)) / Math.sin(radians);
    const direction = ((directionOf(start, end) + bend * (1 - t)) * TURN) / 360;
    const at = {
      r: start.r + length * Math.sin(direction),
      z: start.z + length * Math.cos(direction),
    };
    const part = (share: number) => ({ ...curve, bend: bend * share });
    return { at, curves: [part(t), part(1 - t)], join: 'smooth' };
  }
  const part = (from: number, to: number): SideCurve => ({
    kind: 'free',
    ...handlesWithin(drawn, from, to),
  });
  return { at: middle, curves: [part(0, t), part(t, 1)], join: 'smooth' };
}

/** The furthest that one of some places is from a line, in mm. */
function distanceToLine(places: readonly MeridianPoint[], line: readonly MeridianPoint[]): number {
  const toPiece = (place: MeridianPoint, a: MeridianPoint, b: MeridianPoint) => {
    const [dr, dz] = [b.r - a.r, b.z - a.z];
    const along = ((place.r - a.r) * dr + (place.z - a.z) * dz) / (dr ** 2 + dz ** 2 || 1);
    const t = Math.min(1, Math.max(0, along));
    return Math.hypot(a.r + t * dr - place.r, a.z + t * dz - place.z);
  };
  return Math.max(
    ...places.map((place) =>
      Math.min(...line.slice(1).map((other, i) => toPiece(place, line[i], other))),
    ),
  );
}

/** The furthest that a row of one shape is from the side of another, in mm. */
function distanceBetween(from: Shape, to: Shape): number {
  const [places, line] = [from, to].map((shape) =>
    sketchOf(shape).flatMap(({ rows }) => rows.map(({ radius, z }) => ({ r: radius, z }))),
  );
  return distanceToLine(places, line);
}

/** A shape that moves by less than this, in mm, looks the same. */
const HARDLY_SEEN = 0.5;

/**
 * Adds a node on a segment, at a place between 0 and 1 along it, and keeps the shape. Both parts of an
 * oval become free sides, as neither is a quarter of an ellipse.
 *
 * The sides beside it turn towards the new ones, depending on what those are and how they are joined.
 * So several ways to say the same curve are tried, from the one that keeps most of the design on.
 */
export function addNode(before: Shape, segment: number, at: number): Shape {
  const sketch = sketchOf(before);
  const { rows, curve: drawn } = sketch[segment];
  const step = Math.min(rows.length - 2, Math.max(1, Math.round(at * (rows.length - 1))));
  const share = step / (rows.length - 1);
  const row = rows[step];
  const split = splitCurve(before, segment, share);
  const [start, end] = positionsOf(before).slice(segment);

  const added: DesignNode = {
    // A curve can cross the centre line, but no row can.
    circumferenceMm: TURN * Math.max(0, split.at.r),
    join: split.join,
    section: { aspect: row.aspect, squareness: row.squareness },
    offset: { x: row.x, y: row.y },
    fullness: row.fullness,
  };
  const { kind } = before.segments[segment].curve;
  const canTurn = kind === 'round' || kind === 'oval';
  const isInner = (node: number) => node > 0 && node < lastNode(before);
  /** Joins at the ends that are out of reach. They can stay that, or become what is drawn. */
  const unmet = [segment, segment + 1].filter(
    (node) => canTurn && isInner(node) && nodesOf(before)[node].join !== sketch[node - 1].join,
  );
  const joinedAsDrawn = (shape: Shape, nodes: readonly number[]) =>
    nodes.reduce(
      (next, node) => withNode(next, node, (one) => ({ ...one, join: sketch[node - 1].join })),
      shape,
    );
  const splitIn = (shape: Shape, curves: readonly [SideCurve, SideCurve]): Shape => {
    const whole = shape.segments[segment];
    const rise = (mm: number): Placement => ({ kind: 'rise', mm });
    const next: Shape = {
      ...shape,
      segments: shape.segments.toSpliced(
        segment,
        1,
        { ...whole, placement: rise(split.at.z - start.z), curve: curves[0], to: added },
        { ...whole, name: null, placement: rise(end.z - split.at.z), curve: curves[1] },
      ),
    };
    if (whole.placement.kind === 'rise') return next;
    const measured = measurePlacement(next, segment, 'fabricLength');
    return measurePlacement(measured, segment + 1, 'fabricLength');
  };

  const shape = asDrawn(before, segment, segment + 1);
  const ways = [unmet, unmet.slice(0, 1), unmet.slice(1), []].map(
    (nodes) => () => splitIn(joinedAsDrawn(shape, nodes), split.curves),
  );
  // An arc or an oval that turned towards the whole side cannot be told to stay so, a free one can.
  const asFree = (from: Shape) => () => {
    const beside = [segment - 1, segment + 1].filter((other) =>
      ['round', 'oval'].includes(before.segments[other]?.curve.kind),
    );
    const freeBeside = beside.reduce(
      (next, other) => reshaped(next, other, freed(before, other)),
      joinedAsDrawn(
        asDrawn(from, segment - 1, segment, segment + 1, segment + 2),
        [segment, segment + 1].filter(isInner),
      ),
    );
    const part = (from: number, to: number): SideCurve => ({
      kind: 'free',
      ...handlesWithin(drawn, from, to),
    });
    return splitIn(
      freeBeside,
      kind === 'straight' ? split.curves : [part(0, share), part(share, 1)],
    );
  };
  // A curved side can have a fixed length at two heights, and may come out at the other one.
  const byHeight = [segment - 1, segment, segment + 1]
    .filter((other) => before.segments[other] !== undefined)
    .reduce((next, other) => measurePlacement(next, other, 'rise'), before);
  let best = { shape: before, mm: Number.POSITIVE_INFINITY };
  for (const way of [...ways, asFree(before), asFree(byHeight)]) {
    const made = way();
    const mm = distanceBetween(before, made);
    if (mm < HARDLY_SEEN) return made;
    if (mm < best.mm) best = { shape: made, mm };
  }
  return best.shape;
}

/** How far a new part goes on, in mm. */
const NEW_PART = 50;

/** Whether there is a last round at the end of the work, which more of it can follow. */
export const canAddPart = (shape: Shape): boolean => sizeOf(shape, lastNode(shape)) > 0;

/** Goes on from the end of the last part, the way that it runs there. */
export function addPart(shape: Shape): Shape {
  const last = lastNode(shape);
  const { r } = positionsOf(shape)[last];
  const direction = (directionsOf(sketchOf(shape)[last - 1].curve).in * TURN) / 360;
  // One that narrows stays open.
  const end = Math.max(r / 2, r + NEW_PART * Math.sin(direction));
  const from = nodesOf(shape)[last];
  const cornered = withNode(shape, last, (node) => ({ ...node, join: 'corner' }));
  return {
    ...cornered,
    segments: [
      ...cornered.segments,
      {
        name: null,
        placement: { kind: 'rise', mm: NEW_PART * Math.cos(direction) },
        curve: { kind: 'straight' },
        to: { ...from, circumferenceMm: TURN * end, join: 'corner', fullness: 0 },
      },
    ],
  };
}

export const canRemoveNode = (shape: Shape): boolean => shape.segments.length > 1;

/**
 * Removes a node and joins its neighbours by one side that leaves them the way they were left. It is
 * called what the later of the two sides was, as it ends like that.
 */
export function removeNode(before: Shape, index: number): Shape {
  const { segments } = before;
  if (index === 0) return { ...before, tip: segments[0].to, segments: segments.slice(1) };
  if (index === lastNode(before)) return { ...before, segments: segments.slice(0, -1) };
  const shape = asDrawn(before, index - 1, index, index + 1);
  const [first, second] = shape.segments.slice(index - 1);
  const joined: Shape = {
    ...shape,
    segments: shape.segments.toSpliced(index - 1, 2, {
      ...first,
      ...second,
      name: second.name ?? first.name,
      placement: { kind: 'rise', mm: riseOf(shape, index - 1) + riseOf(shape, index) },
      curve: mergeCurves(shape, index),
      to: second.to,
    }),
  };
  const isLocked = [first, second].every(({ placement }) => placement.kind === 'fabricLength');
  return isLocked ? measurePlacement(joined, index - 1, 'fabricLength') : joined;
}

/**
 * Removes a part. The next one begins where it began, and ends where it did. The last one takes its end
 * with it, and the first one its beginning.
 */
export const removePart = (shape: Shape, segment: number): Shape =>
  removeNode(shape, segment === 0 ? 0 : segment + 1);

function mergeCurves(shape: Shape, index: number): SideCurve {
  const [first, second] = shape.segments.slice(index - 1).map(({ curve }) => curve);
  if (first.kind === 'straight' && second.kind === 'straight') return first;
  if (first.kind === 'round' && second.kind === 'round') {
    const bend = Math.max(-LARGEST_BEND, Math.min(LARGEST_BEND, first.bend + second.bend));
    return { kind: 'round', bend };
  }
  const handles = (segment: number) => {
    const free = shape.segments[segment].curve.kind !== 'straight';
    return free ? handlesWithin(sketchOf(shape)[segment].curve, 0, 1) : { out: null, in: null };
  };
  return { kind: 'free', out: handles(index - 1).out, in: handles(index).in };
}

export const setSection = (
  shape: Shape,
  index: number,
  change: Partial<DesignNode['section']>,
): Shape =>
  withNode(shape, index, (node) => ({ ...node, section: { ...node.section, ...change } }));

export function setSectionEverywhere(shape: Shape, section: Partial<DesignNode['section']>): Shape {
  return nodesOf(shape).reduce((next, _, index) => setSection(next, index, section), shape);
}

export const setOffset = (shape: Shape, index: number, change: { x?: number; y?: number }): Shape =>
  withNode(shape, index, (node) => ({ ...node, offset: { ...node.offset, ...change } }));

export const setFullness = (shape: Shape, index: number, fullness: number): Shape =>
  withNode(shape, index, (node) => ({ ...node, fullness }));

export const sizeOf = (shape: Shape, index: number): number =>
  nodesOf(shape)[index].circumferenceMm;
