import { type FindingEntry, FindingTitle, isUrgent } from '../editor/Findings.tsx';
import { WeightIcon } from '../editor/WeightIcon.tsx';
import type { Finding, PatternState } from '../pattern/summary.ts';

interface AcceptPanelProps {
  readonly state: PatternState;
  /** There is a pattern in view, which an earlier shape can have left. */
  readonly hasPattern: boolean;
  readonly findings: readonly FindingEntry[];
  /** Goes to where something is set right, or to the shape as a whole. */
  readonly onFinding: (finding: Finding | null) => void;
  readonly onAccept: () => void;
}

/** Settles the pattern that is going to be crocheted. */
export function AcceptPanel(props: AcceptPanelProps) {
  const { state, hasPattern, findings, onFinding, onAccept } = props;
  const isReady = state !== 'old';
  // The first one is what the button leads to.
  const urgent = findings.filter(isUrgent).slice(isReady ? 0 : 1);
  return (
    <section className="accept" aria-label="Start crocheting">
      {isReady ? (
        <button type="button" className="solid" disabled={state !== 'current'} onClick={onAccept}>
          Start crocheting
        </button>
      ) : (
        <>
          <h2>Not ready yet</h2>
          <Reason findings={findings} />
          <ToReason {...{ findings, onFinding }} />
          {hasPattern && (
            <p className="still">
              Until then you see the pattern from before the change. The dashed line is the new
              shape.
            </p>
          )}
        </>
      )}
      {urgent.length > 0 && (
        <ul aria-label="What needs attention">
          {urgent.map((entry, i) => (
            <li key={i}>
              <button type="button" className="quiet" onClick={() => onFinding(entry.finding)}>
                <WeightIcon weight={entry.weight} />
                <FindingTitle {...entry} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {isReady && (
        <p className="hint">
          You can still change the design later. What is crocheted stays as it is.
        </p>
      )}
    </section>
  );
}

type ReasonProps = Pick<AcceptPanelProps, 'findings' | 'onFinding'>;

const reasonIn = (findings: readonly FindingEntry[]) =>
  findings.find(({ weight }) => weight === 'stop') ?? null;

/** What stands in the way of crocheting. */
export function Reason({ findings }: Pick<ReasonProps, 'findings'>) {
  const reason = reasonIn(findings);
  return (
    <div className="reason">
      {reason === null ? (
        <p>There is no pattern for this shape.</p>
      ) : (
        <>
          <p className="title">
            <WeightIcon weight={reason.weight} />
            <FindingTitle {...reason} />
          </p>
          <p>{reason.what}</p>
        </>
      )}
    </div>
  );
}

/** The way to where that is changed. */
export function ToReason({ findings, onFinding }: ReasonProps) {
  const reason = reasonIn(findings);
  return (
    <button type="button" className="solid" onClick={() => onFinding(reason?.finding ?? null)}>
      {reason?.where ? `Go to ${reason.where}` : 'Go to the shape'}
    </button>
  );
}
