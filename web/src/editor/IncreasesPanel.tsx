import type { Method } from '@spiral-crochet/core';
import { useId } from 'react';
import { METHOD_BRIEFS, METHOD_NAMES } from '../pattern/text.ts';
import type { ProjectContent } from '../projects/project.ts';
import { Sheet } from '../ui/Sheet.tsx';

const METHODS: readonly Method[] = ['spiral', 'even-rounds'];

interface IncreasesPanelProps {
  readonly content: ProjectContent;
  readonly onCommit: (content: ProjectContent) => void;
  readonly onClose: () => void;
}

/** Where the increases and decreases go. */
export function IncreasesPanel({ content, onCommit, onClose }: IncreasesPanelProps) {
  const name = useId();
  const { design } = content;
  const { method } = design.generation;
  const placed = (method: Method): ProjectContent => ({
    ...content,
    design: { ...design, generation: { ...design.generation, method } },
  });
  return (
    <Sheet title="Increases" from="Whole object" onClose={onClose}>
      <fieldset className="ways">
        <legend className="visually-hidden">How increases and decreases are placed</legend>
        {METHODS.map((one) => (
          <label key={one}>
            <input
              type="radio"
              name={name}
              checked={one === method}
              onChange={() => onCommit(placed(one))}
            />
            <span>
              {METHOD_NAMES[one]}
              <small className="brief">{METHOD_BRIEFS[one]}</small>
            </span>
          </label>
        ))}
      </fieldset>
    </Sheet>
  );
}
