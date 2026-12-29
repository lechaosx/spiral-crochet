import type { MeridianPoint } from '@spiral-crochet/core';
import {
  type Handle,
  handleOf,
  nodesOf,
  normalAngle,
  positionsOf,
  type Shape,
  withHandle,
  withNode,
} from './nodes.ts';

/**
 * What the curve between two nodes is. It is recognised from the curve and not stored. `bend` is the
 * angle between the straight line and the curve at its start, positive if it bulges outward.
 */
export type SectionForm =
  | { readonly kind: 'straight' }
  | { readonly kind: 'round'; readonly bend: number }
  /** A quarter of an ellipse, with its ends along the axis and at right angles to it. */
  | { readonly kind: 'oval'; readonly bulges: 'outward' | 'inward'; readonly isCircle: boolean }
  | { readonly kind: 'free' };

const DEGREES = 180 / Math.PI;
const ANGLE_TOLERANCE = 0.5;
/** Largest bend at which a single curve still looks like a circle: its radius is off by 0.3 %. */
export const LARGEST_BEND = 60;
export const SMALLEST_BEND = 2;

/** Length of the handles, over the distance of the nodes, that make a curve an arc of a circle. */
const arcReach = (bend: number) => 1 / (3 * Math.cos(bend / 2 / DEGREES) ** 2);
/** The same for a quarter of an ellipse, over its half axis. */
const OVAL_REACH = (4 / 3) * Math.tan(Math.PI / 8);

/** Direction and distance from one place to another, in the terms of handles. */
function chordOf(from: MeridianPoint, to: MeridianPoint) {
  const [dr, dz] = [to.r - from.r, to.z - from.z];
  return { dr, dz, angle: Math.atan2(dr, dz) * DEGREES, length: Math.hypot(dr, dz) };
}

type Chord = ReturnType<typeof chordOf>;

/** Handles of the quarter ellipse between two places; null if one is level with the other. */
function ovalHandles({ dr, dz, length }: Chord, bulges: 'outward' | 'inward') {
  if (Math.abs(dr) < 0.1 || Math.abs(dz) < 0.1) return null;
  const across: Handle = { angle: dr > 0 ? 90 : -90, reach: (OVAL_REACH * Math.abs(dr)) / length };
  const along: Handle = { angle: dz > 0 ? 0 : 180, reach: (OVAL_REACH * Math.abs(dz)) / length };
  // Bulging outward, a widening curve goes sideways first and a narrowing one last.
  return dr > 0 === (bulges === 'outward')
    ? { out: across, in: along }
    : { out: along, in: across };
}

const isSameHandle = (a: Handle, b: Handle) =>
  Math.abs(normalAngle(a.angle - b.angle)) < ANGLE_TOLERANCE &&
  Math.abs(a.reach - b.reach) < 0.02 * b.reach;

export function formOf(shape: Shape, segment: number): SectionForm {
  const nodes = nodesOf(shape);
  const positions = positionsOf(shape);
  const chord = chordOf(positions[segment], positions[segment + 1]);
  const straight = { angle: chord.angle, reach: 1 / 3 };
  const start = handleOf(nodes[segment], 'out') ?? straight;
  const end = handleOf(nodes[segment + 1], 'in') ?? straight;
  const bend = normalAngle(start.angle - chord.angle);
  const endBend = normalAngle(chord.angle - end.angle);
  if (Math.abs(bend) < ANGLE_TOLERANCE && Math.abs(endBend) < ANGLE_TOLERANCE) {
    return { kind: 'straight' };
  }
  for (const bulges of ['outward', 'inward'] as const) {
    const oval = ovalHandles(chord, bulges);
    if (oval && isSameHandle(start, oval.out) && isSameHandle(end, oval.in)) {
      const isCircle = Math.abs(Math.abs(chord.dr) - Math.abs(chord.dz)) < 0.01 * chord.length;
      return { kind: 'oval', bulges, isCircle };
    }
  }
  const isArc =
    Math.abs(bend - endBend) < ANGLE_TOLERANCE &&
    Math.abs(start.reach - arcReach(bend)) < 0.01 &&
    Math.abs(end.reach - arcReach(bend)) < 0.01;
  return isArc ? { kind: 'round', bend } : { kind: 'free' };
}

export const canBeOval = (shape: Shape, segment: number): boolean => {
  const positions = positionsOf(shape);
  return ovalHandles(chordOf(positions[segment], positions[segment + 1]), 'outward') !== null;
};

/**
 * Turns the curve between two nodes into a form. Smooth nodes stay smooth where they can: their other
 * side turns along, unless it is straight. Then this side follows it, or the node becomes a corner.
 */
export function withForm(shape: Shape, segment: number, form: SectionForm): Shape {
  if (form.kind === 'free') return shape;
  const nodes = nodesOf(shape);
  const positions = positionsOf(shape);
  const chord = chordOf(positions[segment], positions[segment + 1]);
  const last = nodes.length - 1;

  /** Direction that the straight part on the other side of a node gives it. */
  const directionFrom = (neighbour: number, node: number): number | null => {
    if (node === 0 || node === last || nodes[node].tangent.kind === 'corner') return null;
    if (formOf(shape, neighbour).kind !== 'straight') return null;
    return chordOf(positions[neighbour], positions[neighbour + 1]).angle;
  };
  const before = directionFrom(segment - 1, segment);
  const after = directionFrom(segment + 1, segment + 1);

  const wanted = (): { out: Handle | null; in: Handle | null } => {
    const chordHandle = { angle: chord.angle, reach: 1 / 3 };
    if (form.kind === 'straight') return { out: chordHandle, in: chordHandle };
    if (form.kind === 'oval') {
      return ovalHandles(chord, form.bulges) ?? { out: chordHandle, in: chordHandle };
    }
    const followed =
      before !== null
        ? normalAngle(before - chord.angle)
        : after !== null
          ? normalAngle(chord.angle - after)
          : form.bend;
    const isPossible = Math.abs(followed) >= SMALLEST_BEND && Math.abs(followed) <= LARGEST_BEND;
    const bend = isPossible ? followed : form.bend;
    const reach = arcReach(bend);
    return {
      out: { angle: chord.angle + bend, reach },
      in: { angle: chord.angle - bend, reach },
    };
  };
  const handles = wanted();

  let next = shape;
  const attach = (
    index: number,
    side: 'in' | 'out',
    handle: Handle | null,
    given: number | null,
  ) => {
    const isBroken =
      handle !== null &&
      given !== null &&
      Math.abs(normalAngle(given - handle.angle)) > ANGLE_TOLERANCE;
    next = withNode(next, index, (node) => {
      const joint = isBroken ? asCorner(shape, index) : node;
      const isCorner = joint.tangent.kind === 'corner';
      // A corner follows a straight line by itself.
      return withHandle(joint, side, isCorner && form.kind === 'straight' ? null : handle);
    });
  };
  attach(segment, 'out', handles.out, before);
  attach(segment + 1, 'in', handles.in, after);
  return next;
}

/** A node as a corner, with the curves on both sides as they are. */
export function asCorner(shape: Shape, index: number) {
  const node = nodesOf(shape)[index];
  const side = (which: 'in' | 'out', segment: number): Handle | null => {
    const exists = segment >= 0 && segment < shape.segments.length;
    return exists && formOf(shape, segment).kind === 'straight' ? null : handleOf(node, which);
  };
  return {
    ...node,
    tangent: { kind: 'corner' as const, in: side('in', index - 1), out: side('out', index) },
  };
}

/** A node with one direction for both sides: that of a straight side, or the one in between. */
export function asSmooth(shape: Shape, index: number) {
  const node = nodesOf(shape)[index];
  const positions = positionsOf(shape);
  const side = (which: 'in' | 'out', segment: number) => {
    if (segment < 0 || segment >= shape.segments.length) return null;
    const chord = chordOf(positions[segment], positions[segment + 1]);
    return {
      isStraight: formOf(shape, segment).kind === 'straight',
      ...(handleOf(node, which) ?? { angle: chord.angle, reach: 1 / 3 }),
    };
  };
  const before = side('in', index - 1);
  const after = side('out', index);
  const angle = () => {
    if (before === null || after === null) return (before ?? after)?.angle ?? 0;
    if (before.isStraight !== after.isStraight) return (before.isStraight ? before : after).angle;
    const turn = normalAngle(after.angle - before.angle);
    return normalAngle(before.angle + turn / 2);
  };
  return {
    ...node,
    tangent: {
      kind: 'tangent' as const,
      angle: angle(),
      inReach: before?.reach ?? 1 / 3,
      outReach: after?.reach ?? 1 / 3,
    },
  };
}
