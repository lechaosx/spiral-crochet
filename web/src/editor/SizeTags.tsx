import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { LONGEST, lengthExample, refuseLength, stepLength } from '../ui/fields.tsx';
import { formatNumber, parseLength, type Unit } from '../units.ts';

/** A size on the drawing, which is typed where it stands. */
export interface SizeTag {
  readonly key: string;
  /** What it is the size of, for those who cannot see where it stands. */
  readonly label: string;
  readonly mm: number;
  /** Less than this is refused. */
  readonly least: number;
  /** More than this is refused. */
  readonly most?: number;
  /** In one of the two columns, or around the middle of a line that it is the length of. */
  readonly place: 'left' | 'right' | { readonly x: number };
  readonly y: number;
  readonly isChosen: boolean;
  readonly isWrong?: boolean;
  /** It is that of something crocheted, and stays. */
  readonly isLocked?: boolean;
  readonly onChoose: () => void;
  readonly onCommit: (mm: number, joins?: string) => void;
}

interface SizeTagsProps {
  /** In the order in which Tab goes through them. */
  readonly tags: readonly SizeTag[];
  readonly unit: Unit;
  /** Where the columns begin, from the left. */
  readonly columns: { readonly left: number; readonly right: number };
  readonly height: number;
  /** The one that is being typed from the beginning. */
  readonly openKey: string | null;
}

export const TAG_WIDTH = 58;
/** As high as a finger needs, in pixels. */
const TOUCHABLE = 44;

/** What is typed, and in which of the tags. */
interface Typing {
  readonly key: string;
  readonly text: string | null;
  readonly problem: string | null;
}

export function SizeTags({ tags, unit, columns, height, openKey }: SizeTagsProps) {
  const [typing, setTyping] = useState<Typing | null>(() =>
    tags.some(({ key, isLocked }) => key === openKey && !isLocked)
      ? { key: openKey ?? '', text: null, problem: null }
      : null,
  );
  const input = useRef<HTMLInputElement>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  /** The tag that gets the focus back once its field is gone. */
  const returnTo = useRef<string | null>(null);
  const typingKey = typing?.key;
  // biome-ignore lint/correctness/useExhaustiveDependencies: every field is selected once it is there
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
    if (input.current === null && returnTo.current !== null) {
      buttons.current.get(returnTo.current)?.focus({ preventScroll: true });
    }
    returnTo.current = null;
  }, [typingKey]);

  /** Takes what was typed. Returns false if it was refused. */
  const take = ({ mm, least, most = LONGEST, onCommit }: SizeTag): boolean => {
    if (typing === null || typing.text === null) return true;
    const value = parseLength(typing.text, unit);
    const problem =
      value === null
        ? `Type a number, such as ${lengthExample(unit)}`
        : refuseLength(value, unit, least, most);
    if (problem !== null) {
      setTyping({ ...typing, problem });
      return false;
    }
    if (value !== null && typing.text !== formatNumber(mm, unit)) onCommit(value);
    return true;
  };
  const open = (tag: SizeTag) => {
    tag.onChoose();
    if (tag.isLocked) return;
    setTyping({ key: tag.key, text: null, problem: null });
  };

  /** What can be tapped around a size, as far as the next ones in its column leave room. */
  const spareOf = ({ place, y }: SizeTag) => {
    const gaps = tags.flatMap((other) =>
      other.place === place && other.y !== y ? [Math.abs(other.y - y)] : [],
    );
    return (Math.min(TOUCHABLE, ...gaps) - height) / 2;
  };

  return tags.map((tag, i) => {
    const { key, label, mm, place, y, isChosen, isWrong, isLocked } = tag;
    const text = formatNumber(mm, unit);
    const column = typeof place === 'string' ? place : 'line';
    const style = {
      top: y - height / 2,
      left: typeof place === 'string' ? columns[place] : place.x,
      height,
      '--spare': `${spareOf(tag)}px`,
    } as CSSProperties;
    if (typing?.key !== key) {
      return (
        <button
          key={key}
          ref={(element) => {
            if (element) buttons.current.set(key, element);
            else buttons.current.delete(key);
          }}
          type="button"
          className={`tag in-${column} ${isChosen ? 'chosen' : ''} ${isWrong ? 'wrong' : ''} ${isLocked ? 'locked' : ''}`}
          style={style}
          aria-label={`${label}, ${text} ${unit}`}
          title={isLocked ? 'Crocheted already' : undefined}
          onClick={() => open(tag)}
          onKeyDown={(event) => {
            const steps = { ArrowUp: 1, ArrowDown: -1 }[event.key];
            if (steps === undefined || isLocked) return;
            event.preventDefault();
            event.stopPropagation();
            const next = stepLength(mm, unit, steps * (event.shiftKey ? 10 : 1));
            const { least, most = LONGEST } = tag;
            tag.onCommit(Math.min(most, Math.max(least, next)), `${key} by steps`);
          }}
        >
          {text}
        </button>
      );
    }
    return (
      <span key={key} className={`tag typing in-${column}`} style={style}>
        <input
          ref={input}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          data-typing
          aria-label={`${label}, in ${unit}`}
          aria-invalid={typing.problem !== null}
          aria-describedby={typing.problem ? 'tag-problem' : undefined}
          value={typing.text ?? text}
          onChange={(event) => setTyping({ key, text: event.target.value, problem: null })}
          onBlur={() => {
            if (input.current === null) return;
            // Leaving it takes what makes sense, and leaves the size alone otherwise.
            take(tag);
            setTyping((now) => (now?.key === key ? null : now));
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === 'Escape') {
              returnTo.current = key;
              setTyping(null);
            }
            if (event.key === 'Enter') {
              // The button that gets the focus would take the same key as a click.
              event.preventDefault();
              if (take(tag)) {
                returnTo.current = key;
                setTyping(null);
              }
            }
            if (event.key === 'Tab') {
              const next = tags[i + (event.shiftKey ? -1 : 1)];
              if (!take(tag)) event.preventDefault();
              else if (next !== undefined) {
                event.preventDefault();
                open(next);
              }
            }
          }}
        />
        {typing.problem && (
          <span id="tag-problem" className="tag-problem" role="alert">
            {typing.problem}
          </span>
        )}
      </span>
    );
  });
}
