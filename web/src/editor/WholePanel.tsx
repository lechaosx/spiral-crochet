import { type Method, partNames } from '@spiral-crochet/core';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { METHOD_NAMES } from '../pattern/text.ts';
import type { ProjectContent } from '../projects/project.ts';
import { Choice } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import type { Opened } from './selection.ts';
import { workedWith } from './YarnPanel.tsx';

interface WholePanelProps {
  readonly content: ProjectContent;
  readonly onOpen: (opened: Opened) => void;
  /** Some of it is crocheted, so where the work starts is settled. */
  readonly isBegun: boolean;
  /** All of it is, so nothing can be changed any more. */
  readonly isAllKept: boolean;
  readonly onCommit: (content: ProjectContent) => void;
  /** Its name and the ways to share it, where the top of the window has no room for them. */
  readonly head: ReactNode;
}

/** What is set for all of the object. */
export function WholePanel({
  content,
  onOpen,
  isBegun,
  isAllKept,
  onCommit,
  head,
}: WholePanelProps) {
  const [{ unit }] = usePreferences();
  const { startsAt, design } = content;
  const line = (opened: Opened, name: string, value: string) => (
    <li className={`to-${opened}`}>
      <button type="button" className="opening" onClick={() => onOpen(opened)}>
        <span>{name}</span>
        <span className="value">{value}</span>
        <ChevronRight aria-hidden="true" />
      </button>
    </li>
  );
  return (
    <div className="panel whole-panel">
      <div className="head">{head}</div>
      <ul>
        {line('parts', 'Parts', partNames(design.shape).join(', '))}
        {line('yarn', 'Yarn and stitch', workedWith(content, unit))}
      </ul>
      <Choice<Method>
        label="Increases"
        value={design.generation.method}
        options={[
          { value: 'spiral', label: METHOD_NAMES.spiral, isDisabled: isAllKept },
          { value: 'even-rounds', label: METHOD_NAMES['even-rounds'], isDisabled: isAllKept },
        ]}
        onChange={(method) =>
          onCommit({
            ...content,
            design: { ...design, generation: { ...design.generation, method } },
          })
        }
      />
      <Choice
        label="Work starts at the"
        value={startsAt}
        options={[
          { value: 'top', label: 'Top', isDisabled: isBegun },
          { value: 'bottom', label: 'Bottom', isDisabled: isBegun },
        ]}
        onChange={(startsAt) => onCommit({ ...content, startsAt })}
      />
    </div>
  );
}
