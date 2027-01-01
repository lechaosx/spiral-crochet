import type { Design } from '@spiral-crochet/core';
import { Check, Copy, Download, Printer, Share } from 'lucide-react';
import { useDeferredValue, useEffect, useState } from 'react';
import type { Chosen } from '../pattern/chosen.ts';
import type { PatternState, PatternSummary } from '../pattern/summary.ts';
import { aboutMethod, aboutRounds, handednessOf, legendOf } from '../pattern/text.ts';
import { fileNameOf } from '../projects/file.ts';
import { download } from '../ui/download.ts';
import { closePopup, Help, Popup } from '../ui/Popup.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { type LineMark, type Made, PatternLines } from './PatternLines.tsx';

interface PatternPanelProps {
  readonly design: Design;
  readonly pattern: PatternSummary | null;
  /** `old` belongs to an earlier shape, because the present one has none. */
  readonly state: PatternState;
  readonly chosen: Chosen | null;
  /** Null where none can be chosen. */
  readonly onChoose: ((chosen: Chosen | null) => void) | null;
  readonly onWalk: (key: string) => void;
  readonly made: Made | null;
  readonly mark: LineMark | null;
  /** Whether it is in view, which on a phone it may not be. */
  readonly isShown: boolean;
  /** The pattern as text, to keep or to print. */
  readonly sheet: () => string;
}

export function PatternPanel(props: PatternPanelProps) {
  const { design, pattern, state, chosen, onChoose, onWalk, isShown, sheet } = props;
  const { made, mark } = props;
  const [{ hasRounds }] = usePreferences();
  const shown = useDeferredValue(pattern);
  const handedness = handednessOf(design.shape);

  return (
    <section
      className="pattern"
      aria-labelledby="pattern-title"
      aria-busy={state === 'updating' || shown !== pattern}
    >
      <div className="pattern-head">
        <h2 id="pattern-title">
          Pattern{' '}
          {shown && (
            <small className={`counted-all ${state === 'current' ? '' : 'busy'}`}>
              {shown.stitches.toLocaleString('en')} stitches
            </small>
          )}
        </h2>
        {shown && (
          <Help about="How to read it">
            <HowToRead {...{ design, hasRounds }} pattern={shown} />
          </Help>
        )}
        <ShareButton
          name={design.name}
          pattern={state === 'current' ? pattern : null}
          sheet={sheet}
        />
      </div>
      <div className={`lines ${state === 'old' ? 'old' : ''} ${hasRounds ? 'by-round' : ''}`}>
        {shown ? (
          <>
            {handedness !== null && <p>{handedness}</p>}
            <PatternLines
              sections={hasRounds ? shown.byRound : shown.sections}
              hasRounds={hasRounds}
              stitches={shown.object.stitches}
              abbreviation={shown.stitch.abbreviation}
              chosen={state === 'old' ? null : chosen}
              onChoose={state === 'old' ? null : onChoose}
              onWalk={onWalk}
              made={made}
              mark={state === 'old' ? null : mark}
              isShown={isShown}
            />
          </>
        ) : (
          <p className="empty">
            {state === 'updating' ? 'Working out the stitches…' : 'There is no pattern yet.'}
          </p>
        )}
      </div>
    </section>
  );
}

interface ShareButtonProps {
  readonly name: string;
  /** Null as long as there is none to share. */
  readonly pattern: PatternSummary | null;
  readonly sheet: () => string;
}

/** The pattern to take along, in one place for every way. */
function ShareButton({ name, pattern, sheet }: ShareButtonProps) {
  const [{ hasRounds }] = usePreferences();
  const [copying, setCopying] = useState<'done' | 'refused' | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new pattern has not been copied
  useEffect(() => setCopying(null), [pattern, hasRounds]);
  return (
    <Popup
      label="Share the pattern"
      className="share"
      isDisabled={pattern === null}
      opener={
        <>
          <Share aria-hidden="true" />
          Share
        </>
      }
    >
      <button
        type="button"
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
      <button
        type="button"
        onClick={({ currentTarget }) => {
          closePopup(currentTarget);
          window.print();
        }}
      >
        <Printer aria-hidden="true" />
        Print
      </button>
      <button
        type="button"
        onClick={({ currentTarget }) => {
          closePopup(currentTarget);
          download(`${fileNameOf(name)}-pattern.txt`, sheet(), 'text/plain');
        }}
      >
        <Download aria-hidden="true" />
        Save as text
      </button>
      {copying === 'refused' && (
        <p className="error" role="alert">
          The browser does not let this page copy. Choose “Save as text” instead.
        </p>
      )}
    </Popup>
  );
}

interface HowToReadProps {
  readonly design: Design;
  readonly pattern: PatternSummary;
  readonly hasRounds: boolean;
}

const HowToRead = ({ design, pattern, hasRounds }: HowToReadProps) => (
  <>
    <h3>How to read it</h3>
    <dl>
      {legendOf(design.generation.stitch).map(([code, meaning]) => (
        <div key={code}>
          <dt>{code}</dt>
          <dd>{meaning}</dd>
        </div>
      ))}
    </dl>
    <p>
      {hasRounds
        ? 'The number at the end of a line counts the stitches of that round.'
        : 'The number at the end of a line counts the stitches around the edge once it is worked.'}
    </p>
    <p>
      {pattern.start === 'chain' && 'Chain and join. After that, '}
      {pattern.start === 'chain' ? 'work' : 'Work'} one continuous spiral, without joining or
      turning. {aboutMethod[pattern.method]}
    </p>
    {hasRounds && <p>{aboutRounds(pattern)}</p>}
  </>
);
