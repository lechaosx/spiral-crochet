import { Check, ChevronRight, List, Undo2 } from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Choice, NumberField } from '../ui/fields.tsx';
import { type Preferences, usePreferences } from '../ui/preferences.ts';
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
  readonly isCounting: boolean;
  readonly onCounting: (isCounting: boolean) => void;
  /** The live stitches as they were counted, if that is still to be decided on. */
  readonly counted: number | null;
  /** Opens the list, where it is not in view. */
  readonly onList: () => void;
  readonly onDone: () => void;
  /** Null if there is nothing to take back. */
  readonly onBack: (() => void) | null;
  /** Sets how much of the present step is made. */
  readonly onWithin: (within: number) => void;
  /** Takes the stitches that were counted around the edge. */
  readonly onCounted: (count: number) => void;
}

const whole = (count: number) => count.toLocaleString('en');

/**
 * Leads along the piece step by step. What can grow stands where it grows away from the buttons, so
 * that they are found without looking.
 */
export function CrochetPanel(props: CrochetPanelProps) {
  const { steps, place, total, part, abbreviation, isCounting, onCounting } = props;
  const { onList, onDone, onBack } = props;
  const { index, within, stitches, around } = place;
  const step = steps[index];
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
      <div className="tools">
        <button
          type="button"
          className="quiet"
          aria-expanded={isCounting}
          disabled={step === undefined}
          onClick={() => onCounting(!isCounting)}
        >
          <ChevronRight aria-hidden="true" />
          <span>
            <span className="visually-hidden">Count, </span>
            {around} stitches around now
          </span>
        </button>
        <button type="button" className="quiet list-button" onClick={onList}>
          <List aria-hidden="true" />
          Pattern
        </button>
      </div>
      {isCounting && step && (
        <Count key={`${index} ${within} ${props.counted}`} {...props} step={step} />
      )}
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
          <span>Done {step && isCounting && <small>with {textOf(step, abbreviation)}</small>}</span>
        </button>
      </div>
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
        <strong>{whole(made)}</strong> of {whole(total)}
      </span>
      <span className="part-now">{part}</span>
    </p>
  </div>
);

/** The step that was marked last, for whoever is not sure any more. */
const Last = ({ step, abbreviation }: { step: Step | undefined; abbreviation: string }) => (
  <p className="last">
    {step === undefined ? (
      'Begun already? Choose your stitch.'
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
      <p className="then">
        {step === undefined
          ? 'Every stitch of the piece is made.'
          : next
            ? `Then ${withPiece(next, abbreviation)}`
            : 'That is the last step.'}
      </p>
      {hasRounds && (
        <p className="round-now">
          {step &&
            step.kind !== 'end' &&
            (step.round.isEnd
              ? `Round ${step.round.number} ends: ${step.round.stitches} stitches. Move marker up.`
              : `Round ${step.round.number}, ${step.round.stitches} stitches`)}
        </p>
      )}
    </>
  );
}

const PIECES: readonly Preferences['piece'][] = ['10', '20', '50'];

/** Keeps count within a long step, and compares what is on the hook with the plan. */
function Count(props: CrochetPanelProps & { readonly step: Step }) {
  const { step, place, onWithin, onCounted } = props;
  const [{ piece }, setPreferences] = usePreferences();
  const { within, around } = place;
  const [counted, setCounted] = useState(props.counted ?? around);
  // A count can only be compared once there is an edge.
  const hasEdge = step.kind === 'work' || step.kind === 'end';
  return (
    <div className="counting">
      <NumberField
        label={`Made of these ${step.moves}`}
        value={within}
        suffix=""
        min={0}
        max={step.moves - 1}
        parse={parseCount}
        isDisabled={step.moves === 1}
        onCommit={onWithin}
      />
      <NumberField
        label="Stitches around now"
        value={hasEdge ? counted : null}
        suffix=""
        min={3}
        max={9999}
        parse={parseCount}
        isDisabled={!hasEdge}
        onCommit={setCounted}
      />
      <p className="hint">{hasEdge && `The plan says ${around} around.`}</p>
      <button type="button" disabled={counted === around} onClick={() => onCounted(counted)}>
        Plan with {counted === around ? 'my count' : counted}
      </button>
      <Choice
        label="One tap is at most"
        value={piece}
        options={PIECES.map((value) => ({ value, label: value }))}
        onChange={(value) => setPreferences({ piece: value })}
      />
    </div>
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
