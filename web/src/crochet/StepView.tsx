import { formatCount } from '@spiral-crochet/core';
import type { ReactNode } from 'react';
import { pieceOf, type Step, textOf } from './steps.ts';

interface StepViewProps {
  readonly step: Step;
  /** Moves of it that are made. */
  readonly within: number;
  readonly abbreviation: string;
}

/** What to do now, to be read from an arm's length away. */
export function StepView({ step, within, abbreviation }: StepViewProps) {
  const { kind, plain, shaping } = step;
  if (kind === 'begin') return <Row icon="begin" text={textOf(step, abbreviation)} note="" />;
  const piece = pieceOf(step);
  const { before, of } = step.run;
  const plainLeft = plain - Math.min(plain, within);
  const shapingLeft = (shaping?.count ?? 0) - Math.max(0, within - plain);
  return (
    <>
      {plainLeft > 0 && (
        <Row
          icon="plain"
          text={`${formatCount(plainLeft)} ${abbreviation}`}
          note={[within > 0 && `left of ${formatCount(plain)}`, piece].filter(Boolean).join(', ')}
        >
          {piece !== null && (
            <span className="run" aria-hidden="true">
              <i style={{ left: `${(100 * before) / of}%`, width: `${(100 * plain) / of}%` }} />
            </span>
          )}
        </Row>
      )}
      {shaping && shapingLeft > 0 && (
        <Row
          icon={shaping.code === 'INC' ? 'increase' : 'decrease'}
          text={shapingLeft === 1 ? shaping.code : `${formatCount(shapingLeft)} ${shaping.code}`}
          note={shapingLeft < shaping.count ? `left of ${formatCount(shaping.count)}` : ''}
        />
      )}
    </>
  );
}

const PLAIN = <rect x="3" y="3" width="18" height="18" />;
const ICONS = {
  begin: PLAIN,
  plain: PLAIN,
  increase: <path d="M12 2 23 21H1z" />,
  decrease: <path d="M12 22 1 3h22z" />,
};

interface RowProps {
  readonly icon: keyof typeof ICONS;
  readonly text: ReactNode;
  readonly note: string;
  /** Goes beside the note. */
  readonly children?: ReactNode;
}

const Row = ({ icon, text, note, children }: RowProps) => (
  <p className={`to-do ${icon}`}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[icon]}
    </svg>
    <strong>{text}</strong>{' '}
    <small>
      {note} {children}
    </small>
  </p>
);
