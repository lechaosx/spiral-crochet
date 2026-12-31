import { type FindingEntry, FindingTitle } from '../editor/Findings.tsx';
import { WeightIcon } from '../editor/WeightIcon.tsx';
import type { Finding, PatternState, PatternSummary } from '../pattern/summary.ts';
import { countAhead } from './ahead.ts';

interface AcceptPanelProps {
  readonly pattern: PatternSummary | null;
  readonly state: PatternState;
  readonly material: string;
  readonly findings: readonly FindingEntry[];
  /** Goes to where something is set right, or to the shape as a whole. */
  readonly onFinding: (finding: Finding | null) => void;
  readonly onAccept: () => void;
}

/** What is about to be crocheted, before it is settled. */
export function AcceptPanel(props: AcceptPanelProps) {
  const { pattern, state, material, findings, onFinding, onAccept } = props;
  const ahead = pattern && countAhead(pattern, 0);
  if (state === 'old') return <NotReady {...{ findings, onFinding }} />;
  return (
    <section className="accept" aria-label="Start crocheting">
      <div className="now">
        <h2>Ready to crochet?</h2>
        <p className="hint">{material}</p>
        <p className={state === 'updating' ? 'busy' : ''}>
          {ahead === null
            ? 'Working out the stitches…'
            : [
                `${ahead.stitches.toLocaleString('en')} stitches`,
                `${ahead.rounds} times around`,
                ahead.increases > 0 && `${ahead.increases} INC`,
                ahead.decreases > 0 && `${ahead.decreases} DEC`,
              ]
                .filter(Boolean)
                .join(', ')}
        </p>
        <button type="button" className="solid" disabled={state !== 'current'} onClick={onAccept}>
          Start crocheting
        </button>
      </div>
      <div className="about">
        <p>
          The pattern is then kept exactly as it is now. The shape can still change later: stitches
          that are made stay, and the rest is planned again once you have seen how.
        </p>
        <Others title="Good to know before" {...{ findings, onFinding }} />
      </div>
    </section>
  );
}

type NotReadyProps = Pick<AcceptPanelProps, 'findings' | 'onFinding'>;

const reasonIn = (findings: readonly FindingEntry[]) =>
  findings.find(({ weight }) => weight === 'stop') ?? null;

/** What stands in the way of crocheting. */
export function Reason({ findings }: Pick<NotReadyProps, 'findings'>) {
  const reason = reasonIn(findings);
  return (
    <>
      <h2>Not ready yet</h2>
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
    </>
  );
}

/** The way to where that is changed. */
export function ToReason({ findings, onFinding }: NotReadyProps) {
  const reason = reasonIn(findings);
  return (
    <button type="button" className="solid" onClick={() => onFinding(reason?.finding ?? null)}>
      {reason?.where ? `Go to ${reason.where}` : 'Go to the shape'}
    </button>
  );
}

function NotReady({ findings, onFinding }: NotReadyProps) {
  const reason = reasonIn(findings);
  return (
    <section className="accept" aria-label="Start crocheting">
      <div className="now">
        <Reason findings={findings} />
        <ToReason {...{ findings, onFinding }} />
      </div>
      <div className="about">
        <Others
          title="Also"
          findings={findings.filter((entry) => entry !== reason)}
          onFinding={onFinding}
        />
      </div>
    </section>
  );
}

const Others = ({ title, findings, onFinding }: NotReadyProps & { readonly title: string }) =>
  findings.length > 0 && (
    <>
      <h3>{title}</h3>
      <ul>
        {findings.map((entry, i) => (
          <li key={i}>
            <button type="button" className="quiet" onClick={() => onFinding(entry.finding)}>
              <WeightIcon weight={entry.weight} />
              <FindingTitle {...entry} />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
