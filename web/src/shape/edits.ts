import type { Design, DesignNode, MeridianPoint } from '@spiral-crochet/core';
import {
  circumferenceOf,
  handleOf,
  nodesOf,
  type Placement,
  positionsOf,
  type Shape,
  type Side,
  sketchOf,
  withCircumference,
  withHandle,
  withNode,
  withPlacement,
} from './nodes.ts';
import { asCorner, asSmooth, formOf, type SectionForm, withForm } from './sections.ts';

const TURN = 2 * Math.PI;

export const withShape = (design: Design, shape: Shape): Design => ({ ...design, shape });

const lastNode = ({ segments }: Shape) => segments.length;

/** Gives the sections that touch nodes `first` to `last` the forms they had before those moved. */
function keepForms(moved: Shape, before: Shape, first: number, last = first): Shape {
  let next = moved;
  for (let segment = first - 1; segment <= last; segment++) {
    if (segment < 0 || segment >= before.segments.length) continue;
    next = withForm(next, segment, formOf(before, segment));
  }
  return next;
}

/** States how far a node is from the one before as fabric length or as height, leaving it in place. */
export function measurePlacement(shape: Shape, segment: number, kind: Placement['kind']): Shape {
  const { curve, fabricMm } = sketchOf(shape)[segment];
  const rise = curve[3].z - curve[0].z;
  const placement: Placement =
    kind === 'rise'
      ? { kind, mm: rise }
      : { kind, mm: Math.max(0.1, fabricMm), direction: rise < 0 ? 'backward' : 'forward' };
  return withPlacement(shape, segment, placement);
}

/**
 * Moves neighbouring nodes by the same amount. The others stay where they are, except that a section
 * with a fixed fabric length behind them keeps it. Heights count from the first node, so moving that
 * one moves the origin.
 */
function moveNodes(shape: Shape, first: number, last: number, by: MeridianPoint): Shape {
  const positions = positionsOf(shape);
  let next = shape;
  for (let index = first; index <= last; index++) {
    const mm = TURN * Math.max(0, positions[index].r + by.r);
    next = withNode(next, index, (node) => withCircumference(node, mm));
  }
  const isAll = first === 0 && last === lastNode(shape);
  if (Math.abs(by.z) < 1e-6 || isAll) return keepForms(next, shape, first, last);

  const riseOf = (segment: number) => positions[segment + 1].z - positions[segment].z;
  // The section that sets where the nodes are, which is the one behind them at the start.
  const own = first === 0 ? last : first - 1;
  const { kind } = shape.segments[own].placement;
  const mm = riseOf(own) + (first === 0 ? -by.z : by.z);
  next = withPlacement(next, own, { kind: 'rise', mm });
  if (first > 0 && shape.segments[last]?.placement.kind === 'rise') {
    next = withPlacement(next, last, { kind: 'rise', mm: riseOf(last) - by.z });
  }
  next = keepForms(next, shape, first, last);
  return kind === 'rise' ? next : measurePlacement(next, own, kind);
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
  keepForms(
    withNode(shape, index, (node) => withCircumference(node, circumferenceMm)),
    shape,
    index,
  );

/** Changes the distance between two nodes and moves everything behind them along. */
export const spaceNodes = (shape: Shape, segment: number, mm: number): Shape => {
  const { placement } = shape.segments[segment];
  const spaced = withPlacement(shape, segment, { ...placement, mm });
  return withForm(spaced, segment, formOf(shape, segment));
};

/** A handle on the side of a node towards the given section, as drawn. */
export function drawnHandle(shape: Shape, index: number, side: Side) {
  const { curve } = sketchOf(shape)[side === 'in' ? index - 1 : index];
  return side === 'in' ? { from: curve[3], to: curve[2] } : { from: curve[0], to: curve[1] };
}

/**
 * Bends a section at one of its nodes by moving the end of its handle. A smooth node next to a
 * straight section keeps the direction of that one. If this section was straight too, the node
 * becomes a corner, so that only this one bends.
 */
export function moveHandle(shape: Shape, index: number, side: Side, to: MeridianPoint): Shape {
  const segment = side === 'in' ? index - 1 : index;
  const other = side === 'in' ? index : index - 1;
  const { curve } = sketchOf(shape)[segment];
  const [start, end] = [curve[0], curve[3]];
  const from = side === 'in' ? end : start;
  const sign = side === 'in' ? -1 : 1;
  const [dr, dz] = [sign * (to.r - from.r), sign * (to.z - from.z)];
  const chord = Math.hypot(end.r - start.r, end.z - start.z);
  const dragged = { angle: (Math.atan2(dr, dz) * 360) / TURN, reach: Math.hypot(dr, dz) / chord };

  const isInside = other >= 0 && other < shape.segments.length;
  const isSmooth = nodesOf(shape)[index].tangent.kind === 'tangent';
  if (isInside && isSmooth && formOf(shape, other).kind === 'straight') {
    if (formOf(shape, segment).kind === 'straight') {
      const corner = withNode(shape, index, () => asCorner(shape, index));
      return withNode(corner, index, (node) => withHandle(node, side, dragged));
    }
    const { angle } = handleOf(nodesOf(shape)[index], side) ?? dragged;
    const along = Math.cos(((dragged.angle - angle) * TURN) / 360) * dragged.reach;
    return withNode(shape, index, (node) => withHandle(node, side, { angle, reach: along }));
  }
  return withNode(shape, index, (node) => withHandle(node, side, dragged));
}

export const setJoint = (shape: Shape, index: number, joint: 'smooth' | 'corner'): Shape =>
  withNode(shape, index, () =>
    joint === 'smooth' ? asSmooth(shape, index) : asCorner(shape, index),
  );

export function setForm(shape: Shape, segment: number, form: SectionForm): Shape {
  const { kind } = shape.segments[segment].placement;
  const { curve } = sketchOf(shape)[segment];
  // The nodes stay where they are, so a fixed fabric length becomes that of the new curve.
  const mm = curve[3].z - curve[0].z;
  const placed = withPlacement(shape, segment, { kind: 'rise', mm });
  const formed = withForm(placed, segment, form);
  return kind === 'rise' ? formed : measurePlacement(formed, segment, kind);
}

const mix = (a: MeridianPoint, b: MeridianPoint, t: number): MeridianPoint => ({
  r: a.r + t * (b.r - a.r),
  z: a.z + t * (b.z - a.z),
});

/** Adds a node on a section, at a place between 0 and 1 along it. The shape stays the same. */
export function addNode(shape: Shape, segment: number, at: number): Shape {
  const { curve, rows } = sketchOf(shape)[segment];
  const step = Math.min(rows.length - 2, Math.max(1, Math.round(at * (rows.length - 1))));
  const t = step / (rows.length - 1);
  const row = rows[step];
  const { placement, to } = shape.segments[segment];

  // Splitting the curve by de Casteljau's construction.
  const [a, b, c] = [
    mix(curve[0], curve[1], t),
    mix(curve[1], curve[2], t),
    mix(curve[2], curve[3], t),
  ];
  const [d, e] = [mix(a, b, t), mix(b, c, t)];
  const middle = mix(d, e, t);
  const angle = (Math.atan2(e.r - d.r, e.z - d.z) * 360) / TURN;
  const isStraight = formOf(shape, segment).kind === 'straight';
  const reach = (from: MeridianPoint, control: MeridianPoint, end: MeridianPoint) =>
    Math.hypot(control.r - from.r, control.z - from.z) / Math.hypot(end.r - from.r, end.z - from.z);
  const direction = (from: MeridianPoint, control: MeridianPoint) =>
    (Math.atan2(control.r - from.r, control.z - from.z) * 360) / TURN;

  const added: DesignNode = {
    size: { kind: 'circumference', mm: TURN * middle.r },
    tangent: {
      kind: 'tangent',
      angle,
      inReach: reach(middle, d, curve[0]),
      outReach: reach(middle, e, curve[3]),
    },
    section: {
      aspect: row.aspect,
      squareness: row.squareness,
      lobeDepth: row.lobeDepth,
      twist: (row.twist * 360) / TURN,
    },
    offset: { x: row.x, y: row.y },
    fullness: row.fullness,
  };
  const rise = (from: MeridianPoint, end: MeridianPoint): Placement => ({
    kind: 'rise',
    mm: end.z - from.z,
  });
  let next: Shape = {
    ...shape,
    segments: shape.segments.toSpliced(
      segment,
      1,
      { placement: rise(curve[0], middle), to: added },
      { placement: rise(middle, curve[3]), to },
    ),
  };
  if (!isStraight) {
    const first = { angle: direction(curve[0], a), reach: reach(curve[0], a, middle) };
    const last = { angle: direction(c, curve[3]), reach: reach(curve[3], c, middle) };
    next = withNode(next, segment, (node) => withHandle(node, 'out', first));
    next = withNode(next, segment + 2, (node) => withHandle(node, 'in', last));
  }
  if (placement.kind === 'fabricLength') {
    next = measurePlacement(next, segment, 'fabricLength');
    next = measurePlacement(next, segment + 1, 'fabricLength');
  }
  return next;
}

export const canRemoveNode = (shape: Shape): boolean => shape.segments.length > 1;

/** Removes a node and joins its neighbours by a curve that leaves them the way it did before. */
export function removeNode(shape: Shape, index: number): Shape {
  const { segments } = shape;
  if (index === 0) return { ...shape, tip: segments[0].to, segments: segments.slice(1) };
  if (index === lastNode(shape)) return { ...shape, segments: segments.slice(0, -1) };
  const positions = positionsOf(shape);
  const [before, after] = [segments[index - 1], segments[index]];
  const rise = positions[index + 1].z - positions[index - 1].z;
  const joined: Shape = {
    ...shape,
    segments: segments.toSpliced(index - 1, 2, {
      placement: { kind: 'rise', mm: rise },
      to: after.to,
    }),
  };
  const isLocked = [before, after].every(({ placement }) => placement.kind === 'fabricLength');
  return isLocked ? measurePlacement(joined, index - 1, 'fabricLength') : joined;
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
