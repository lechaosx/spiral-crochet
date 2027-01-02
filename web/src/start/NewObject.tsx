import { Pencil } from 'lucide-react';
import { Picture } from '../object/Picture.tsx';
import type { ProjectContent } from '../projects/project.ts';
import { STARTING_SHAPES } from '../projects/starting-shapes.ts';
import { keepUnfinished } from '../projects/unfinished.ts';
import { sizesOf } from '../shape/view.ts';
import { usePreferences } from '../ui/preferences.ts';
import { formatLength, formatNumber } from '../units.ts';

/** The ways to begin: with an empty drawing, or with a shape that is there. */
export function NewObject({ onBegin }: { readonly onBegin: (content: ProjectContent) => void }) {
  const [{ unit }] = usePreferences();
  return (
    <ul className="shapes">
      <li>
        {/* biome-ignore lint/a11y/useValidAnchor: it leads to a page, which going back leaves as it is */}
        <a className="button" href="#/new/drawing" onClick={() => keepUnfinished([])}>
          <span className="own">
            <Pencil aria-hidden="true" />
          </span>
          <strong>Draw your own</strong>
        </a>
      </li>
      {STARTING_SHAPES.map(({ id, content }) => {
        const { height, width } = sizesOf(content.design.shape);
        return (
          <li key={id}>
            <button type="button" onClick={() => onBegin(content)}>
              <Picture id={id} of={{ ...content, work: null }} />
              <strong>{content.design.name}</strong>
              <small>
                {formatNumber(height, unit)} × {formatLength(width, unit)}
              </small>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
