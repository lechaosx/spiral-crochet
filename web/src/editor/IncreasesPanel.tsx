import type { Design, Method } from '@spiral-crochet/core';
import { useId, useRef } from 'react';
import { METHOD_BRIEFS, METHOD_NAMES } from '../pattern/text.ts';
import type { ProjectContent } from '../projects/project.ts';
import { USUAL_RIDGE_AVOIDANCE } from '../projects/starting-shapes.ts';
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
  const ways = useRef<HTMLFieldSetElement>(null);
  const { design } = content;
  const { method, ridgeAvoidance } = design.generation;
  const placed = (change: Partial<Design['generation']>): ProjectContent => ({
    ...content,
    design: { ...design, generation: { ...design.generation, ...change } },
  });
  return (
    <Sheet title="Increases" from="Whole object" onClose={onClose}>
      <fieldset ref={ways} className="ways">
        <legend className="visually-hidden">How increases and decreases are placed</legend>
        {METHODS.map((one) => (
          <label key={one}>
            <input
              type="radio"
              name={name}
              checked={one === method}
              onChange={() => onCommit(placed({ method: one }))}
            />
            <span>
              {METHOD_NAMES[one]}
              <small className="brief">{METHOD_BRIEFS[one]}</small>
            </span>
          </label>
        ))}
      </fieldset>
      {method === 'spiral' && ridgeAvoidance !== USUAL_RIDGE_AVOIDANCE && (
        <>
          <p className="hint">
            {ridgeAvoidance < USUAL_RIDGE_AVOIDANCE
              ? 'Here, more of them than usual lie right above each other.'
              : 'Here, they are kept apart more than usual.'}
          </p>
          <button
            type="button"
            onClick={() => {
              onCommit(placed({ ridgeAvoidance: USUAL_RIDGE_AVOIDANCE }));
              // This button goes.
              ways.current?.querySelector<HTMLElement>(':checked')?.focus();
            }}
          >
            Place them as usual
          </button>
        </>
      )}
    </Sheet>
  );
}
