import { formatCount } from '@spiral-crochet/core';
import type { ReactNode } from 'react';
import { pieceOf, type Step } from './steps.ts';

interface StepViewProps {
  readonly step: Step;
  /** Moves of it that are made. */
  readonly within: number;
  readonly abbreviation: string;
  /** The work begins with a chain, and not with a magic ring. */
  readonly hasChain: boolean;
}

/** What to do now, to be read from an arm's length away. */
export function StepView({ step, within, abbreviation, hasChain }: StepViewProps) {
  const { kind, plain, shaping, around, stitches } = step;
  if (kind === 'chain') {
    return (
      <Row
        icon="none"
        text={`Chain ${formatCount(around)}`}
        note="joined into a ring, not twisted"
      />
    );
  }
  if (kind === 'ring') {
    const note = hasChain ? 'one in each chain' : 'into a magic ring';
    return <Row icon="plain" text={`${formatCount(stitches)} ${abbreviation}`} note={note} />;
  }
  if (kind === 'end') {
    return (
      <Row
        icon="none"
        text="Pull closed"
        note={`yarn through the last ${formatCount(around)} stitches`}
      />
    );
  }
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
          note={[
            shaping.code === 'INC' ? 'two into one' : 'two together',
            shapingLeft < shaping.count && `left of ${formatCount(shaping.count)}`,
          ]
            .filter(Boolean)
            .join(', ')}
        />
      )}
    </>
  );
}

const ICONS = {
  plain: <rect x="3" y="3" width="18" height="18" />,
  increase: <path d="M12 2 23 21H1z" />,
  decrease: <path d="M12 22 1 3h22z" />,
  none: null,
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
    {ICONS[icon] && (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {ICONS[icon]}
      </svg>
    )}
    <strong>{text}</strong>{' '}
    <small>
      {note} {children}
    </small>
  </p>
);
