import { type Design, isClosed } from './design.ts';
import { hermite, interpolate, lastIndexAtOrBelow } from './numerics.ts';
import { MINIMUM_LIVE } from './pattern.ts';
import { fabricPerRadian, followColumn, rowAt, type Surface } from './surface.ts';

/** Where the working edge is on the shape: its fabric distance at ascending `turns`, linear between. */
export interface Path {
  readonly turns: readonly number[];
  readonly distances: readonly number[];
}

/**
 * The working edge on the surface, addressed by `turn`: the number of times it has gone round the
 * axis since the first stitch of the ring. Once it reaches the last row it goes once around on that
 * level.
 */
export interface Spiral {
  readonly surface: Surface;
  readonly rowHeight: number;
  readonly stitchWidth: number;
  readonly path: Path;
  /** Turn at which the edge reaches the last row. It is finished one turn later. */
  readonly levelTurn: number;
  readonly turns: Float64Array;
  /** Stitches that fit along the edge up to each of `turns`, and how many fit per turn there. */
  readonly fitted: Table;
  /**
   * Turns made up to each of `turns` if each part of a row counts by its length instead of its
   * angle. The same as `turns` on a surface of revolution.
   */
  readonly evened: Table;
  /** Longest step in following a column, in mm. */
  readonly columnStep: number;
}

interface Table {
  readonly values: Float64Array;
  readonly slopes: Float64Array;
}

/** Turns tabulated past the level turn, so that a full live edge can be looked up from anywhere. */
const OVERRUN = 3;

export const distanceAt = ({ path }: Spiral, turn: number): number =>
  interpolate(path.turns, path.distances, turn);

/** Fabric distance of the last row. The stitches left at a closed end cover the row that is missing. */
export const lastRowDistance = (surface: Surface, { shape, gauge }: Design): number =>
  surface.length - (isClosed(shape) ? gauge.rowHeight : 0);

/** Stitches that fit into the row at a fabric distance. */
export function rowStitches(surface: Surface, distance: number, stitchWidth: number): number {
  const { radius, fullness } = rowAt(surface, distance).value;
  return (2 * Math.PI * radius * (1 + fullness)) / stitchWidth;
}

/** One row up per turn. The ring is on average one row from the tip. */
export function evenPath(surface: Surface, design: Design): Path {
  const { rowHeight } = design.gauge;
  const last = lastRowDistance(surface, design);
  return { turns: [0, last / rowHeight - 0.5], distances: [rowHeight / 2, last] };
}

/** The path has to end where it reaches the last row. */
export function buildSpiral(
  surface: Surface,
  { gauge: { rowHeight, stitchWidth } }: Design,
  path: Path,
  resolution = 1,
): Spiral {
  const levelTurn = path.turns[path.turns.length - 1];
  const end = levelTurn + OVERRUN;
  const perTurn = surface.isRevolution ? 32 * resolution : surface.rowSamples;

  // Derivatives of the densities jump where the edge levels off and at nodes, so panels end there.
  const nodeTurns = surface.nodeDistances.map((distance) =>
    interpolate(path.distances, path.turns, distance),
  );
  const breaks = [0, levelTurn, end, ...nodeTurns]
    .filter((turn) => turn >= 0 && turn <= end)
    .sort((a, b) => a - b);
  const grid = [0];
  for (const next of breaks) {
    const from = grid[grid.length - 1];
    if (next - from < 1e-9) continue;
    const panels = Math.ceil((next - from) * perTurn);
    for (let i = 1; i <= panels; i++) grid.push(from + ((next - from) * i) / panels);
  }

  const table = (): Table => ({
    values: new Float64Array(grid.length),
    slopes: new Float64Array(grid.length),
  });
  const spiral: Spiral = {
    surface,
    rowHeight,
    stitchWidth,
    path,
    levelTurn,
    turns: Float64Array.from(grid),
    fitted: table(),
    evened: table(),
    columnStep: rowHeight / (2 * resolution),
  };
  const densitiesAt = (turn: number): readonly [fitted: number, evened: number] => {
    const distance = distanceAt(spiral, turn);
    const fitting = rowStitches(surface, distance, stitchWidth);
    // Fabric cannot be narrower than a spiral can be worked, however narrow the shape is.
    const whole = Math.max(MINIMUM_LIVE, fitting);
    if (surface.isRevolution || fitting < 1e-6) return [whole, 1];
    const angle = 2 * Math.PI * turn;
    const density = (2 * Math.PI * fabricPerRadian(surface, distance, angle)) / stitchWidth;
    return [(whole * density) / fitting, density / fitting];
  };
  // Gauss-Lobatto quadrature reuses the densities at the panel ends.
  const inner = Math.sqrt(1 / 5) / 2;
  let before = densitiesAt(0);
  const tables = [spiral.fitted, spiral.evened];
  tables.forEach(({ slopes }, k) => {
    slopes[0] = before[k];
  });
  for (let i = 1; i < grid.length; i++) {
    const width = grid[i] - grid[i - 1];
    const middle = (grid[i] + grid[i - 1]) / 2;
    const low = densitiesAt(middle - inner * width);
    const high = densitiesAt(middle + inner * width);
    const after = densitiesAt(grid[i]);
    for (let k = 0; k < tables.length; k++) {
      const { values, slopes } = tables[k];
      slopes[i] = after[k];
      values[i] = values[i - 1] + (width / 12) * (before[k] + 5 * (low[k] + high[k]) + after[k]);
    }
    before = after;
  }
  return spiral;
}

function lookUp({ turns }: Spiral, { values, slopes }: Table, turn: number): number {
  const i = Math.min(lastIndexAtOrBelow(turns, turn), turns.length - 2);
  const width = turns[i + 1] - turns[i];
  const t = (turn - turns[i]) / width;
  return hermite(values[i], values[i + 1], slopes[i] * width, slopes[i + 1] * width, t);
}

/** Number of stitches that fit along the edge up to a turn. */
export const fittedAt = (spiral: Spiral, turn: number): number =>
  lookUp(spiral, spiral.fitted, turn);

export const evenedAt = (spiral: Spiral, turn: number): number =>
  spiral.surface.isRevolution ? turn : lookUp(spiral, spiral.evened, turn);

/** Inverse of `evenedAt`. */
export function turnAt(spiral: Spiral, evened: number): number {
  if (spiral.surface.isRevolution) return evened;
  const { turns } = spiral;
  const { values } = spiral.evened;
  const i = Math.min(lastIndexAtOrBelow(values, evened), turns.length - 2);
  let low = turns[i];
  let high = turns[i + 1];
  let turn = low + ((high - low) * (evened - values[i])) / (values[i + 1] - values[i]);
  // Secant slopes suffice: the density hardly changes within a panel.
  const slope = (values[i + 1] - values[i]) / (high - low);
  for (let round = 0; round < 50; round++) {
    const error = evenedAt(spiral, turn) - evened;
    if (Math.abs(error) < 1e-12) break;
    if (error > 0) high = turn;
    else low = turn;
    const next = turn - error / slope;
    turn = next > low && next < high ? next : (low + high) / 2;
  }
  return turn;
}

/** Where the fabric column through a turn of the edge meets the edge again, one row further on. */
export function columnAhead(spiral: Spiral, turn: number): number {
  const { surface, columnStep, stitchWidth } = spiral;
  if (surface.isRevolution) return turn + 1;
  // Columns run together at a pole, where their direction means nothing.
  const isAtPole = (distance: number) => rowStitches(surface, distance, stitchWidth) < MINIMUM_LIVE;
  let from = distanceAt(spiral, turn);
  let to = distanceAt(spiral, turn + 1);
  let angle = 2 * Math.PI * turn;
  if (isAtPole(from)) return turn + 1;
  for (let round = 0; round < 20 && Math.abs(to - from) > 1e-8; round++) {
    if (isAtPole(to)) return turn + 1;
    angle = followColumn(surface, from, to, angle, columnStep);
    from = to;
    to = distanceAt(spiral, 1 + angle / (2 * Math.PI));
  }
  return 1 + angle / (2 * Math.PI);
}

/** Stitches that fit on the live edge when it starts at a turn, all the way to one row further on. */
export const fittingAt = (spiral: Spiral, turn: number): number =>
  fittedAt(spiral, columnAhead(spiral, turn)) - fittedAt(spiral, turn);
