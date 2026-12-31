import type { ProjectContent } from '../projects/project.ts';
import { sketchOf } from '../shape/nodes.ts';
import { extentOf } from '../shape/view.ts';
import { Guard } from './Guard.tsx';

interface ThumbnailProps extends Pick<ProjectContent, 'design' | 'startsAt'> {
  /** How far along its side it is made, in mm. Only that is filled, and all of it without this. */
  readonly made?: number;
}

/** The object as seen from the front. Its size is given to the styles in mm, for true scale. */
export const Thumbnail = (props: ThumbnailProps) => (
  <Guard fallback={<svg className="thumbnail" aria-hidden="true" />}>
    <Picture {...props} />
  </Guard>
);

function Picture({ design: { shape }, startsAt, made }: ThumbnailProps) {
  const sketched = sketchOf(shape).flatMap(({ rows: own }) => own);
  let distance = 0;
  const rows = sketched.map((row, i): Row => {
    const { radius, z } = sketched[i - 1] ?? row;
    distance += Math.hypot(row.radius - radius, row.z - z);
    const { left, right } = extentOf(row, shape, 'front');
    return { left, right, y: startsAt === 'top' ? row.z : -row.z, distance };
  });
  const [left, right] = [
    Math.min(...rows.map((row) => row.left)),
    Math.max(...rows.map((row) => row.right)),
  ];
  const ys = rows.map(({ y }) => y);
  const top = Math.min(...ys);
  const [width, height] = [Math.max(1, right) - left, Math.max(top + 1, ...ys) - top];
  return (
    <svg
      className="thumbnail"
      aria-hidden="true"
      viewBox={`${left} ${top} ${width} ${height}`}
      preserveAspectRatio="xMidYMid"
      style={{ '--width': width, '--height': height } as React.CSSProperties}
    >
      {made !== undefined && (
        <polygon className="whole" points={outlineOf(rows)} vectorEffect="non-scaling-stroke" />
      )}
      {made !== 0 && (
        <polygon
          points={outlineOf(made === undefined ? rows : upTo(rows, made))}
          vectorEffect="non-scaling-stroke"
        />
      )}
    </svg>
  );
}

/** A row from its left end to its right, and how far along the side it lies. */
interface Row {
  readonly left: number;
  readonly right: number;
  readonly y: number;
  readonly distance: number;
}

const outlineOf = (rows: readonly Row[]): string =>
  [...rows.map(({ right, y }) => [right, y]), ...rows.toReversed().map(({ left, y }) => [left, y])]
    .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');

function upTo(rows: readonly Row[], distance: number): readonly Row[] {
  const next = rows.findIndex((row) => row.distance > distance);
  if (next < 1) return rows;
  const [from, to] = [rows[next - 1], rows[next]];
  const part = (distance - from.distance) / (to.distance - from.distance);
  const at = (key: keyof Row) => from[key] + part * (to[key] - from[key]);
  const last = { left: at('left'), right: at('right'), y: at('y'), distance };
  return [...rows.slice(0, next), last];
}
