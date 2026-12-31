import type { RowProfile } from '@spiral-crochet/core';
import { type Shape, sketchOf } from './nodes.ts';

/**
 * How far along the side the edge is, in mm, once a part of all stitches is made. Each takes as much
 * fabric as any other, so that is the same part of the fabric.
 */
export function distanceMade(shape: Shape, share: number): number {
  const rows = sketchOf(shape).flatMap(({ rows }) => rows);
  const wide = ({ radius, fullness }: RowProfile) => radius * (1 + fullness);
  const strips = rows.slice(1).map((row, i) => ({
    long: Math.hypot(row.radius - rows[i].radius, row.z - rows[i].z),
    wide: (wide(rows[i]) + wide(row)) / 2,
  }));
  let left = share * strips.reduce((sum, { long, wide }) => sum + long * wide, 0);
  let distance = 0;
  for (const { long, wide } of strips) {
    if (left < long * wide) return distance + left / wide;
    left -= long * wide;
    distance += long;
  }
  return distance;
}
