import { formatCount, PLAIN } from '@spiral-crochet/core';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import { Words } from '../pattern/Words.tsx';
import { pieceText, type Step } from './steps.ts';

interface StepViewProps {
  readonly step: Step;
  readonly abbreviation: string;
}

/** What to do now, to be read from an arm's length away. */
export function StepView({ step, abbreviation }: StepViewProps) {
  const { instruction, piece } = step;
  const phrases =
    instruction.kind === 'begin'
      ? [{ code: PLAIN.code, count: instruction.count }]
      : instruction.phrases;
  const [first, second, ...more] = phrases;
  const isPlainFirst = 'code' in first && first.code === PLAIN.code;
  const isShort =
    more.length === 0 &&
    'code' in first &&
    (second === undefined || (isPlainFirst && 'code' in second));
  if (!isShort) return <Long {...{ step, abbreviation }} />;
  const [plain, shaping] = isPlainFirst ? [first, second] : [null, first];
  const note = piece && (
    <small>
      {pieceText(step)}{' '}
      {plain && piece.what === 'stitches' && (
        <span className="run" aria-hidden="true">
          <i
            style={{
              left: `${(100 * (piece.from - 1)) / piece.of}%`,
              width: `${(100 * plain.count) / piece.of}%`,
            }}
          />
        </span>
      )}
    </small>
  );
  return (
    <>
      {plain && (
        <Row icon="plain" text={countOf(plain.count, abbreviation)}>
          {shaping && note}
        </Row>
      )}
      {shaping && 'code' in shaping && (
        <Row
          icon={shaping.code === 'INC' ? 'increase' : 'decrease'}
          text={countOf(shaping.count, shaping.code)}
        >
          {!plain && note}
        </Row>
      )}
      {!shaping && note}
    </>
  );
}

const countOf = (count: number, what: string): string =>
  count === 1 ? what : `${formatCount(count)} ${what}`;

/** Letters in px: the largest that are of use, and the smallest that can still be read from afar. */
const [LARGEST, SMALLEST] = [60, 18];

/** As large as all of it fits in where it stands. What does not fit even so can be scrolled. */
function Long({ step, abbreviation }: StepViewProps) {
  const { instruction, piece } = step;
  const text = useRef<HTMLParagraphElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: they decide how much there is to fit
  useLayoutEffect(() => {
    const box = text.current?.parentElement;
    if (!box) return;
    const fit = () => {
      // The bar that scrolls it would take room from the text.
      box.style.overflow = 'hidden';
      for (let size = LARGEST; size >= SMALLEST; size--) {
        box.style.setProperty('--long', `${size}px`);
        if (box.scrollHeight <= box.clientHeight && box.scrollWidth <= box.clientWidth) break;
      }
      box.style.overflow = '';
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [instruction, abbreviation]);
  return (
    <p ref={text} className="long">
      <Words instruction={instruction} abbreviation={abbreviation} />{' '}
      {piece && <small>{pieceText(step)}</small>}
    </p>
  );
}

const ICONS = {
  plain: <rect x="3" y="3" width="18" height="18" />,
  increase: <path d="M12 2 23 21H1z" />,
  decrease: <path d="M12 22 1 3h22z" />,
};

interface RowProps {
  readonly icon: keyof typeof ICONS;
  readonly text: string;
  /** Goes beside it. */
  readonly children?: ReactNode;
}

const Row = ({ icon, text, children }: RowProps) => (
  <p className={`to-do ${icon}`}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[icon]}
    </svg>
    <strong>{text}</strong> {children}
  </p>
);
