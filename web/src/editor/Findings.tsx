import type { ReactNode } from 'react';
import type { Finding, PatternState } from '../pattern/summary.ts';
import type { Explanation } from '../pattern/wording.ts';
import type { Shape } from '../shape/nodes.ts';
import type { Topic } from './selection.ts';
import { WeightIcon } from './WeightIcon.tsx';

export interface FindingEntry extends Explanation {
  readonly finding: Finding;
  /** The name of the part that it is about, or null if that is the whole object. */
  readonly where: string | null;
}

/** What is found, and where. */
export const FindingTitle = ({ title, where }: FindingEntry) => (
  <span>
    {title} {where !== null && <small>{where}</small>}
  </span>
);

/** What there is to change for a finding, which is where it leads. */
export const topicOf = ({ spots: [spot] }: Finding): Topic => {
  if (spot === undefined) return null;
  const { segment, at } = spot;
  return at === 0 || at === 1
    ? { kind: 'point', index: segment + at }
    : { kind: 'section', index: segment };
};

/** Whether something should be done about it, or decided. */
export const isUrgent = ({ weight }: FindingEntry): boolean => weight !== 'note';

interface FindingsProps {
  readonly entries: readonly FindingEntry[];
  /** How close the stitches come to the drawing, where there are any for the shape as it is. */
  readonly closeness: ReactNode;
  /** The one that is opened out. */
  readonly open: FindingEntry | null;
  readonly onChoose: (finding: Finding) => void;
  readonly onRemedy: (shape: Shape) => void;
  /** What a remedy would come to, while that is shown. */
  readonly proposed: Shape | null;
  readonly onPropose: (shape: Shape | null) => void;
  readonly state: PatternState | 'none';
  readonly hasFailed: boolean;
}

/** What there is to know about the shape. It has a place of its own that nothing else moves for. */
export function Findings(props: FindingsProps) {
  const { entries, open, onChoose, onRemedy, proposed, onPropose, state, hasFailed } = props;
  const { closeness } = props;
  const isBusy = state === 'updating' || state === 'none';
  if (hasFailed) {
    return (
      <div className="findings">
        <div className="advice">
          <p className="error" role="alert">
            The pattern could not be worked out because of a fault in the app. Undo the last change,
            or try another size.
          </p>
        </div>
      </div>
    );
  }
  if (entries.length === 0) {
    return (
      <div className="findings" aria-busy={isBusy}>
        <div className="advice">
          <p className="hint">
            {state === 'none' ? 'Checking the shape…' : 'This can be crocheted as drawn.'}
          </p>
          {closeness}
        </div>
      </div>
    );
  }
  return (
    <div className="findings" aria-busy={isBusy}>
      <div className={`advice ${open?.weight === 'stop' ? 'stop' : ''}`}>
        <ul aria-label="About this shape">
          {entries.map((entry, i) => {
            const { weight, what, help, remedy, finding } = entry;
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
                  <FindingTitle {...entry} />
                </button>
                {isOpen && (
                  <>
                    <p className="what">{what}</p>
                    {remedy && (
                      <div className="remedies">
                        <button
                          type="button"
                          className="solid remedy"
                          disabled={isBusy}
                          onPointerEnter={(event) => {
                            if (event.pointerType === 'mouse') onPropose(remedy.shape);
                          }}
                          onPointerLeave={(event) => {
                            if (event.pointerType === 'mouse') onPropose(null);
                          }}
                          onFocus={() => onPropose(remedy.shape)}
                          onBlur={() => onPropose(null)}
                          onClick={() => onRemedy(remedy.shape)}
                        >
                          {remedy.label}
                        </button>
                        {/* A finger cannot point without pressing. */}
                        <button
                          type="button"
                          className="show-remedy"
                          aria-pressed={proposed === remedy.shape}
                          disabled={isBusy}
                          onClick={() => onPropose(proposed === remedy.shape ? null : remedy.shape)}
                        >
                          Show it first
                        </button>
                      </div>
                    )}
                    <p className="help">{help}</p>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        {closeness}
      </div>
    </div>
  );
}
