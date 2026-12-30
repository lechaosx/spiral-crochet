import {
  type Design,
  type Generation,
  type Pattern,
  type RowProfile,
  roundMarkers,
  rowAt,
  rowPoint,
  type Surface,
  type Vec3,
} from '@spiral-crochet/core';
import { spotAt } from '../pattern/spot.ts';
import type { StartsAt } from '../shape/view.ts';

/**
 * The worked object as it is shown, in flat arrays that a worker can hand over without copying.
 * Places are in mm: x to the right, y up and z towards whoever looks at it from the front.
 */
export interface ObjectModel {
  readonly fabric: Fabric;
  readonly stitches: StitchTable;
  /** Along the top of the stitches in working order: start, middle, start of the next, and so on. */
  readonly spiral: Float32Array<ArrayBuffer>;
  /** Away from the outside of the fabric, at every place of `spiral`. */
  readonly outward: Float32Array<ArrayBuffer>;
  readonly drawn: DrawnShape;
  /** First stitch of every round. */
  readonly rounds: Int32Array<ArrayBuffer>;
  /** The stitch that lies furthest from the drawn shape. */
  readonly furthest: number;
  /** Part of the stitches that lie as close to it as one stitch more or less in the row puts them. */
  readonly closeShare: number;
  readonly bounds: { readonly from: Vec3; readonly to: Vec3 };
  readonly stitchWidth: number;
  readonly thickness: number;
}

/** Corners of a stitch: its lower edge and its upper one, each from start to end. */
export const CORNERS = 6;
/** Numbers that say how a stitch looks. */
export const LOOKS = 4;

/**
 * Every stitch as a patch of fabric between the stitches it is worked into and its own top edge. The
 * patches of stitches that are joined share an edge. After the stitches come patches for the end
 * that is drawn together.
 */
export interface Fabric {
  readonly positions: Float32Array<ArrayBuffer>;
  /** Outward directions, times 127, with an unused fourth number. */
  readonly normals: Int8Array<ArrayBuffer>;
  /**
   * For every corner: where the legs of the stitch stand on the lower edge, from 0 to 1, the first
   * and the last one, then its kind, then how far it lies outside the drawn shape, in stitches.
   */
  readonly looks: Float32Array<ArrayBuffer>;
}

export const KINDS = { plain: 0, increase: 1, decrease: 2, drawnTogether: 3 } as const;

/** What is known about every stitch, by its index. */
export interface StitchTable {
  readonly count: number;
  /** The operation that made it; -1 in the ring. */
  readonly operation: Int32Array<ArrayBuffer>;
  /** The stitches it is worked into: the first one, and how many. */
  readonly firstParent: Int32Array<ArrayBuffer>;
  readonly parents: Int32Array<ArrayBuffer>;
  /** Stitches around the edge after its operation. */
  readonly around: Int32Array<ArrayBuffer>;
  /** Stitches in its row beyond those that the drawn shape asks for. */
  readonly surplus: Float32Array<ArrayBuffer>;
  /** How far it lies outside the drawn shape, sideways in mm. Negative inside. */
  readonly outside: Float32Array<ArrayBuffer>;
  /** Fabric from the start of the work, in mm. */
  readonly distance: Float32Array<ArrayBuffer>;
  /** Its height on the profile: the section, plus how far along that it is, from 0 to 1. */
  readonly place: Float32Array<ArrayBuffer>;
}

export interface DrawnShape {
  readonly positions: Float32Array<ArrayBuffer>;
  readonly normals: Int8Array<ArrayBuffer>;
  readonly triangles: Uint32Array<ArrayBuffer>;
  /** Lines around it and along it, as pairs of places. */
  readonly net: Float32Array<ArrayBuffer>;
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
    section: { ...node.section, twist: -node.section.twist },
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

/** Radius that one stitch more or less in a row makes, in mm. */
export const radiusOfStitch = (stitchWidth: number): number => stitchWidth / (2 * Math.PI);

export function describeObject(
  { gauge, shape }: Design,
  { pattern, surface }: Generated,
  startsAt: StartsAt,
): ObjectModel {
  const show = shownAt(startsAt);
  const { stitches } = pattern;
  const count = stitches.length;
  const spiral = layEdges(stitches.map(({ approximated }) => show(approximated)));
  const table = describeStitches(pattern, surface);
  const perStitch = radiusOfStitch(gauge.stitchWidth);

  const centreOf = ({ x, y, z }: RowProfile) => show({ x, y, z });
  const startRow = rowAt(surface, 0).value;
  const start = centreOf(startRow);
  // The first round stands on a chain that lies along the edge of the shape.
  const chain =
    pattern.start === 'chain' &&
    layEdges(
      stitches
        .slice(0, pattern.ringStitches)
        .map(({ turn }) => show(rowPoint(startRow, surface.lobes, 2 * Math.PI * turn))),
    );
  const end = centreOf(rowAt(surface, surface.length).value);
  const gathered = shape.end === 'closed' ? Math.min(pattern.taperStitches, count) : 0;
  const outward = new Float32Array(spiral.length);
  const fabric: Fabric = {
    positions: new Float32Array((count + gathered) * CORNERS * 3),
    normals: new Int8Array((count + gathered) * CORNERS * 4),
    looks: new Float32Array((count + gathered) * CORNERS * LOOKS),
  };

  const lower = new Float32Array(9);
  const lowerNormals = new Float32Array(9);
  /** Writes the lower edge of a stitch, and returns where its legs stand on it and its kind. */
  const layLower = (i: number): readonly [number, number, number] => {
    const { operation, parents } = stitches[i];
    if (operation === null) {
      if (chain) lower.set(chain.subarray(6 * i, 6 * i + 9));
      else for (let k = 0; k < 3; k++) lower.set([start.x, start.y, start.z], 3 * k);
      return [0.5, 0.5, KINDS.plain];
    }
    const { consumes, produces, firstParent, firstChild } = pattern.operations[operation];
    const nth = i - firstChild;
    // Places on the edge below in half stitches, as the spiral is.
    const from = 2 * (firstParent + (consumes * nth) / produces);
    const to = 2 * (firstParent + (consumes * (nth + 1)) / produces);
    for (let k = 0; k < 3; k++) {
      const at = from + ((to - from) * k) / 2;
      interpolate(spiral, at, lower, 3 * k);
      interpolate(outward, at, lowerNormals, 3 * k);
    }
    const legAt = (parent: number) =>
      to === from ? 0.5 : (2 * (firstParent + parent) + 1 - from) / (to - from);
    const kind =
      produces > consumes && consumes > 0
        ? KINDS.increase
        : consumes > produces
          ? KINDS.decrease
          : KINDS.plain;
    return [legAt(0), legAt(Math.max(0, parents.length - 1)), kind];
  };

  const middle = new Float32Array(3);
  for (let i = 0; i < count; i++) {
    const [firstLeg, lastLeg, kind] = layLower(i);
    outwardAt(spiral, i, lower.subarray(3, 6), middle);
    // A stitch that has no height has no direction of its own.
    if (middle.every((value) => value === 0) && i > 0) {
      middle.set(outward.subarray(6 * i - 3, 6 * i));
    }
    outward.set(middle, 6 * i + 3);
    if (i === 0) outward.set(middle, 0);
    else blend(outward, 6 * i - 3, 6 * i + 3, 6 * i);
    // Until the next stitch is known.
    outward.set(middle, 6 * i + 6);
    if (stitches[i].operation === null) {
      for (let k = 0; k < 3; k++) lowerNormals.set(middle, 3 * k);
    }
    const corner = i * CORNERS;
    const off = table.outside[i] / perStitch;
    fabric.positions.set(lower, 3 * corner);
    fabric.positions.set(spiral.subarray(6 * i, 6 * i + 9), 3 * corner + 9);
    for (let k = 0; k < CORNERS; k++) {
      fabric.looks.set([firstLeg, lastLeg, kind, off], LOOKS * (corner + k));
      if (k < 3) writeNormal(fabric.normals, corner + k, lowerNormals, 3 * k);
    }
  }
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) {
      writeNormal(fabric.normals, i * CORNERS + 3 + k, outward, 6 * i + 3 * k);
    }
  }
  for (let i = 0; i < gathered; i++) {
    const edge = count - gathered + i;
    const corner = (count + i) * CORNERS;
    fabric.positions.set(spiral.subarray(6 * edge, 6 * edge + 9), 3 * corner);
    for (let k = 0; k < 3; k++) {
      fabric.positions.set([end.x, end.y, end.z], 3 * (corner + 3 + k));
    }
    for (let k = 0; k < CORNERS; k++) {
      fabric.looks.set([0.5, 0.5, KINDS.drawnTogether, 0], LOOKS * (corner + k));
      writeNormal(fabric.normals, corner + k, outward, 6 * edge + 3 * (k % 3));
    }
  }

  let furthest = 0;
  let close = 0;
  for (let i = 0; i < count; i++) {
    const off = Math.abs(table.outside[i]);
    if (off > Math.abs(table.outside[furthest])) furthest = i;
    if (off <= perStitch) close++;
  }
  const drawn = describeDrawn(surface, show);
  return {
    fabric,
    stitches: table,
    spiral,
    outward,
    drawn,
    rounds: Int32Array.from(roundMarkers(pattern), ({ stitch }) => stitch),
    furthest,
    closeShare: close / count,
    bounds: boundsOf([spiral, drawn.positions]),
    stitchWidth: gauge.stitchWidth,
    thickness: gauge.thickness,
  };
}

/** What a worker can hand over instead of copying it. */
export const buffersOf = ({ fabric, stitches, spiral, outward, drawn, rounds }: ObjectModel) => [
  ...[spiral, outward, rounds].map(({ buffer }) => buffer),
  ...[fabric.positions, fabric.normals, fabric.looks].map(({ buffer }) => buffer),
  ...[drawn.positions, drawn.normals, drawn.triangles, drawn.net].map(({ buffer }) => buffer),
  ...[...drawn.points, ...drawn.sides].map(({ buffer }) => buffer),
  ...Object.values(stitches).flatMap((values) => (typeof values === 'number' ? [] : values.buffer)),
];

/**
 * The top edges of stitches with the given middles, joined up: where each starts and its middle, and
 * at last where the last one ends. Between two middles the edge follows the curve through them.
 */
function layEdges(middles: readonly Vec3[]): Float32Array<ArrayBuffer> {
  const count = middles.length;
  const edge = new Float32Array(3 * (2 * count + 1));
  const at = (i: number) => middles[Math.max(0, Math.min(count - 1, i))];
  const put = (index: number, weights: readonly (readonly [number, number])[]) => {
    for (const [i, weight] of weights) {
      const { x, y, z } = at(i);
      edge[3 * index] += weight * x;
      edge[3 * index + 1] += weight * y;
      edge[3 * index + 2] += weight * z;
    }
  };
  // The ends of the row go on along the parabola through the last three.
  const beyond = [15 / 8, -10 / 8, 3 / 8];
  const beside = [3 / 8, 6 / 8, -1 / 8];
  const last = count - 1;
  for (let i = 0; i < count; i++) put(2 * i + 1, [[i, 1]]);
  put(
    0,
    beyond.map((weight, k) => [k, weight]),
  );
  put(
    2 * count,
    beyond.map((weight, k) => [last - k, weight]),
  );
  for (let i = 1; i < count; i++) {
    if (i === 1) {
      put(
        2,
        beside.map((weight, k) => [k, weight]),
      );
    } else if (i === last) {
      put(
        2 * i,
        beside.map((weight, k) => [last - k, weight]),
      );
    } else {
      put(2 * i, [
        [i - 2, -1 / 16],
        [i - 1, 9 / 16],
        [i, 9 / 16],
        [i + 1, -1 / 16],
      ]);
    }
  }
  return edge;
}

/** Reads a line of places between two of them. */
function interpolate(line: Float32Array, at: number, out: Float32Array, offset: number): void {
  const last = line.length / 3 - 1;
  const before = Math.max(0, Math.min(last - 1, Math.floor(at)));
  const t = Math.min(1, at - before);
  for (let k = 0; k < 3; k++) {
    out[offset + k] = (1 - t) * line[3 * before + k] + t * line[3 * before + 3 + k];
  }
}

/** Unit vector out of the fabric at a stitch that stands on a place; all zero if it has no height. */
function outwardAt(spiral: Float32Array, stitch: number, foot: Float32Array, out: Float32Array) {
  const [a, m, b] = [6 * stitch, 6 * stitch + 3, 6 * stitch + 6];
  const [ax, ay, az] = [0, 1, 2].map((k) => spiral[b + k] - spiral[a + k]);
  const [ux, uy, uz] = [0, 1, 2].map((k) => spiral[m + k] - foot[k]);
  // What is shown is a mirror image of the coordinates of core, where the order is the usual one.
  const x = uy * az - uz * ay;
  const y = uz * ax - ux * az;
  const z = ux * ay - uy * ax;
  const size = Math.hypot(x, y, z);
  out.set(size < 1e-6 ? [0, 0, 0] : [x / size, y / size, z / size]);
}

function blend(line: Float32Array, a: number, b: number, out: number): void {
  const [x, y, z] = [0, 1, 2].map((k) => line[a + k] + line[b + k]);
  const size = Math.hypot(x, y, z) || 1;
  line.set([x / size, y / size, z / size], out);
}

function writeNormal(normals: Int8Array, corner: number, from: Float32Array, at: number): void {
  for (let k = 0; k < 3; k++) normals[4 * corner + k] = Math.round(127 * from[at + k]);
}

function describeStitches(pattern: Pattern, surface: Surface): StitchTable {
  const { stitches, operations, ringStitches } = pattern;
  const count = stitches.length;
  const table: StitchTable = {
    count,
    operation: new Int32Array(count),
    firstParent: new Int32Array(count),
    parents: new Int32Array(count),
    around: new Int32Array(count),
    surplus: new Float32Array(count),
    outside: new Float32Array(count),
    distance: new Float32Array(count),
    place: new Float32Array(count),
  };
  stitches.forEach((stitch, i) => {
    const { operation, parents, distance, turn, live, target, intended, approximated } = stitch;
    table.operation[i] = operation ?? -1;
    table.firstParent[i] = parents[0] ?? -1;
    table.parents[i] = parents.length;
    table.around[i] = operation === null ? ringStitches : operations[operation].live;
    table.surplus[i] = live - target;
    table.distance[i] = distance;
    const { segment, at } = spotAt(surface, distance);
    table.place[i] = segment + at;
    // The direction out of the drawn outline there, from two places close by.
    const row = rowAt(surface, distance).value;
    const angle = 2 * Math.PI * turn;
    const before = rowPoint(row, surface.lobes, angle - 1e-3);
    const after = rowPoint(row, surface.lobes, angle + 1e-3);
    const [x, y] = [after.y - before.y, before.x - after.x];
    const [dx, dy] = [approximated.x - intended.x, approximated.y - intended.y];
    table.outside[i] = (dx * x + dy * y) / (Math.hypot(x, y) || 1);
  });
  return table;
}

/** Rows and columns of the drawn shape as it is shown, whatever the size of the object. */
const MOST_ROWS = 220;
const NET = { rows: 24, columns: 16 };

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
  const normals = new Int8Array(rows.length * around * 4);
  rows.forEach(({ value }, r) => {
    for (let c = 0; c < around; c++) {
      const { x, y, z } = show(rowPoint(value, surface.lobes, (2 * Math.PI * c) / around));
      positions.set([x, y, z], 3 * (r * around + c));
    }
  });
  const place = (r: number, c: number, k: number) =>
    positions[3 * (r * around + ((c + around) % around)) + k];
  rows.forEach(({ segment }, r) => {
    // A corner between two sections keeps the direction of each side.
    const above = rows[r + 1]?.segment === segment ? r + 1 : r;
    const below = rows[r - 1]?.segment === segment ? r - 1 : r;
    for (let c = 0; c < around; c++) {
      // At the axis a row is a point, and the direction along it is that of the next one.
      const side = rows[r].value.radius > 1e-3 ? r : above === r ? below : above;
      const [ax, ay, az] = [0, 1, 2].map((k) => place(side, c + 1, k) - place(side, c - 1, k));
      const [ux, uy, uz] = [0, 1, 2].map((k) => place(above, c, k) - place(below, c, k));
      const [x, y, z] = [uy * az - uz * ay, uz * ax - ux * az, ux * ay - uy * ax];
      const size = Math.hypot(x, y, z) || 1;
      normals.set(
        [x, y, z].map((value) => Math.round((127 * value) / size)),
        4 * (r * around + c),
      );
    }
  });
  const triangles = new Uint32Array((rows.length - 1) * around * 6);
  for (let r = 0, t = 0; r + 1 < rows.length; r++) {
    for (let c = 0; c < around; c++, t += 6) {
      const [a, b] = [r * around + c, r * around + ((c + 1) % around)];
      triangles.set([a, a + around, b, b, a + around, b + around], t);
    }
  }

  const ring = (value: RowProfile, samples: number) =>
    Array.from({ length: samples + 1 }, (_, i) =>
      show(rowPoint(value, surface.lobes, (2 * Math.PI * i) / samples)),
    );
  const net: number[] = [];
  const join = (line: readonly Vec3[]) => {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      net.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
  };
  for (let i = 0; i <= NET.rows; i++) {
    join(ring(rowAt(surface, (surface.length * i) / NET.rows).value, around));
  }
  for (let i = 0; i < NET.columns; i++) {
    const angle = (2 * Math.PI * i) / NET.columns;
    join(rows.map(({ value }) => show(rowPoint(value, surface.lobes, angle))));
  }
  const flat = (line: readonly Vec3[]) =>
    Float32Array.from(line.flatMap(({ x, y, z }) => [x, y, z]));
  return {
    positions,
    normals,
    triangles,
    net: Float32Array.from(net),
    points: surface.nodeDistances.map((distance) => flat(ring(rowAt(surface, distance).value, 96))),
    sides: surface.segments.map(({ rows: own }) =>
      flat(own.map(({ value }) => show(rowPoint(value, surface.lobes, 0)))),
    ),
  };
}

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
