import { type OutlineSample, sampleOutline } from './section.ts';
import { pointAt, rowAt, rowPoint, type Surface, tangentsAt, type Vec3 } from './surface.ts';

/** Two layers of fabric with less room between their middles than their thickness takes. */
export interface Contact {
  /** Fabric distances of the two where they are closest, the smaller one first. */
  readonly distances: readonly [number, number];
  /** Between the middles of the two there; 0 where they cross. */
  readonly gapMm: number;
  /** Where along the fabric each of the two is too close to the other. */
  readonly ranges: readonly [Range, Range];
}

interface Range {
  readonly from: number;
  readonly to: number;
}

interface Place {
  readonly distance: number;
  readonly angle: number;
  readonly point: Vec3;
}

interface Sample extends Place {
  /** How far around its row it is, and the length of that, in mm. */
  readonly along: number;
  readonly around: number;
}

/**
 * Fabric between two places, in thicknesses, up to which they are parts of one bend. How tight a bend
 * is and what rounds off a corner are matters of their own. The two sides of a row are joined at both
 * of their ends, so they take more to be two layers.
 */
export const BEND_ALONG_COLUMN = 4;
const BEND_ALONG_ROW = 6;

/** Layers closer than this part of the thickness are in the same place. */
const SAME_PLACE = 0.02;

/** Places to look at, at most. Beyond that they are further apart than the fabric is thick. */
const MOST_PLACES = 50_000;

const minus = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const sizeOf = (a: Vec3) => Math.sqrt(dot(a, a));

/** The shorter of the two ways around a circle that end at the same place, with its direction. */
const shorterWay = (way: number, circle: number) => way - circle * Math.round(way / circle);

/** Places all over the surface. One column stands for all of those of a surface of revolution. */
function samplePlaces(surface: Surface, thickness: number): { spacing: number; places: Sample[] } {
  const { length, lobes, isRevolution, rowSamples, segments } = surface;
  const area = segments.reduce(
    (sum, { rows, distance }) =>
      rows.reduce(
        (part, { value }, i) =>
          i === 0 ? part : part + 2 * Math.PI * value.radius * (distance[i] - distance[i - 1]),
        sum,
      ),
    0,
  );
  const least = isRevolution ? length / MOST_PLACES : Math.sqrt(area / MOST_PLACES);
  const spacing = Math.max(thickness, least);
  const places: Sample[] = [];
  const outline: OutlineSample = { radius: 0, slope: 0, rate: 0 };
  const rows = Math.ceil(length / spacing);
  for (let i = 0; i <= rows; i++) {
    const distance = (length * i) / rows;
    const row = rowAt(surface, distance).value;
    const around = 2 * Math.PI * row.radius;
    const add = (angle: number, along: number) =>
      places.push({ distance, angle, along, around, point: rowPoint(row, lobes, angle) });
    if (isRevolution) {
      add(0, 0);
      continue;
    }
    // Evenly along the row, whatever its outline.
    const apart = around / Math.max(3, Math.ceil(around / spacing));
    const turn = (2 * Math.PI) / rowSamples;
    let passed = 0;
    let next = 0;
    for (let k = 0; k < rowSamples; k++) {
      sampleOutline(row, row, lobes, k * turn - row.twist, outline);
      const step = row.scale * Math.hypot(outline.radius, outline.slope) * turn;
      for (; next < Math.min(around - apart / 2, passed + step); next += apart) {
        add((k + (next - passed) / step) * turn, next);
      }
      passed += step;
    }
  }
  return { spacing, places };
}

/**
 * Goes over the surface from a place towards a point, by steps no longer than `longest`, for as long
 * as that gets closer: it stays on the layer that it starts from.
 */
function approach(surface: Surface, from: Place, target: Vec3, longest: number): Place {
  let { distance, angle, point } = from;
  let gap = sizeOf(minus(target, point));
  for (let step = 0; step < 30; step++) {
    const { along, across } = tangentsAt(surface, distance, angle);
    const wanted = minus(target, point);
    const [aa, ac, cc] = [dot(along, along), dot(along, across), dot(across, across)];
    const [aw, cw] = [dot(along, wanted), dot(across, wanted)];
    // Around a pole every direction is across.
    const isPole = surface.isRevolution || aa < 1e-9;
    let onward = isPole ? cw / cc : (aa * cw - ac * aw) / (aa * cc - ac * ac);
    onward = Math.min(surface.length - distance, Math.max(-distance, onward));
    const turn = isPole ? 0 : (aw - ac * onward) / aa;
    const size = Math.sqrt(
      Math.max(0, turn * turn * aa + 2 * turn * onward * ac + onward * onward * cc),
    );
    if (!(size > 1e-7)) break;
    let isCloser = false;
    // Where the surface bends, a whole step can lead too far.
    for (let part = Math.min(1, longest / size); !isCloser && part * size > 1e-7; part /= 4) {
      const next = Math.min(surface.length, Math.max(0, distance + part * onward));
      const nextPoint = pointAt(surface, next, angle + part * turn);
      const nextGap = sizeOf(minus(target, nextPoint));
      isCloser = nextGap < gap;
      if (isCloser) {
        [distance, point, gap] = [next, nextPoint, nextGap];
        angle += part * turn;
      }
    }
    if (!isCloser) break;
  }
  return { distance, angle, point };
}

/** Length of the fabric between two places, on a way that is straight in distance and angle. */
function fabricBetween(surface: Surface, a: Place, b: Place): number {
  const turn = shorterWay(b.angle - a.angle, 2 * Math.PI);
  const steps = 8;
  let length = 0;
  let before = a.point;
  for (let i = 1; i <= steps; i++) {
    const distance = a.distance + ((b.distance - a.distance) * i) / steps;
    const next = pointAt(surface, distance, a.angle + (turn * i) / steps);
    length += sizeOf(minus(next, before));
    before = next;
  }
  return length;
}

/** How much of the thickness at a place lies in a direction, on one side of its middle. */
function halfThickness(surface: Surface, place: Place, towards: Vec3, thickness: number): number {
  const { along: a, across: b } = tangentsAt(surface, place.distance, place.angle);
  const normal = { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
  const size = sizeOf(normal) * sizeOf(towards);
  return size === 0 ? thickness / 2 : (thickness / 2) * Math.abs(dot(normal, towards) / size);
}

interface Meeting {
  /** The two places, the one nearer to the start of the work first. */
  readonly pair: readonly [Place, Place];
  readonly gap: number;
}

const inOrder = (a: Place, b: Place): readonly [Place, Place] =>
  a.distance <= b.distance ? [a, b] : [b, a];

/** Finds where layers touch or cross that are not parts of one bend, each such stretch once. */
export function findContacts(surface: Surface, thickness: number): Contact[] {
  const { spacing, places } = samplePlaces(surface, thickness);
  const bend = Math.max(1, spacing / thickness) * thickness;
  const isBend = (alongColumn: number, alongRow: number) =>
    alongColumn / (BEND_ALONG_COLUMN * bend) + alongRow / (BEND_ALONG_ROW * bend) <= 1;
  const isNeighbour = (a: Sample, b: Sample) => {
    const alongRow = shorterWay(a.along - b.along, Math.min(a.around, b.around));
    return isBend(Math.abs(a.distance - b.distance), Math.abs(alongRow));
  };
  const isOneBend = (a: Place, b: Place) => {
    const between = fabricBetween(surface, a, b);
    // A sideways shift packs the rows closer than their average on one side.
    const alongColumn = Math.min(between, Math.abs(a.distance - b.distance));
    return isBend(alongColumn, between - alongColumn);
  };
  // The place on the other layer that is nearest to a point can be between four samples.
  const reach = Math.hypot(thickness, spacing * Math.SQRT1_2);

  const cellOf = (value: number) => Math.floor(value / reach);
  const size = 2 ** Math.ceil(Math.log2(2 * places.length));
  const hash = (x: number, y: number, z: number) =>
    (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
  const first = new Int32Array(size).fill(-1);
  const following = new Int32Array(places.length);
  places.forEach(({ point }, i) => {
    const cell = hash(cellOf(point.x), cellOf(point.y), cellOf(point.z));
    following[i] = first[cell];
    first[cell] = i;
  });

  /** Places within reach that are not parts of the same bend, the nearest first. */
  const othersNear = (place: Sample): Sample[] => {
    const { x, y, z } = place.point;
    const found: { readonly other: Sample; readonly gap: number }[] = [];
    const sides = surface.isRevolution ? 0 : 1;
    for (let i = cellOf(x) - 1; i <= cellOf(x) + 1; i++) {
      for (let j = cellOf(y) - sides; j <= cellOf(y) + sides; j++) {
        for (let k = cellOf(z) - 1; k <= cellOf(z) + 1; k++) {
          for (let n = first[hash(i, j, k)]; n >= 0; n = following[n]) {
            const other = places[n];
            const [dx, dy, dz] = [other.point.x - x, other.point.y - y, other.point.z - z];
            const gap = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (gap < reach && !isNeighbour(place, other)) found.push({ other, gap });
          }
        }
      }
    }
    return found.sort((a, b) => a.gap - b.gap).map(({ other }) => other);
  };
  const isSameLayer = (a: Place, b: Place) =>
    fabricBetween(surface, approach(surface, a, b.point, spacing), b) < spacing / 4;

  const meetings: Meeting[] = [];
  for (const place of places) {
    const other = othersNear(place).find((one) => !isSameLayer(place, one));
    if (other === undefined) continue;
    const foot = approach(surface, other, place.point, spacing);
    const between = minus(foot.point, place.point);
    const gap = sizeOf(between);
    const needed =
      halfThickness(surface, place, between, thickness) +
      halfThickness(surface, foot, between, thickness);
    if (gap < needed * (1 - 1e-6) && !isOneBend(place, foot) && !isSameLayer(place, foot)) {
      meetings.push({ pair: inOrder(place, foot), gap });
    }
  }

  return groupMeetings(meetings, 2 * spacing).map((group) => {
    const closest = group.reduce((a, b) => (b.gap < a.gap ? b : a));
    let { pair, gap } = closest;
    // From one to the other and back they come to where the layers cross, if they do.
    for (let step = 0; step < 200 && gap > 0; step++) {
      const low = approach(surface, pair[0], pair[1].point, spacing);
      const high = approach(surface, pair[1], low.point, spacing);
      const closer = sizeOf(minus(low.point, high.point));
      if (!(closer < gap - 1e-9) || isOneBend(low, high) || isSameLayer(low, high)) break;
      [pair, gap] = [inOrder(low, high), closer];
    }
    const range = (side: 0 | 1): Range => {
      const distances = group.map((one) => one.pair[side].distance);
      return { from: Math.min(...distances), to: Math.max(...distances) };
    };
    return {
      distances: [pair[0].distance, pair[1].distance],
      gapMm: gap < SAME_PLACE * thickness ? 0 : gap,
      ranges: [range(0), range(1)],
    };
  });
}

/** Puts together what is within about `apart` of each other on both layers. */
function groupMeetings(meetings: readonly Meeting[], apart: number): Meeting[][] {
  const cells = new Map<string, Meeting[]>();
  const key = (i: number, j: number) => `${i} ${j}`;
  for (const meeting of meetings) {
    const [i, j] = meeting.pair.map(({ distance }) => Math.floor(distance / apart));
    const cell = cells.get(key(i, j));
    if (cell === undefined) cells.set(key(i, j), [meeting]);
    else cell.push(meeting);
  }
  const groups: Meeting[][] = [];
  for (const start of cells.keys()) {
    const group: Meeting[] = [];
    const open = [start];
    for (let at = open.pop(); at !== undefined; at = open.pop()) {
      const cell = cells.get(at);
      if (cell === undefined) continue;
      cells.delete(at);
      group.push(...cell);
      const [i, j] = at.split(' ').map(Number);
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) open.push(key(i + di, j + dj));
      }
    }
    if (group.length > 0) groups.push(group);
  }
  return groups;
}
