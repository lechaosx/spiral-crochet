import {
  type Design,
  type Generation,
  layNet,
  type Net,
  type Pattern,
  placeNet,
  type RowProfile,
  roundsOf,
  rowAt,
  rowPoint,
  type Surface,
  TILES,
  type Vec3,
} from '@spiral-crochet/core';
import { spotAt } from '../pattern/spot.ts';
import type { StartsAt } from '../shape/view.ts';

/**
 * The worked object as it is shown, in flat arrays that a worker can hand over without copying.
 * Places are in mm: x to the right, y up and z towards whoever looks at it from the front.
 */
export interface ObjectModel {
  readonly net: Net;
  /** The corners of the net, so the stitches come first, in working order. */
  readonly places: Float32Array<ArrayBuffer>;
  /** Out of the fabric at every one of `places`. */
  readonly outward: Float32Array<ArrayBuffer>;
  readonly tiles: Tiles;
  readonly stitches: StitchTable;
  readonly drawn: DrawnShape;
  /** First stitch of every round. */
  readonly rounds: Int32Array<ArrayBuffer>;
  readonly bounds: { readonly from: Vec3; readonly to: Vec3 };
}

/** Corners that are kept of a tile. Triangles have the last one twice. */
export const CORNERS = 4;
/** Numbers that say how a tile looks. */
export const LOOKS = 3;
/** Corners of the two triangles that a tile is drawn with. */
export const TILE_TRIANGLES = [0, 1, 2, 0, 2, 3] as const;

/** The net with corners of its own for every tile, the way they are drawn. */
export interface Tiles {
  readonly positions: Float32Array<ArrayBuffer>;
  /** Outward directions, times 127, with an unused fourth number. */
  readonly normals: Int8Array<ArrayBuffer>;
  /** For every corner: the stitch, the kind, and the number of corners. */
  readonly looks: Float32Array<ArrayBuffer>;
}

/** What is known about every stitch, by its index. */
export interface StitchTable {
  readonly count: number;
  /** The operation that made it; -1 in the first round. */
  readonly operation: Int32Array<ArrayBuffer>;
  /** What that is, as one of `TILES`. */
  readonly kind: Uint8Array<ArrayBuffer>;
  /** The stitches it is worked into: the first one, and how many. */
  readonly firstParent: Int32Array<ArrayBuffer>;
  readonly parents: Int32Array<ArrayBuffer>;
  /** Fabric from the start of the work, in mm. */
  readonly distance: Float32Array<ArrayBuffer>;
  /** Its height on the profile: the section, plus how far along that it is, from 0 to 1. */
  readonly place: Float32Array<ArrayBuffer>;
}

export interface DrawnShape {
  /** Places all over it. */
  readonly positions: Float32Array<ArrayBuffer>;
  /** So many of them are in every row. */
  readonly around: number;
  /** The first row of every part, and the last. */
  readonly parts: readonly (readonly [first: number, last: number])[];
  /** The row through every point of the design, as a closed line. */
  readonly points: readonly Float32Array<ArrayBuffer>[];
  /** The side that is edited, from every point to the next. */
  readonly sides: readonly Float32Array<ArrayBuffer>[];
}

type Generated = Extract<Generation, { ok: true }>;

/**
 * The design to work out for an object that is drawn in a certain way. Core counts angles in the
 * working direction. Whoever holds the hook in the right hand, with the outside towards them, works
 * from right to left with the live edge up. Drawn with the start at the top that agrees with
 * "right" and "back" of the design, and drawn the other way up it takes a mirror image.
 */
export function asWorked(design: Design, startsAt: StartsAt): Design {
  if (startsAt === 'top') return design;
  const mirror = (node: Design['shape']['tip']) => ({
    ...node,
    offset: { x: node.offset.x, y: -node.offset.y },
  });
  const { shape } = design;
  return {
    ...design,
    shape: {
      ...shape,
      tip: mirror(shape.tip),
      segments: shape.segments.map((segment) => ({ ...segment, to: mirror(segment.to) })),
    },
  };
}

/** Takes a place or a direction of a design made by `asWorked` to where it is shown. */
const shownAt = (startsAt: StartsAt) =>
  startsAt === 'top'
    ? ({ x, y, z }: Vec3): Vec3 => ({ x, y: -z, z: -y })
    : ({ x, y, z }: Vec3): Vec3 => ({ x, y: z, z: y });

export function describeObject(generation: Generated, startsAt: StartsAt): ObjectModel {
  const show = shownAt(startsAt);
  const { pattern, surface } = generation;
  const net = layNet(pattern);
  const places = flat(placeNet(generation, net).map(show));
  const outward = facing(net, places);
  const stitches = describeStitches(pattern, surface);
  const drawn = describeDrawn(surface, show);
  return {
    net,
    places,
    outward,
    tiles: cutOut(net, places, outward),
    stitches,
    drawn,
    rounds: Int32Array.from(roundsOf(pattern), ({ stitch }) => stitch),
    bounds: boundsOf([places, drawn.positions]),
  };
}

/** What a worker can hand over instead of copying it. */
export const buffersOf = ({
  net,
  places,
  outward,
  tiles,
  stitches,
  drawn,
  rounds,
}: ObjectModel) => [
  ...[net.corners, net.kinds, net.stitches, places, outward, rounds].map(({ buffer }) => buffer),
  ...[tiles.positions, tiles.normals, tiles.looks].map(({ buffer }) => buffer),
  ...[drawn.positions, ...drawn.points, ...drawn.sides].map(({ buffer }) => buffer),
  ...Object.values(stitches).flatMap((values) => (typeof values === 'number' ? [] : values.buffer)),
];

/** The direction out of the fabric at every corner, which is that of the tiles around it. */
function facing({ corners, places }: Net, at: Float32Array): Float32Array<ArrayBuffer> {
  const outward = new Float32Array(3 * places);
  for (let tile = 0; tile < corners.length; tile += CORNERS) {
    const [a, b, c, d] = [0, 1, 2, 3].map((k) => 3 * corners[tile + k]);
    // Half the product of the diagonals is as long as the area, also for a triangle.
    const [ux, uy, uz] = [0, 1, 2].map((k) => at[c + k] - at[a + k]);
    const [vx, vy, vz] = [0, 1, 2].map((k) => (c === d ? at[c + k] : at[d + k]) - at[b + k]);
    const out = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const corner of c === d ? [a, b, c] : [a, b, c, d]) {
      for (let k = 0; k < 3; k++) outward[corner + k] += out[k];
    }
  }
  for (let i = 0; i < outward.length; i += 3) {
    const size = Math.hypot(outward[i], outward[i + 1], outward[i + 2]) || 1;
    for (let k = 0; k < 3; k++) outward[i + k] /= size;
  }
  return outward;
}

function cutOut(
  { corners, kinds, stitches }: Net,
  places: Float32Array,
  outward: Float32Array,
): Tiles {
  const count = corners.length;
  const positions = new Float32Array(3 * count);
  const normals = new Int8Array(4 * count);
  const looks = new Float32Array(LOOKS * count);
  for (let i = 0; i < count; i++) {
    const from = 3 * corners[i];
    for (let k = 0; k < 3; k++) {
      positions[3 * i + k] = places[from + k];
      normals[4 * i + k] = Math.round(127 * outward[from + k]);
    }
    const tile = Math.floor(i / CORNERS);
    const last = CORNERS * tile + 3;
    looks[LOOKS * i] = stitches[tile];
    looks[LOOKS * i + 1] = kinds[tile];
    looks[LOOKS * i + 2] = corners[last] === corners[last - 1] ? 3 : 4;
  }
  return { positions, normals, looks };
}

/** The middle of the first tile that comes with a stitch, which for most is the only one. */
export function middleOf(model: ObjectModel, stitch: number): Vec3 {
  const corners = cornersOf(model, stitch);
  const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / corners.length;
  return {
    x: mean(corners.map(({ x }) => x)),
    y: mean(corners.map(({ y }) => y)),
    z: mean(corners.map(({ z }) => z)),
  };
}

/** The corners of that tile. */
function cornersOf({ net, places }: ObjectModel, stitch: number): readonly Vec3[] {
  let [low, high] = [0, net.stitches.length - 1];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (net.stitches[middle] < stitch) low = middle + 1;
    else high = middle;
  }
  const corners = new Set(net.corners.subarray(CORNERS * low, CORNERS * (low + 1)));
  return [...corners].map((corner) => {
    const [x, y, z] = places.subarray(3 * corner);
    return { x, y, z };
  });
}

/** Where on the side every stitch sits, as its part and how far along that it is. */
export const placesOf = ({ stitches }: Pattern, surface: Surface): Float32Array<ArrayBuffer> =>
  Float32Array.from(stitches, ({ distance }) => {
    const { segment, at } = spotAt(surface, distance);
    return segment + at;
  });

function describeStitches(pattern: Pattern, surface: Surface): StitchTable {
  const { stitches, operations } = pattern;
  const count = stitches.length;
  const table: StitchTable = {
    count,
    operation: new Int32Array(count),
    kind: new Uint8Array(count),
    firstParent: new Int32Array(count),
    parents: new Int32Array(count),
    distance: new Float32Array(count),
    place: placesOf(pattern, surface),
  };
  stitches.forEach((stitch, i) => {
    const { operation, parents, distance } = stitch;
    table.operation[i] = operation ?? -1;
    if (operation !== null) {
      const { consumes, produces } = operations[operation];
      if (produces > consumes && consumes > 0) table.kind[i] = TILES.increase;
      if (consumes > produces) table.kind[i] = TILES.decrease;
    }
    table.firstParent[i] = parents[0] ?? -1;
    table.parents[i] = parents.length;
    table.distance[i] = distance;
  });
  return table;
}

/** Rows of the drawn shape that are enough to tell how far it reaches. */
const MOST_ROWS = 220;

function describeDrawn(surface: Surface, show: (at: Vec3) => Vec3): DrawnShape {
  const around = surface.isRevolution ? 72 : Math.min(240, surface.rowSamples);
  const all = surface.segments.flatMap(({ rows, distance }, segment) =>
    rows.map(({ value }, i) => ({ value, distance: distance[i], segment })),
  );
  const step = surface.length / MOST_ROWS;
  const rows: typeof all = [];
  all.forEach((row, i) => {
    const isEnd =
      i === 0 || all[i + 1]?.segment !== row.segment || all[i - 1].segment !== row.segment;
    if (isEnd || row.distance - rows[rows.length - 1].distance >= step) rows.push(row);
  });

  const positions = new Float32Array(rows.length * around * 3);
  rows.forEach(({ value }, r) => {
    for (let c = 0; c < around; c++) {
      const { x, y, z } = show(rowPoint(value, (2 * Math.PI * c) / around));
      positions.set([x, y, z], 3 * (r * around + c));
    }
  });
  const ring = (value: RowProfile, samples: number) =>
    Array.from({ length: samples + 1 }, (_, i) =>
      show(rowPoint(value, (2 * Math.PI * i) / samples)),
    );
  return {
    positions,
    around,
    parts: surface.segments.map((_, part) => [
      rows.findIndex(({ segment }) => segment === part),
      rows.findLastIndex(({ segment }) => segment === part),
    ]),
    points: surface.nodeDistances.map((distance) => flat(ring(rowAt(surface, distance).value, 96))),
    sides: surface.segments.map(({ rows: own }) =>
      flat(own.map(({ value }) => show(rowPoint(value, 0)))),
    ),
  };
}

const flat = (line: readonly Vec3[]): Float32Array<ArrayBuffer> =>
  Float32Array.from(line.flatMap(({ x, y, z }) => [x, y, z]));

function boundsOf(lines: readonly Float32Array[]): ObjectModel['bounds'] {
  const from = [0, 1, 2].map(() => Number.POSITIVE_INFINITY);
  const to = [0, 1, 2].map(() => Number.NEGATIVE_INFINITY);
  for (const line of lines) {
    for (let i = 0; i < line.length; i++) {
      from[i % 3] = Math.min(from[i % 3], line[i]);
      to[i % 3] = Math.max(to[i % 3], line[i]);
    }
  }
  const at = ([x, y, z]: readonly number[]): Vec3 => ({ x, y, z });
  return { from: at(from), to: at(to) };
}
