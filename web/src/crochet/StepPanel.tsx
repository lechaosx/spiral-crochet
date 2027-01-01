import { Words } from '../pattern/Words.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { CloseButton } from '../ui/Sheet.tsx';
import { formatLength, type Unit } from '../units.ts';
import { pieceText, roundOf, type Step } from './steps.ts';

interface StepPanelProps {
  readonly step: Step;
  /** The part of the object that it begins in. */
  readonly part: string;
  /** Fabric from the start of the work to where it begins, in mm. */
  readonly distanceMm: number;
  readonly abbreviation: string;
  readonly unit: Unit;
  /** Goes on with the work from there. Null where nothing is begun. */
  readonly onHere: (() => void) | null;
  /** The place cannot be set just now. */
  readonly isBusy: boolean;
  readonly onClose: () => void;
}

/** What there is to know about a step that is looked at, which is not the one to do. */
export function StepPanel(props: StepPanelProps) {
  const { step, part, distanceMm, abbreviation, unit, onHere, isBusy, onClose } = props;
  const hasRounds = usePreferences()[0].step === 'round';
  const piece = pieceText(step);
  return (
    <section className="chosen-step" aria-label="Chosen step">
      <div className="heading">
        <h2>{hasRounds ? roundOf(step) : part}</h2>
        {onHere === null && <CloseButton onClose={onClose} />}
      </div>
      {onHere && (
        <div className="leads-on">
          <button type="button" disabled={isBusy} onClick={onHere}>
            I am here
          </button>
          <button type="button" className="solid return" onClick={onClose}>
            Back to my step
          </button>
        </div>
      )}
      <div role="status">
        <p className="instruction-of-step">
          <Words instruction={step.instruction} abbreviation={abbreviation} />{' '}
          {piece && <small>{piece}</small>}
        </p>
        <p className="facts">
          {hasRounds && `${part}, `}
          {formatLength(distanceMm, unit)} of fabric from the start
        </p>
      </div>
    </section>
  );
}
