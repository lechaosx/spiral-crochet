import { formatCount } from '@spiral-crochet/core';
import { Check, List, Undo2 } from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { usePreferences } from '../ui/preferences.ts';
import { StepView } from './StepView.tsx';
import { roundOf, type Step } from './steps.ts';

interface CrochetPanelProps {
  readonly steps: readonly Step[];
  /** Of the step to do, one behind the last if everything is made. */
  readonly index: number;
  /** Stitches that are made, and those of the whole piece. */
  readonly made: number;
  readonly total: number;
  /** The part of the object that is worked on. */
  readonly part: string;
  readonly abbreviation: string;
  /** What follows the step is being worked out. */
  readonly isPlanning: boolean;
  /** Opens the list, where it is not in view. */
  readonly onList: () => void;
  readonly onDone: () => void;
  readonly onBack: () => void;
}

/**
 * Leads along the piece step by step. What can grow stands where it grows away from the buttons, so
 * that they are found without looking.
 */
export function CrochetPanel(props: CrochetPanelProps) {
  const { steps, index, made, total, part, abbreviation, isPlanning } = props;
  const { onList, onDone, onBack } = props;
  const [{ step: size }] = usePreferences();
  const hasRounds = size === 'round';
  const step = steps[index];
  const panel = useRef<HTMLElement>(null);
  return (
    <section ref={panel} className="crochet" aria-label="Crochet" tabIndex={-1}>
      <Progress {...{ made, total, part }} />
      <div className="now">
        <Taken made={made} />
        <div aria-live="polite">
          {hasRounds && <h2>{step && roundOf(step)}</h2>}
          <div className="step">
            {step ? (
              <StepView {...{ step, abbreviation }} />
            ) : (
              <p className="to-do">
                <strong>All done</strong>
              </p>
            )}
          </div>
        </div>
      </div>
      <div className="move">
        <button type="button" className="back" onClick={onBack} onKeyDown={holdBack}>
          <Undo2 aria-hidden="true" />
          Back
        </button>
        <button
          type="button"
          className="solid done"
          disabled={step === undefined || isPlanning}
          onClick={({ currentTarget }) => {
            flushSync(onDone);
            // After the last step the focus goes where no key does anything.
            if (currentTarget.disabled) panel.current?.focus();
          }}
          onKeyDown={holdBack}
        >
          {isPlanning ? (
            'Planning…'
          ) : (
            <>
              <Check aria-hidden="true" />
              Done
            </>
          )}
        </button>
      </div>
      <button type="button" className="quiet list-button" onClick={onList}>
        <List aria-hidden="true" />
        Pattern
      </button>
    </section>
  );
}

/** A key that is held marks one step only, and none as long as a pointer could not press it either. */
function holdBack(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const isGuarded = getComputedStyle(event.currentTarget).pointerEvents === 'none';
  if (event.repeat || isGuarded) event.preventDefault();
}

/** Lights up whenever the place changes, which one step and the next may not show by themselves. */
function Taken({ made }: { readonly made: number }) {
  const [first] = useState(made);
  const [isMoved, setMoved] = useState(false);
  if (!isMoved && made !== first) setMoved(true);
  return isMoved && <span key={made} className="taken" aria-hidden="true" />;
}

type ProgressProps = Pick<CrochetPanelProps, 'made' | 'total' | 'part'>;

export const Progress = ({ made, total, part }: ProgressProps) => (
  <div className="progress">
    <div className="bar" aria-hidden="true">
      <i style={{ width: `${(100 * made) / total}%` }} />
    </div>
    <p>
      <span>
        <strong>{formatCount(made)}</strong> of {formatCount(total)}
      </span>
      <span className="part-now">{part}</span>
    </p>
  </div>
);
