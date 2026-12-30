import type { Design } from '@spiral-crochet/core';
import { Check, Copy, Download, Printer } from 'lucide-react';
import { useDeferredValue, useEffect, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import type { Chosen } from '../pattern/chosen.ts';
import type { PatternSummary } from '../pattern/summary.ts';
import { handednessOf, legendOf, patternSheet } from '../pattern/text.ts';
import { fileNameOf } from '../projects/file.ts';
import { download } from '../ui/download.ts';
import { usePreferences } from '../ui/preferences.ts';
import { PatternLines } from './PatternLines.tsx';

interface PatternPanelProps {
  readonly design: Design;
  readonly pattern: PatternSummary | null;
  /** `old` belongs to an earlier shape, because the present one has none. */
  readonly state: 'current' | 'updating' | 'old';
  readonly chosen: Chosen | null;
  readonly onChoose: (chosen: Chosen | null) => void;
  /** Whether it is in view, which on a phone it may not be. */
  readonly isShown: boolean;
  /** Goes to the object where it is not beside the pattern. */
  readonly onShowObject: () => void;
}

export function PatternPanel(props: PatternPanelProps) {
  const { design, pattern, state, chosen, onChoose, isShown, onShowObject } = props;
  const [{ hasRounds, unit }, setPreferences] = usePreferences();
  const [copying, setCopying] = useState<'done' | 'refused' | null>(null);
  const [isPrinting, setPrinting] = useState(false);
  const shown = useDeferredValue(pattern);
  const isReady = pattern !== null && state === 'current';
  const handedness = handednessOf(design.shape);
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
    <section
      className="pattern"
      aria-labelledby="pattern-title"
      aria-busy={state === 'updating' || shown !== pattern}
    >
      <div className="pattern-head">
        <h2 id="pattern-title">Pattern</h2>
        {pattern && (
          <p>
            {pattern.stitches.toLocaleString('en')} stitches in{' '}
            {pattern.rounds.at(-1)?.to.toLocaleString('en')} rounds, one continuous spiral
          </p>
        )}
        {pattern && handedness !== null && <p>{handedness}</p>}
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
            {legendOf(design.generation.stitch).map(([code, meaning]) => (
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
          <PatternLines
            pattern={shown}
            hasRounds={hasRounds}
            chosen={state === 'old' ? null : chosen}
            onChoose={state === 'old' ? null : onChoose}
            isShown={isShown}
          />
        </div>
      ) : (
        <p className="empty">
          {state === 'updating'
            ? 'Working out the stitches…'
            : 'The pattern appears here once the shape can be crocheted.'}
        </p>
      )}
      {chosen !== null && (
        <button type="button" className="go-to" onClick={onShowObject}>
          Find it on the object
        </button>
      )}
      {isPrinting && createPortal(<pre className="print-sheet">{sheet()}</pre>, document.body)}
    </section>
  );
}
