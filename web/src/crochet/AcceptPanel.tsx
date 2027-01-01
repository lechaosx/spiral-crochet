import { type FindingEntry, FindingTitle, isUrgent } from '../editor/Findings.tsx';
import { WeightIcon } from '../editor/WeightIcon.tsx';
import type { Finding, PatternState } from '../pattern/summary.ts';

interface AcceptPanelProps {
  readonly state: PatternState;
  /** Of the pattern in view, which an earlier shape can have left; null if there is none. */
  readonly stitches: number | null;
  /** The stitch and the hook. */
  readonly workedBy: string;
  readonly findings: readonly FindingEntry[];
  /** Goes to where something is set right, or to the shape as a whole. */
  readonly onFinding: (finding: Finding | null) => void;
  readonly onAccept: () => void;
}

/** Settles the pattern that is going to be crocheted. */
export function AcceptPanel(props: AcceptPanelProps) {
  const { state, stitches, workedBy, findings, onFinding, onAccept } = props;
  const isReady = state !== 'old';
  // The first one is what the button leads to.
  const urgent = findings.filter(isUrgent).slice(isReady ? 0 : 1);
  return (
    <section className="accept" aria-label="Start crocheting">
      {isReady ? (
        <>
          <button type="button" className="solid" disabled={state !== 'current'} onClick={onAccept}>
            Start crocheting
          </button>
          {stitches !== null && (
            <p className={`hint ${state === 'current' ? '' : 'busy'}`}>
              <strong>{stitches.toLocaleString('en')} stitches</strong> in one spiral
            </p>
          )}
          <p className="hint">{workedBy}</p>
        </>
      ) : (
        <>
          <h2>Not ready yet</h2>
          <Reason findings={findings} />
          <ToReason {...{ findings, onFinding }} />
          {stitches !== null && (
            <p className="still">The pattern is still the one from before the change.</p>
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
          <p>{reason.help}</p>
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
