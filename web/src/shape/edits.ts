import {
  type Curve,
  type CurveSample,
  type Design,
  type DesignNode,
  directionsOf,
  type Join,
  LARGEST_BEND,
  type MeridianPoint,
  type SideCurve,
  sampleCurve,
} from '@spiral-crochet/core';
import {
  circumferenceOf,
  nodesOf,
  normalAngle,
  type Placement,
  positionsOf,
  type Shape,
  type Side,
  sketchOf,
  withCircumference,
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

/** Whether a part stays as wide at its end as where it begins, apart from what cannot be measured. */
export const isEven = (shape: Shape, segment: number): boolean =>
  shape.segments[segment].keepsWidth !== false &&
  sizeOf(shape, segment) > 0 &&
  Math.abs(sizeOf(shape, segment) - sizeOf(shape, segment + 1)) < 0.05;

/** The nodes that take on the size of one of them, so that even parts next to it stay even. */
function evenWith(shape: Shape, index: number, directions: readonly (1 | -1)[]) {
  const isHeld = (segment: number) =>
    shape.segments[segment] !== undefined && isEven(shape, segment);
  const nodes = [index];
  for (const by of directions) {
    for (let node = index; isHeld(by === 1 ? node : node - 1); node += by) nodes.push(node + by);
  }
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
    const along = index === last ? evenWith(shape, index, [1]) : [index];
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
  withNode(shape, index, (node) => withCircumference(node, circumferenceMm));

/** Changes a size, and with it those that even parts have in common with it. */
export const resizeEven = (shape: Shape, index: number, circumferenceMm: number): Shape =>
  evenWith(shape, index, [1, -1]).reduce(
    (next, node) => resizeNode(next, node, circumferenceMm),
    shape,
  );

/** Makes the end of a part as wide as where it begins, to stay so. */
export function makeEven(shape: Shape, segment: number): Shape {
  const { keepsWidth: _, ...kept } = shape.segments[segment];
  const held = { ...shape, segments: shape.segments.with(segment, kept) };
  return resizeEven(held, segment + 1, sizeOf(shape, segment));
}

/** Lets the ends of a part differ in size, also while they do not. */
export const letGo = (shape: Shape, segment: number): Shape =>
  withSegment(shape, segment, { keepsWidth: false });

/** Changes the distance between two nodes and moves everything behind them along. */
export const spaceNodes = (shape: Shape, segment: number, mm: number): Shape => {
  const { placement } = shape.segments[segment];
  return withSegment(shape, segment, { placement: { ...placement, mm } });
};

/** Gives a part a length along the fabric, whichever way it is measured. */
export function setFabricLength(shape: Shape, segment: number, mm: number): Shape {
  const { kind } = shape.segments[segment].placement;
  const measured = spaceNodes(measurePlacement(shape, segment, 'fabricLength'), segment, mm);
  return kind === 'rise' ? measurePlacement(measured, segment, kind) : measured;
}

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

/** The handle that bends a free side at one of its nodes, or null if the side is not free. */
export function drawnHandle(shape: Shape, index: number, side: Side) {
  const free = freeCurveAt(shape, index, side);
  if (free === null) return null;
  const drawn = sketchOf(shape)[free.segment].curve;
  const [start, end] = [drawn[0], drawn[drawn.length - 1]];
  const from = side === 'in' ? end : start;
  const angle = directionsOf(drawn)[side];
  const length = reachOf(free.curve, side) * distanceOf(start, end);
  const extent = side === 'in' ? -length : length;
  const radians = (angle * TURN) / 360;
  const to = {
    r: from.r + extent * Math.sin(radians),
    z: from.z + extent * Math.cos(radians),
  };
  return { from, to, angle, length };
}

/**
 * Bends a free side at one of its nodes by moving the end of its handle. Where it runs smoothly into
 * another free side, that one turns along. Next to any other side only the length can change.
 */
export function moveHandle(shape: Shape, index: number, side: Side, to: MeridianPoint): Shape {
  const free = freeCurveAt(shape, index, side);
  const drawn = drawnHandle(shape, index, side);
  if (free === null || drawn === null) return shape;
  const { from, angle } = drawn;
  const positions = positionsOf(shape);
  const chord = distanceOf(positions[free.segment], positions[free.segment + 1]);
  const dragged = side === 'in' ? directionOf(to, from) : directionOf(from, to);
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

export const setJoin = (shape: Shape, index: number, join: Join): Shape =>
  withNode(join === 'corner' ? asDrawn(shape, index) : shape, index, (node) => ({
    ...node,
    join,
  }));

/** Makes a side free, with the curve that it has now. */
function freed(shape: Shape, segment: number): SideCurve {
  if (shape.segments[segment].curve.kind === 'straight')
    return { kind: 'free', out: null, in: null };
  return { kind: 'free', ...handlesWithin(sketchOf(shape)[segment].curve, 0, 1) };
}

export function setCurve(shape: Shape, segment: number, kind: SideCurve['kind']): Shape {
  const before = shape.segments[segment].curve;
  if (kind === before.kind) return shape;
  const isInward = bulgeOf(shape, segment) === 'inward';
  const curves: Record<SideCurve['kind'], () => SideCurve> = {
    straight: () => ({ kind: 'straight' }),
    round: () => ({ kind: 'round', bend: isInward ? -30 : 30 }),
    oval: () => ({ kind: 'oval', bulges: isInward ? 'inward' : 'outward' }),
    free: () => freed(shape, segment),
  };
  return reshaped(asDrawn(shape, segment, segment + 1), segment, curves[kind]());
}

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

/** The furthest that a row of one shape is from the side of another, in mm. */
function distanceBetween(from: Shape, to: Shape): number {
  const [places, others] = [from, to].map((shape) =>
    sketchOf(shape).flatMap(({ rows }) => rows.map(({ radius, z }) => ({ r: radius, z }))),
  );
  const toLine = (place: MeridianPoint, a: MeridianPoint, b: MeridianPoint) => {
    const [dr, dz] = [b.r - a.r, b.z - a.z];
    const along = ((place.r - a.r) * dr + (place.z - a.z) * dz) / (dr ** 2 + dz ** 2 || 1);
    const t = Math.min(1, Math.max(0, along));
    return Math.hypot(a.r + t * dr - place.r, a.z + t * dz - place.z);
  };
  return Math.max(
    ...places.map((place) =>
      Math.min(...others.slice(1).map((other, i) => toLine(place, others[i], other))),
    ),
  );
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
    size: { kind: 'circumference', mm: TURN * Math.max(0, split.at.r) },
    join: split.join,
    section: {
      aspect: row.aspect,
      squareness: row.squareness,
      lobeDepth: row.lobeDepth,
      twist: (row.twist * 360) / TURN,
    },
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

/** Whether the work goes through a hole at its end, where more of it can follow. */
export const canAddPart = (shape: Shape): boolean =>
  shape.end === 'open' && sizeOf(shape, lastNode(shape)) > 0;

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
        to: { ...withCircumference(from, TURN * end), join: 'corner', fullness: 0 },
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
  circumferenceOf(nodesOf(shape)[index]);
