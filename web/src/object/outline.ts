import { rowPoint } from '@spiral-crochet/core';
import { type PerspectiveCamera, Vector3 } from 'three';
import { type Shape, sketchOf } from '../shape/nodes.ts';
import type { StartsAt } from '../shape/view.ts';
import type { Extent } from './viewpoint.ts';

/** Coordinates of places around the rows of a shape, as it stands in the scene. */
export type Rings = readonly Float32Array[];

const AROUND = 48;

export const ringsOf = (shape: Shape, startsAt: StartsAt): Rings =>
  sketchOf(shape)
    .flatMap(({ rows }) => rows)
    .map((row) =>
      Float32Array.from({ length: AROUND }, (_, i) => (2 * Math.PI * i) / AROUND).reduce(
        (places, angle, i) => {
          const { x, y, z } = rowPoint(row, shape.lobes, angle);
          places.set([x, startsAt === 'top' ? -z : z, -y], 3 * i);
          return places;
        },
        new Float32Array(3 * AROUND),
      ),
    );

/** Everything that a shape takes together with something else. */
export function boundsOfRings(rings: Rings, { from, to, places }: Extent): Extent {
  const all = new Float32Array(places.length + 3 * AROUND * rings.length);
  all.set(places);
  rings.forEach((ring, i) => {
    all.set(ring, places.length + 3 * AROUND * i);
  });
  const [low, high] = [new Vector3().copy(from), new Vector3().copy(to)];
  const place = new Vector3();
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 3) {
      place.fromArray(ring, i);
      low.min(place);
      high.max(place);
    }
  }
  return { from: low, to: high, places: all };
}

/** What is seen of a shape as a line: both sides, and the edges at its start and at its end. */
export function outlineOf(
  rings: Rings,
  camera: PerspectiveCamera,
  width: number,
  height: number,
): string {
  const place = new Vector3();
  const seen = rings.map((ring) =>
    Array.from({ length: AROUND }, (_, i) => {
      place.fromArray(ring, 3 * i).project(camera);
      return [((place.x + 1) / 2) * width, ((1 - place.y) / 2) * height] as const;
    }),
  );
  const sides = [-1, 1].map((side) =>
    seen.map((ring) => ring.reduce((a, b) => (side * b[0] > side * a[0] ? b : a))),
  );
  const pathOf = (places: readonly (readonly [number, number])[]) =>
    `M${places.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`;
  const edges = [seen[0], seen[seen.length - 1]].map((ring) => `${pathOf(ring)}Z`);
  return [...sides.map(pathOf), ...edges].join('');
}
