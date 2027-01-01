import { rowPoint } from '@spiral-crochet/core';
import { type PerspectiveCamera, Vector3 } from 'three';
import { type Shape, sketchOf } from '../shape/nodes.ts';
import type { Size, StartsAt } from '../shape/view.ts';
import type { DrawnShape } from './model.ts';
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
          const { x, y, z } = rowPoint(row, angle);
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

interface Spot {
  readonly x: number;
  readonly y: number;
}

/** So many rows tell the side of a part. */
const ROWS = 24;

/** The right side of a part as it is seen, in pixels, from where the part begins. */
export function sideOf(
  { positions, around }: DrawnShape,
  [first, last]: DrawnShape['parts'][number],
  camera: PerspectiveCamera,
  { width, height }: Size,
): readonly Spot[] {
  const place = new Vector3();
  return Array.from({ length: ROWS + 1 }, (_, i) => {
    const row = first + Math.round(((last - first) * i) / ROWS);
    let side = { x: Number.NEGATIVE_INFINITY, y: 0 };
    for (let at = row * around; at < (row + 1) * around; at++) {
      const { x, y } = place.fromArray(positions, 3 * at).project(camera);
      if (x > side.x) side = { x, y };
    }
    return { x: ((side.x + 1) / 2) * width, y: ((1 - side.y) / 2) * height };
  });
}

/** Pixels from the side of an object to the line that measures it */
const BESIDE = 14;
const TICK = 5;
/** Half the height of the label of the line */
const LABEL = 20;

/** A line along a side, on the outside of it, with its ends marked, and where its label goes. */
export function lineBeside(side: readonly Spot[], isDownward: boolean) {
  const turn = isDownward ? 1 : -1;
  const moved = side.map(({ x, y }, i) => {
    const [a, b] = [side[Math.max(0, i - 1)], side[Math.min(side.length - 1, i + 1)]];
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const away = { x: (turn * (b.y - a.y)) / length, y: (-turn * (b.x - a.x)) / length };
    return { at: { x: x + BESIDE * away.x, y: y + BESIDE * away.y }, away };
  });
  const ticks = [moved[0], moved[moved.length - 1]].map(({ at, away }) =>
    [-TICK, TICK].map((by) => ({ x: at.x + by * away.x, y: at.y + by * away.y })),
  );
  const line = moved.map(({ at }) => at);
  const text = (spots: readonly Spot[]) =>
    `M${spots.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`;
  const { at, away } = moved[moved.length >> 1];
  // Above or below a line that lies, and otherwise to the right of all of it that is level with the label.
  const isLying = Math.abs(away.x) < 0.5;
  const level = [...line, ...ticks.flat()].filter(({ y }) => Math.abs(y - at.y) < LABEL);
  return {
    path: [line, ...ticks].map(text).join(''),
    label: isLying ? at : { x: Math.max(...level.map(({ x }) => x)), y: at.y },
    away: isLying ? { x: 0, y: Math.sign(away.y) } : { x: 1, y: 0 },
  };
}
