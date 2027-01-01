import { type RowProfile, rowPoint } from '@spiral-crochet/core';
import { setSection } from './edits.ts';
import { nodesOf, type Shape, sketchOf } from './nodes.ts';

/** The row that is worked at a node. */
export function rowAt(shape: Shape, index: number): RowProfile {
  const sketch = sketchOf(shape);
  if (index === 0) return sketch[0].rows[0];
  const { rows } = sketch[index - 1];
  return rows[rows.length - 1];
}

/** The two directions in which an outline can be longer or shorter. */
export type OutlineAxis = 'width' | 'depth';

/** Where an axis of the outline at a node ends, seen from above. */
export function axisEnd(shape: Shape, index: number, axis: OutlineAxis) {
  return rowPoint(rowAt(shape, index), axis === 'width' ? 0 : Math.PI / 2);
}

/** How far the outline at a node reaches along an axis from its middle. */
export function reachOf(shape: Shape, index: number, axis: OutlineAxis): number {
  const { x, y } = axisEnd(shape, index, axis);
  const { offset } = nodesOf(shape)[index];
  return Math.hypot(x - offset.x, y - offset.y);
}

const ASPECTS = { least: 0.1, most: 10 };

/** How far the outline at a node would reach along an axis with another width to its depth. */
function reachWith(shape: Shape, index: number, axis: OutlineAxis) {
  // The outline alone is much quicker to draw than the whole object.
  const node = { ...nodesOf(shape)[index], fullness: 0 };
  const [{ name }] = shape.segments;
  const bare: Shape = {
    ...shape,
    tip: node,
    segments: [
      { name, placement: { kind: 'rise', mm: 10 }, curve: { kind: 'straight' }, to: node },
    ],
  };
  return (aspect: number) => reachOf(setSection(bare, 0, { aspect }), 0, axis);
}

/** The shortest and the longest that an axis can reach while the outline stays as long. */
export function stretchesOf(shape: Shape, index: number, axis: OutlineAxis) {
  const reaches = [ASPECTS.least, ASPECTS.most].map(reachWith(shape, index, axis));
  return { least: Math.min(...reaches), most: Math.max(...reaches) };
}

/** Stretches the outline at a node until one of its axes reaches this far from the middle. */
export function stretchOutline(shape: Shape, index: number, axis: OutlineAxis, mm: number): Shape {
  const reach = reachWith(shape, index, axis);
  let [low, high] = [Math.log(ASPECTS.least), Math.log(ASPECTS.most)];
  for (let pass = 0; pass < 20; pass++) {
    const middle = (low + high) / 2;
    const isShort = reach(Math.exp(middle)) < mm;
    if (isShort === (axis === 'width')) low = middle;
    else high = middle;
  }
  return setSection(shape, index, { aspect: Math.exp((low + high) / 2) });
}
