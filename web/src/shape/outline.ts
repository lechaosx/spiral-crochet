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
  const row = rowAt(shape, index);
  return rowPoint(row, shape.lobes, row.twist + (axis === 'width' ? 0 : Math.PI / 2));
}

const ASPECTS = { least: 0.1, most: 10 };

/** Stretches the outline at a node until one of its axes reaches this far from the middle. */
export function stretchOutline(shape: Shape, index: number, axis: OutlineAxis, mm: number): Shape {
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
  const reachOf = (aspect: number) => {
    const { x, y } = axisEnd(setSection(bare, 0, { aspect }), 0, axis);
    return Math.hypot(x - node.offset.x, y - node.offset.y);
  };
  let [low, high] = [Math.log(ASPECTS.least), Math.log(ASPECTS.most)];
  for (let pass = 0; pass < 20; pass++) {
    const middle = (low + high) / 2;
    const isShort = reachOf(Math.exp(middle)) < mm;
    if (isShort === (axis === 'width')) low = middle;
    else high = middle;
  }
  return setSection(shape, index, { aspect: Math.exp((low + high) / 2) });
}
