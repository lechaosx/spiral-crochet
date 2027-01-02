import { useRef } from 'react';
import { addressOf } from '../address.ts';
import { Grid } from '../editor/sheet.tsx';
import { boxFromFront, polarToMeasure } from '../object/from-front.ts';
import { Picture } from '../object/Picture.tsx';
import { shownOf } from '../object/pictures.ts';
import type { Project } from '../projects/project.ts';
import { fitView, type Size, toScreen } from '../shape/view.ts';
import { useSize } from '../ui/use-size.ts';

/** An object on graph paper that is true to its size. A press opens it. */
export function Ground({ project }: { readonly project: Project }) {
  const root = useRef<HTMLDivElement>(null);
  const size = useSize(root);
  return (
    // Its button does the same.
    <div ref={root} className="ground" aria-hidden="true">
      {size.width > 0 && (
        <a
          href={project.deletedAt === null ? addressOf(project.id, false) : undefined}
          tabIndex={-1}
        >
          <Standing {...{ project, size }} />
        </a>
      )}
    </div>
  );
}

function Standing({ project, size }: { readonly project: Project; readonly size: Size }) {
  const { design, startsAt } = shownOf(project);
  const box = boxFromFront(design.shape, startsAt, polarToMeasure(design.shape, startsAt));
  // Its lowest edge is on a line.
  const bounds = { left: box.left, right: box.right, from: box.top - box.bottom, to: 0 };
  const margin = 0.08 * Math.min(size.width, size.height);
  const view = fitView(bounds, size, 'top', { top: margin, bottom: margin, sides: margin });
  const { x, y } = toScreen(view, size, 'top', bounds.left, bounds.from);
  return (
    <>
      <svg aria-hidden="true">
        <Grid view={view} size={size} startsAt="top" hasAxis={false} />
      </svg>
      <span
        className={`standing ${project.deletedAt === null ? '' : 'gone'}`}
        style={{
          left: x,
          top: y,
          width: (bounds.right - bounds.left) * view.scale,
          height: (bounds.to - bounds.from) * view.scale,
        }}
      >
        <Picture id={project.id} of={project} isLarge />
      </span>
    </>
  );
}
