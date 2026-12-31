import { type FindingEntry, FindingTitle } from '../editor/Findings.tsx';
import { WeightIcon } from '../editor/WeightIcon.tsx';
import type { Finding, PatternState, PatternSummary } from '../pattern/summary.ts';
import { countAhead } from './ahead.ts';

interface AcceptPanelProps {
  readonly pattern: PatternSummary | null;
  readonly state: PatternState;
  readonly material: string;
  readonly findings: readonly FindingEntry[];
  readonly onFinding: (finding: Finding) => void;
  readonly onAccept: () => void;
}

/** What is about to be crocheted, before it is settled. */
export function AcceptPanel(props: AcceptPanelProps) {
  const { pattern, state, material, findings, onFinding, onAccept } = props;
  const ahead = pattern && countAhead(pattern, 0);
  const isReady = state === 'current';
  return (
    <section className="accept" aria-label="Start crocheting">
      <div className="now">
        <h2>Ready to crochet?</h2>
        <p className="hint">{material}</p>
        <p className={state === 'updating' ? 'busy' : ''}>
          {ahead === null
            ? 'There is no pattern yet.'
            : [
                `${ahead.stitches.toLocaleString('en')} stitches`,
                `${ahead.rounds} times around`,
                ahead.increases > 0 && `${ahead.increases} INC`,
                ahead.decreases > 0 && `${ahead.decreases} DEC`,
              ]
                .filter(Boolean)
                .join(', ')}
        </p>
        <button type="button" className="solid" disabled={!isReady} onClick={onAccept}>
          Start crocheting
        </button>
      </div>
      <div className="about">
        <p>
          {state === 'old'
            ? 'This shape cannot be crocheted as drawn. Change it on the Shape stage first.'
            : 'The pattern is then kept exactly as it is now. The shape can still change later: stitches that are made stay, and the rest is planned again once you have seen how.'}
        </p>
        {findings.length > 0 && (
          <>
            <h3>Good to know before</h3>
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
        )}
      </div>
    </section>
  );
}
