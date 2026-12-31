import type { Finding, PatternState } from '../pattern/summary.ts';
import type { Explanation } from '../pattern/wording.ts';
import type { Shape } from '../shape/nodes.ts';
import { WeightIcon } from './WeightIcon.tsx';

export interface FindingEntry extends Explanation {
  readonly finding: Finding;
}

interface FindingsProps {
  readonly entries: readonly FindingEntry[];
  /** The one that is opened out. */
  readonly open: FindingEntry | null;
  readonly onChoose: (finding: Finding) => void;
  readonly onRemedy: (shape: Shape) => void;
  /** Shows what a remedy would come to while it is pointed at. */
  readonly onPropose: (shape: Shape | null) => void;
  readonly state: PatternState | 'none';
  readonly hasFailed: boolean;
}

/** What there is to know about the shape. It has a place of its own that nothing else moves for. */
export function Findings(props: FindingsProps) {
  const { entries, open, onChoose, onRemedy, onPropose, state, hasFailed } = props;
  const isBusy = state === 'updating' || state === 'none';
  if (hasFailed) {
    return (
      <div className="findings">
        <p className="error" role="alert">
          The pattern could not be worked out because of a fault in the app. Undo the last change,
          or try another size.
        </p>
      </div>
    );
  }
  if (entries.length === 0) {
    return (
      <div className="findings" aria-busy={isBusy}>
        <p className="hint">
          {state === 'none' ? 'Checking the shape…' : 'This can be crocheted as drawn.'}
        </p>
      </div>
    );
  }
  return (
    <ul
      className={`findings ${open?.weight === 'stop' ? 'stop' : ''}`}
      aria-label="About this shape"
      aria-busy={isBusy}
    >
      {entries.map((entry, i) => {
        const { weight, title, what, help, remedy, finding } = entry;
        const isOpen = entry === open;
        return (
          <li key={i}>
            <button
              type="button"
              className="quiet"
              aria-expanded={isOpen}
              onClick={() => onChoose(finding)}
            >
              <WeightIcon weight={weight} />
              {title}
            </button>
            {isOpen && (
              <>
                <p className="what">{what}</p>
                {remedy && (
                  <button
                    type="button"
                    className="solid remedy"
                    disabled={isBusy}
                    onPointerEnter={() => onPropose(remedy.shape)}
                    onPointerLeave={() => onPropose(null)}
                    onFocus={() => onPropose(remedy.shape)}
                    onBlur={() => onPropose(null)}
                    onClick={() => onRemedy(remedy.shape)}
                  >
                    {remedy.label}
                  </button>
                )}
                <p className="help">{help}</p>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
