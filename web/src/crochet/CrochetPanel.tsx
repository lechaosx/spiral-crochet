import { formatCount } from '@spiral-crochet/core';
import { Check, ChevronRight, List, Undo2 } from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { NumberField } from '../ui/fields.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { parseCount } from '../units.ts';
import { StepView } from './StepView.tsx';
import { type Place, pieceOf, type Step, textOf } from './steps.ts';

interface CrochetPanelProps {
  readonly steps: readonly Step[];
  readonly place: Place;
  /** Stitches of the whole piece. */
  readonly total: number;
  /** The part of the object that is worked on, once it is known. */
  readonly part: string | null;
  readonly abbreviation: string;
  /** The place within the step is asked for. */
  readonly isWithin: boolean;
  readonly onAskWithin: (isWithin: boolean) => void;
  /** Opens the list, where it is not in view. */
  readonly onList: () => void;
  readonly onDone: () => void;
  /** Null if there is nothing to take back. */
  readonly onBack: (() => void) | null;
  /** Sets how much of the present step is made. */
  readonly onWithin: (within: number) => void;
}

/** Steps of no more moves than this are looked over at a glance. */
const FEW = 5;

/**
 * Leads along the piece step by step. What can grow stands where it grows away from the buttons, so
 * that they are found without looking.
 */
export function CrochetPanel(props: CrochetPanelProps) {
  const { steps, place, total, part, abbreviation, isWithin, onAskWithin } = props;
  const { onList, onDone, onBack, onWithin } = props;
  const { index, within, stitches, around } = place;
  const step = steps[index];
  const isLong = step !== undefined && step.moves > FEW;
  const panel = useRef<HTMLElement>(null);
  /** At either end the button can be pressed no more, and the focus goes where no key does anything. */
  const press = (button: HTMLButtonElement, act: () => void) => {
    flushSync(act);
    if (button.disabled) panel.current?.focus();
  };
  return (
    <section ref={panel} className="crochet" aria-label="Crochet" tabIndex={-1}>
      <Progress made={stitches} total={total} part={part} />
      <div className="now">
        <Taken made={step ? step.first + within : null} />
        <Last step={steps[index - 1]} abbreviation={abbreviation} />
        <div className="step" aria-live="polite">
          {step ? (
            <StepView {...{ step, within, abbreviation }} hasChain={steps[0].kind === 'chain'} />
          ) : (
            <p className="to-do">
              <strong>All done</strong>
            </p>
          )}
        </div>
        <Next {...{ steps, place, abbreviation }} />
      </div>
      <p className="around-now">{formatCount(around)} stitches around now</p>
      <div className="move">
        <button
          type="button"
          className="back"
          disabled={onBack === null}
          onClick={({ currentTarget }) => press(currentTarget, () => onBack?.())}
        >
          <Undo2 aria-hidden="true" />
          Back
        </button>
        <button
          type="button"
          className="solid done"
          disabled={step === undefined}
          onClick={({ currentTarget }) => press(currentTarget, onDone)}
          onKeyDown={holdBack}
        >
          <Check aria-hidden="true" />
          <span>Done {isLong && isWithin && <small>with {textOf(step, abbreviation)}</small>}</span>
        </button>
      </div>
      <div className="tools">
        {isLong && (
          <button
            type="button"
            className="quiet"
            aria-expanded={isWithin}
            // The second press of a double click would close what the first one opened.
            onClick={({ detail }) => detail < 2 && onAskWithin(!isWithin)}
          >
            <ChevronRight aria-hidden="true" />
            Stopped in the middle
          </button>
        )}
        <button type="button" className="quiet list-button" onClick={onList}>
          <List aria-hidden="true" />
          Pattern
        </button>
      </div>
      {isLong && isWithin && (
        <div className="within">
          <NumberField
            label={`Made of these ${step.moves}`}
            value={within}
            suffix=""
            min={0}
            max={step.moves - 1}
            parse={parseCount}
            onCommit={onWithin}
          />
        </div>
      )}
    </section>
  );
}

/** A key that is held marks one step only, and none as long as a pointer could not press it either. */
function holdBack(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const isGuarded = getComputedStyle(event.currentTarget).pointerEvents === 'none';
  if (event.repeat || isGuarded) event.preventDefault();
}

const withPiece = (step: Step, abbreviation: string) =>
  [textOf(step, abbreviation), pieceOf(step)].filter(Boolean).join(', ');

/** Lights up whenever the place changes, which one step and the next may not show by themselves. */
function Taken({ made }: { readonly made: number | null }) {
  const [first] = useState(made);
  const [isMoved, setMoved] = useState(false);
  if (!isMoved && made !== first) setMoved(true);
  return isMoved && <span key={made} className="taken" aria-hidden="true" />;
}

type ProgressProps = Pick<CrochetPanelProps, 'total' | 'part'> & { readonly made: number };

const Progress = ({ made, total, part }: ProgressProps) => (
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

/** The step that was marked last, for whoever is not sure any more. */
const Last = ({ step, abbreviation }: { step: Step | undefined; abbreviation: string }) => (
  <p className="last">
    {step === undefined ? (
      'To go on from another stitch, choose it.'
    ) : (
      <>
        <Check className="tick" aria-hidden="true" />
        <span className="visually-hidden">Marked last: </span>
        {withPiece(step, abbreviation)}
      </>
    )}
  </p>
);

/** What follows the step, and where a stitch marker moves up. */
function Next({
  steps,
  place,
  abbreviation,
}: Pick<CrochetPanelProps, 'steps' | 'place' | 'abbreviation'>) {
  const [{ hasRounds }] = usePreferences();
  const step = steps[place.index];
  const next = steps[place.index + 1];
  return (
    <>
      <p className="then">{next ? `Then ${withPiece(next, abbreviation)}` : null}</p>
      {hasRounds && (
        <p className="round-now">
          {step &&
            step.kind !== 'end' &&
            (step.round.isEnd
              ? `Round ${step.round.number} ends: ${formatCount(step.round.stitches)} stitches. Move marker up.`
              : `Round ${step.round.number}, ${formatCount(step.round.stitches)} stitches`)}
        </p>
      )}
    </>
  );
}

interface LookingProps {
  /** Goes on with the work from there. Null as long as no other place is looked at. */
  readonly onHere: (() => void) | null;
  /** The new plan is looked through, which settles nothing about the place. */
  readonly isDeciding: boolean;
  readonly onReturn: () => void;
}

/** In the place of the step while something else is in view, where nothing can be marked as made. */
export const Looking = ({ onHere, isDeciding, onReturn }: LookingProps) => (
  <section className="looking" aria-label="Another place">
    {!isDeciding && (
      <button type="button" disabled={onHere === null} onClick={onHere ?? undefined}>
        I am here
      </button>
    )}
    <button type="button" className="solid return" onClick={onReturn}>
      {isDeciding ? 'Back to the new plan' : 'Back to my stitch'}
    </button>
  </section>
);
