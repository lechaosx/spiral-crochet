import type { Design } from '@spiral-crochet/core';
import { Check, Copy, Download, Printer } from 'lucide-react';
import { memo, useDeferredValue, useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { PatternSummary } from '../pattern/summary.ts';
import { LEGEND, lineText, patternSheet, roundName, roundText } from '../pattern/text.ts';
import { fileNameOf } from '../projects/file.ts';
import { download } from '../ui/download.ts';
import { usePreferences } from '../ui/preferences.ts';

interface PatternPanelProps {
  readonly design: Design;
  readonly pattern: PatternSummary | null;
  /** `old` belongs to an earlier shape, because the present one has none. */
  readonly state: 'current' | 'updating' | 'old';
}

/** Lines shown at first. Huge objects have tens of thousands, which take long to lay out. */
const SHOWN = 1500;

export function PatternPanel({ design, pattern, state }: PatternPanelProps) {
  const [{ hasRounds, unit }, setPreferences] = usePreferences();
  const [copying, setCopying] = useState<'done' | 'refused' | null>(null);
  const [isPrinting, setPrinting] = useState(false);
  const shown = useDeferredValue(pattern);
  const isReady = pattern !== null && state === 'current';
  const sheet = () => {
    if (isReady) return patternSheet(design, pattern, { hasRounds, unit });
    return state === 'updating'
      ? 'The pattern is still being worked out. Print again in a moment.'
      : 'This shape has no pattern, because it cannot be crocheted as drawn.';
  };

  // The sheet is only in the page while it is printed, also when the browser's menu is used.
  useEffect(() => {
    const start = () => flushSync(() => setPrinting(true));
    const end = () => setPrinting(false);
    window.addEventListener('beforeprint', start);
    window.addEventListener('afterprint', end);
    return () => {
      window.removeEventListener('beforeprint', start);
      window.removeEventListener('afterprint', end);
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new pattern has not been copied
  useEffect(() => setCopying(null), [pattern, hasRounds]);

  return (
    <section className="pattern" aria-labelledby="pattern-title" aria-busy={state === 'updating'}>
      <div className="pattern-head">
        <h2 id="pattern-title">Pattern</h2>
        {pattern && (
          <p>
            {pattern.stitches.toLocaleString('en')} stitches in{' '}
            {pattern.rounds.at(-1)?.to.toLocaleString('en')} rounds, one continuous spiral
          </p>
        )}
        {state === 'old' && pattern && (
          <p className="outdated" role="status">
            This is the pattern of the last shape that worked, not of the one on the drawing.
          </p>
        )}
        <div className="actions">
          <button
            type="button"
            disabled={!isReady}
            onClick={async () => {
              try {
                // It is missing where the page comes over plain HTTP.
                await navigator.clipboard.writeText(sheet());
                setCopying('done');
              } catch {
                setCopying('refused');
              }
            }}
          >
            {copying === 'done' ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            <span aria-live="polite">{copying === 'done' ? 'Copied' : 'Copy'}</span>
          </button>
          <button type="button" disabled={!isReady} onClick={() => window.print()}>
            <Printer aria-hidden="true" />
            Print
          </button>
          <button
            type="button"
            disabled={!isReady}
            onClick={() =>
              download(`${fileNameOf(design.name)}-pattern.txt`, sheet(), 'text/plain')
            }
          >
            <Download aria-hidden="true" />
            Save as text
          </button>
        </div>
        {copying === 'refused' && (
          <p className="error" role="alert">
            The browser does not let this page copy. Choose “Save as text” instead.
          </p>
        )}
        <label className="check">
          <input
            type="checkbox"
            checked={hasRounds}
            onChange={(event) => setPreferences({ hasRounds: event.target.checked })}
          />
          <span>
            Show where rounds begin
            <small>To find your place. The pattern itself runs on without a break.</small>
          </span>
        </label>
        <details>
          <summary>What the letters mean</summary>
          <dl>
            {LEGEND.map(([code, meaning]) => (
              <div key={code}>
                <dt>{code}</dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
      {shown ? (
        <div className={`lines ${state === 'old' ? 'old' : ''}`}>
          <Lines pattern={shown} hasRounds={hasRounds} />
        </div>
      ) : (
        <p className="empty">
          {state === 'updating'
            ? 'Working out the stitches…'
            : 'The pattern appears here once the shape can be crocheted.'}
        </p>
      )}
      {isPrinting && createPortal(<pre className="print-sheet">{sheet()}</pre>, document.body)}
    </section>
  );
}

interface LinesProps {
  readonly pattern: PatternSummary;
  readonly hasRounds: boolean;
}

const Lines = memo(function Lines({ pattern, hasRounds }: LinesProps) {
  const [isAll, setAll] = useState(false);
  const total = hasRounds ? pattern.rounds.length : pattern.lines.length;
  const count = isAll ? total : Math.min(SHOWN, total);
  return (
    <>
      {hasRounds ? (
        <ol className="rounds">
          {pattern.rounds.slice(0, count).map((group) => (
            <li key={group.from}>
              <h3>{roundName(group)}</h3>
              {roundText(group).map((text, i) => (
                <p key={i}>{text}</p>
              ))}
            </li>
          ))}
        </ol>
      ) : (
        <ol>
          {pattern.lines.slice(0, count).map((line, i) => (
            <li key={i} className={line.instruction.kind === 'run' ? undefined : 'step'}>
              {lineText({ ...line, around: null })}
              {line.around !== null && <small>{line.around} around</small>}
            </li>
          ))}
        </ol>
      )}
      {count < total && (
        <button type="button" onClick={() => setAll(true)}>
          Show the other {(total - count).toLocaleString('en')}
        </button>
      )}
    </>
  );
});
