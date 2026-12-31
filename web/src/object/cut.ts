import type { Vec3 } from '@spiral-crochet/core';
import { CORNERS, type ObjectModel, TILE_TRIANGLES } from './model.ts';

/** A plane by its direction, a unit vector, and its distance from the origin along that. */
export interface Plane {
  readonly normal: Vec3;
  readonly at: number;
}

/** Where a plane cuts the fabric and the drawn shape, as pairs of places. */
export interface Cut {
  readonly fabric: Float32Array<ArrayBuffer>;
  /** The stitch that every pair of `fabric` belongs to, in working order. */
  readonly stitches: Int32Array;
  readonly drawn: Float32Array<ArrayBuffer>;
}

/** Whether the cut takes a place away, which it does on the side that the plane points to. */
export const isCutAway = ({ normal, at }: Plane, { x, y, z }: Vec3): boolean =>
  x * normal.x + y * normal.y + z * normal.z > at;

/** How many pairs of the fabric are worked once a stitch is. */
export function workedPairs({ stitches }: Cut, stitch: number): number {
  const next = stitches.findIndex((one) => one > stitch);
  return next < 0 ? stitches.length : next;
}

export function cutThrough({ net, places, drawn }: ObjectModel, plane: Plane): Cut {
  const perTile = TILE_TRIANGLES.length;
  const fabric = cutMesh(
    places,
    net.kinds.length * perTile,
    (i) => net.corners[CORNERS * Math.floor(i / perTile) + TILE_TRIANGLES[i % perTile]],
    plane,
  );
  const shape = cutMesh(drawn.positions, drawn.triangles.length, (i) => drawn.triangles[i], plane);
  return {
    fabric: fabric.pairs,
    stitches: Int32Array.from(fabric.from, (i) => net.stitches[Math.floor(i / perTile)]),
    drawn: shape.pairs,
  };
}

function cutMesh(
  positions: Float32Array,
  corners: number,
  cornerAt: (index: number) => number,
  { normal, at }: Plane,
): {
  readonly pairs: Float32Array<ArrayBuffer>;
  /** For every pair, the first corner of the triangle that is cut there. */
  readonly from: readonly number[];
} {
  const heights = new Float32Array(positions.length / 3);
  for (let i = 0; i < heights.length; i++) {
    const height =
      positions[3 * i] * normal.x +
      positions[3 * i + 1] * normal.y +
      positions[3 * i + 2] * normal.z;
    // A corner right on the plane counts as above it, so that a line through it stays whole.
    heights[i] = height - at;
  }
  const cut: number[] = [];
  const from: number[] = [];
  const cross = (a: number, b: number) => {
    const t = heights[a] / (heights[a] - heights[b]);
    for (let k = 0; k < 3; k++) {
      cut.push(positions[3 * a + k] + t * (positions[3 * b + k] - positions[3 * a + k]));
    }
  };
  for (let i = 0; i < corners; i += 3) {
    const triangle = [cornerAt(i), cornerAt(i + 1), cornerAt(i + 2)];
    // A tile with three corners has only one triangle.
    if (triangle[1] === triangle[2]) continue;
    const above = triangle.filter((corner) => heights[corner] >= 0);
    if (above.length === 0 || above.length === 3) continue;
    const below = triangle.filter((corner) => heights[corner] < 0);
    const [single, others] = above.length === 1 ? [above[0], below] : [below[0], above];
    for (const other of others) cross(single, other);
    from.push(i);
  }
  return { pairs: Float32Array.from(cut), from };
}
