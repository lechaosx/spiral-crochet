import type { Design } from '@spiral-crochet/core';
import { useDeferredValue } from 'react';
import type { Chosen } from '../pattern/chosen.ts';
import type { PatternState, PatternSummary } from '../pattern/summary.ts';
import { handednessOf, OWN_FIRST } from '../pattern/text.ts';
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
}

export function PatternPanel(props: PatternPanelProps) {
  const { design, pattern, state, chosen, onChoose, onWalk, isShown, made, mark } = props;
  const [{ hasRounds }] = usePreferences();
  const shown = useDeferredValue(pattern);
  const handedness = handednessOf(design.shape);

  return (
    <section
      className="pattern"
      aria-label="Pattern"
      aria-busy={state === 'updating' || shown !== pattern}
    >
      <div className={`lines ${state === 'old' ? 'old' : ''} ${hasRounds ? 'by-round' : ''}`}>
        {shown ? (
          <>
            {handedness !== null && <p>{handedness}</p>}
            {hasRounds && shown.takesOwnFirst && <p>{OWN_FIRST}</p>}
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
