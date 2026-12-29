import type { Vec3 } from '@spiral-crochet/core';
import { CORNERS, type ObjectModel } from './model.ts';

/** A plane by its direction, a unit vector, and its distance from the origin along that. */
export interface Plane {
  readonly normal: Vec3;
  readonly at: number;
}

/** Where a plane cuts the fabric and the drawn shape, as pairs of places. */
export interface Cut {
  readonly fabric: Float32Array<ArrayBuffer>;
  readonly drawn: Float32Array<ArrayBuffer>;
}

/** Corners of the triangles that a stitch is made of, anticlockwise from outside the fabric. */
export const STITCH_TRIANGLES = [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5] as const;

export function cutThrough({ fabric, drawn }: ObjectModel, plane: Plane): Cut {
  const perStitch = STITCH_TRIANGLES.length;
  const corners = (fabric.positions.length / 3 / CORNERS) * perStitch;
  return {
    fabric: cutMesh(
      fabric.positions,
      corners,
      (i) => CORNERS * Math.floor(i / perStitch) + STITCH_TRIANGLES[i % perStitch],
      plane,
    ),
    drawn: cutMesh(drawn.positions, drawn.triangles.length, (i) => drawn.triangles[i], plane),
  };
}

function cutMesh(
  positions: Float32Array,
  corners: number,
  cornerAt: (index: number) => number,
  { normal, at }: Plane,
): Float32Array<ArrayBuffer> {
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
  const cross = (a: number, b: number) => {
    const t = heights[a] / (heights[a] - heights[b]);
    for (let k = 0; k < 3; k++) {
      cut.push(positions[3 * a + k] + t * (positions[3 * b + k] - positions[3 * a + k]));
    }
  };
  for (let i = 0; i < corners; i += 3) {
    const triangle = [cornerAt(i), cornerAt(i + 1), cornerAt(i + 2)];
    const above = triangle.filter((corner) => heights[corner] >= 0);
    if (above.length === 0 || above.length === 3) continue;
    const below = triangle.filter((corner) => heights[corner] < 0);
    const [single, others] = above.length === 1 ? [above[0], below] : [below[0], above];
    for (const other of others) cross(single, other);
  }
  return Float32Array.from(cut);
}
