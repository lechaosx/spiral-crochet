import type { Design } from '@spiral-crochet/core';
import { Check, Copy, Download, Printer } from 'lucide-react';
import { useDeferredValue, useEffect, useState } from 'react';
import type { Chosen } from '../pattern/chosen.ts';
import type { PatternState, PatternSummary } from '../pattern/summary.ts';
import { aboutMethod, aboutRounds, handednessOf, legendOf } from '../pattern/text.ts';
import { fileNameOf } from '../projects/file.ts';
import { download } from '../ui/download.ts';
import { usePreferences } from '../ui/preferences.ts';
import { type Made, PatternLines } from './PatternLines.tsx';

interface PatternPanelProps {
  readonly design: Design;
  readonly pattern: PatternSummary | null;
  /** `old` belongs to an earlier shape, because the present one has none. */
  readonly state: PatternState;
  readonly chosen: Chosen | null;
  /** Null where none can be chosen. */
  readonly onChoose: ((chosen: Chosen | null) => void) | null;
  readonly onWalk: (key: string) => void;
  readonly made?: Made | null;
  /** Whether it is in view, which on a phone it may not be. */
  readonly isShown: boolean;
  /** The pattern as text, to keep or to print. */
  readonly sheet: () => string;
}

export function PatternPanel(props: PatternPanelProps) {
  const { design, pattern, state, chosen, onChoose, onWalk, isShown, sheet } = props;
  const { made = null } = props;
  const [{ hasRounds }, setPreferences] = usePreferences();
  const [copying, setCopying] = useState<'done' | 'refused' | null>(null);
  const shown = useDeferredValue(pattern);
  const isReady = pattern !== null && state === 'current';
  const handedness = handednessOf(design.shape);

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
        <label className="check" title="Starts a new line wherever a stitch marker is reached">
          <input
            type="checkbox"
            checked={hasRounds}
            onChange={(event) => setPreferences({ hasRounds: event.target.checked })}
          />
          Split by round
        </label>
      </div>
      <p className="columns" aria-hidden="true">
        <span>{hasRounds ? 'Round' : 'Work'}</span>
        <span>{hasRounds ? 'Stitches' : 'Around after it'}</span>
      </p>
      <div className={`lines ${state === 'old' ? 'old' : ''} ${hasRounds ? 'by-round' : ''}`}>
        {state === 'old' && shown && (
          <p className="outdated" role="status">
            This is the pattern from before the change. The shape as it is now cannot be crocheted.
          </p>
        )}
        {shown ? (
          <>
            {handedness !== null && <p>{handedness}</p>}
            <details>
              <summary>How to read it</summary>
              <p>
                {shown.start === 'chain' && 'Chain and join. After that, '}
                {shown.start === 'chain' ? 'work' : 'Work'} one continuous spiral, without joining
                or turning. {aboutMethod[shown.method]}
              </p>
              {hasRounds && <p>{aboutRounds(shown)}</p>}
              <dl>
                {legendOf(design.generation.stitch).map(([code, meaning]) => (
                  <div key={code}>
                    <dt>{code}</dt>
                    <dd>{meaning}</dd>
                  </div>
                ))}
              </dl>
            </details>
            <PatternLines
              sections={hasRounds ? shown.byRound : shown.sections}
              hasRounds={hasRounds}
              stitches={shown.object.stitches}
              abbreviation={shown.stitch.abbreviation}
              chosen={state === 'old' ? null : chosen}
              onChoose={state === 'old' ? null : onChoose}
              onWalk={onWalk}
              made={made}
              isShown={isShown}
            />
          </>
        ) : (
          <p className="empty">
            {state === 'updating'
              ? 'Working out the stitches…'
              : 'The pattern appears here once the shape can be crocheted.'}
          </p>
        )}
      </div>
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
          <span className="either">
            <span aria-live="polite">{copying === 'done' ? 'Copied' : 'Copy'}</span>
            <span aria-hidden="true">Copied</span>
          </span>
        </button>
        <button type="button" disabled={!isReady} onClick={() => window.print()}>
          <Printer aria-hidden="true" />
          Print
        </button>
        <button
          type="button"
          disabled={!isReady}
          onClick={() => download(`${fileNameOf(design.name)}-pattern.txt`, sheet(), 'text/plain')}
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
    </section>
  );
}
