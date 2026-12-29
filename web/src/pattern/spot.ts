import type { Surface } from '@spiral-crochet/core';

/** A place on the profile: `at` goes from 0 to 1 along a section, the way its curve is drawn. */
export interface Spot {
  readonly segment: number;
  readonly at: number;
}

/** The place at a fabric distance from the start. */
export function spotAt({ segments }: Surface, distance: number): Spot {
  const segment = Math.max(
    0,
    segments.findLastIndex((s) => s.distance[0] <= distance),
  );
  const { distance: distances } = segments[segment];
  let low = 0;
  let high = distances.length - 1;
  if (distance <= distances[low]) return { segment, at: 0 };
  if (distance >= distances[high]) return { segment, at: 1 };
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (distances[middle] < distance) low = middle;
    else high = middle;
  }
  const part = (distance - distances[low]) / (distances[high] - distances[low]);
  return { segment, at: (low + part) / (distances.length - 1) };
}
