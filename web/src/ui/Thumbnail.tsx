import type { ProjectContent } from '../projects/project.ts';
import { sketchOf } from '../shape/nodes.ts';
import { extentOf } from '../shape/view.ts';
import { Guard } from './Guard.tsx';

/** The object as seen from the front. Its size is given to the styles in mm, for true scale. */
export const Thumbnail = (content: ProjectContent) => (
  <Guard fallback={<svg className="thumbnail" aria-hidden="true" />}>
    <Picture {...content} />
  </Guard>
);

/** Lines across the object, which make it read as crocheted. */
const LINES = 14;

function Picture({ design: { shape }, startsAt }: ProjectContent) {
  const rows = sketchOf(shape)
    .flatMap(({ rows: own }) => own)
    .map((row) => ({ ...extentOf(row, shape, 'front'), y: startsAt === 'top' ? row.z : -row.z }));
  const outline = [
    ...rows.map(({ right, y }) => [right, y]),
    ...rows.toReversed().map(({ left, y }) => [left, y]),
  ];
  const [xs, ys] = [outline.map(([x]) => x), outline.map(([, y]) => y)];
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(1, ...xs) - left, Math.max(top + 1, ...ys) - top];
  const path = outline.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const gap = Math.max(width, height) / LINES;
  const lines: typeof rows = [];
  for (const row of rows) {
    if (Math.abs(row.y - (lines.at(-1)?.y ?? rows[0].y)) >= gap) lines.push(row);
  }
  return (
    <svg
      className="thumbnail"
      aria-hidden="true"
      viewBox={`${left} ${top} ${width} ${height}`}
      preserveAspectRatio="xMidYMax"
      style={{ '--width': width, '--height': height } as React.CSSProperties}
    >
      <polygon points={path} vectorEffect="non-scaling-stroke" />
      {lines.map(({ left: from, right: to, y }) => (
        <path
          key={y}
          d={`M${from} ${y}Q${(from + to) / 2} ${y + (to - from) / 12} ${to} ${y}`}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}
