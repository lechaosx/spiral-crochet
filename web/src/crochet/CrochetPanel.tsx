import { Check, Hash, List, Undo2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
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
  readonly abbreviation: string;
  /** Something else to read or to answer, in the place of what is done now. */
  readonly instead: ReactNode;
  /** That is about another step, where nothing can be marked as made. */
  readonly isElsewhere: boolean;
  readonly isCounting: boolean;
  readonly onCounting: (isCounting: boolean) => void;
  /** The live stitches as they were counted, if that is still to be decided on. */
  readonly counted: number | null;
  readonly isListed: boolean;
  readonly onListed: (isListed: boolean) => void;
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
 * Leads along the piece step by step. Every part of it stays where it is whatever it says, so that
 * the buttons are found without looking.
 */
export function CrochetPanel(props: CrochetPanelProps) {
  const { steps, place, total, abbreviation, instead, isCounting, onCounting, onDone, onBack } =
    props;
  const { isListed, onListed, isElsewhere } = props;
  const { index, within, stitches } = place;
  const step = steps[index];
  const before = steps[index - 1];
  const isAway = instead !== null || isCounting;
  return (
    <section className="crochet" aria-label="Crochet">
      <Progress made={stitches} total={total} />
      <div className="now">
        <Taken made={step ? step.first + within : null} />
        {instead ??
          (isCounting && step ? (
            <Count key={`${index} ${within} ${props.counted}`} {...props} step={step} />
          ) : (
            <>
              <p className="before">
                {before ? (
                  <>
                    <Check aria-hidden="true" />
                    <span className="visually-hidden">Made: </span>
                    {withPiece(before, abbreviation)}
                  </>
                ) : (
                  'Begun already? Choose the stitch you are at.'
                )}
              </p>
              <div className="step" aria-live="polite">
                {step ? (
                  <StepView
                    {...{ step, within, abbreviation }}
                    hasChain={steps[0].kind === 'chain'}
                  />
                ) : (
                  <p className="to-do">
                    <strong>All done</strong>
                  </p>
                )}
              </div>
              <Next {...{ steps, place, abbreviation }} />
            </>
          ))}
      </div>
      <div className="tools">
        <button
          type="button"
          disabled={onBack === null || isElsewhere}
          onClick={onBack ?? undefined}
        >
          <Undo2 aria-hidden="true" />
          Back
        </button>
        <button
          type="button"
          className="list-button"
          aria-pressed={isListed}
          onClick={() => onListed(!isListed)}
        >
          <List aria-hidden="true" />
          Pattern
        </button>
        <button
          type="button"
          aria-pressed={isCounting}
          disabled={step === undefined}
          onClick={() => onCounting(!isCounting)}
        >
          <Hash aria-hidden="true" />
          Count
        </button>
      </div>
      <button
        type="button"
        className="solid done"
        disabled={step === undefined || isElsewhere}
        onClick={onDone}
      >
        <Check aria-hidden="true" />
        <span>
          Done{' '}
          {isElsewhere ? (
            <small>Go back to your stitch first</small>
          ) : (
            step && isAway && <small>with {textOf(step, abbreviation)}</small>
          )}
        </span>
      </button>
    </section>
  );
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

const Progress = ({ made, total }: { readonly made: number; readonly total: number }) => (
  <p className="progress">
    <span>
      <strong>{whole(made)}</strong> of {whole(total)}
    </span>
    {/* Only what is done is all of it. */}
    <span>{Math.floor((100 * made) / total)} %</span>
  </p>
);

/** What follows, and what can be counted once the step is made. */
function Next({
  steps,
  place,
  abbreviation,
}: Pick<CrochetPanelProps, 'steps' | 'place' | 'abbreviation'>) {
  const [{ hasRounds }] = usePreferences();
  const step = steps[place.index];
  if (step === undefined) return <p className="then">Every stitch of the piece is made.</p>;
  const next = steps[place.index + 1];
  const { round, around } = step;
  return (
    <>
      <p className="then">
        {next ? `Then ${withPiece(next, abbreviation)}` : 'That is the last step.'}
      </p>
      <p className="after">
        {step.kind === 'end' ? (
          `${around} stitches around`
        ) : (
          <>
            Afterwards <strong>{around}</strong> stitches around
          </>
        )}
      </p>
      <p className="round-now">
        {hasRounds &&
          step.kind !== 'end' &&
          (round.isEnd
            ? `Round ${round.number} ends here, ${round.stitches} stitches. Move the marker up.`
            : `Round ${round.number}, ${round.stitches} stitches`)}
      </p>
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

interface LookingAtProps {
  readonly steps: readonly Step[];
  /** The place that the chosen stitch would be. */
  readonly place: Place;
  /** It is not in the step that is worked on. */
  readonly isElsewhere: boolean;
  readonly abbreviation: string;
  readonly onHere: () => void;
  readonly onReturn: () => void;
}

/** Another place of the piece, which is where the work goes on if the user says so. */
export function LookingAt(props: LookingAtProps) {
  const { steps, place, isElsewhere, abbreviation, onHere, onReturn } = props;
  const step = steps[place.index];
  return (
    <div className="looking">
      <p className="where">
        Looking at stitch {whole(place.stitches + 1)},{' '}
        {isElsewhere ? 'not at yours' : 'in the step you are at'}
      </p>
      <p className="there">
        <strong>{textOf(step, abbreviation)}</strong>
        {place.within > 0 && ` after ${place.within} of ${step.moves}`}
      </p>
      <p className="around-there">
        {place.around > 0 ? `${place.around} stitches around before it` : 'The very start'}
      </p>
      <div className="actions">
        <button type="button" onClick={onHere}>
          I am here
        </button>
        <button type="button" className="solid" onClick={onReturn}>
          Back to my stitch
        </button>
      </div>
    </div>
  );
}
