import { formatCount, partsOf, stepAt } from '@spiral-crochet/core';
import { Check } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import type { Step } from '../crochet/steps.ts';
import type { Line, Section } from '../pattern/summary.ts';
import { NOT_FULL, roundName } from '../pattern/text.ts';
import { Words } from '../pattern/Words.tsx';
import { leaveField } from '../ui/leave-field.ts';

/** What was crocheted is told apart from what is to come. */
export interface Made {
  /** The step to do, or null if all are done. */
  readonly next: Step | null;
}

interface PatternLinesProps {
  readonly sections: readonly Section[];
  /** They are split by round. */
  readonly hasRounds: boolean;
  /** What the plain stitch is called. */
  readonly abbreviation: string;
  /**
   * Chooses the step that begins with a move or has it, and with null goes back to the step to do.
   * Null where none can be chosen, because the pattern is an old one.
   */
  readonly onChoose: ((move: number | null) => void) | null;
  /** Goes on to another step by a key. */
  readonly onWalk: (key: string) => void;
  readonly chosen: Step | null;
  /** Null where nothing is begun. */
  readonly made: Made | null;
  /** Whether the list is in view, which on a phone it may not be. */
  readonly isShown: boolean;
}

/** The move that a line begins with. */
const moveOf = ({ instruction }: Line) =>
  instruction.kind === 'begin' ? 0 : instruction.firstOperation + 1;

const numbersOf = ({ from, to }: NonNullable<Line['rounds']>): string =>
  from === to ? `${from}` : `${from}–${to}`;

/** Index of the line that a step is in. */
const lineOf = (lines: readonly Line[], { first }: Step) =>
  lines.findLastIndex((line) => moveOf(line) <= first);

/**
 * The part of a line that a step is in, by its first operation as the words count them. Null if it is
 * more than one of them.
 */
function partOf({ instruction }: Line, { first, instruction: own }: Step): number | null {
  if (instruction.kind === 'begin' || own.kind === 'begin') return null;
  const [part, ...more] = partsOf(own.phrases);
  if (more.length > 0 || 'body' in part) return null;
  const { phrases, firstOperation, operations } = instruction;
  return stepAt(phrases, (first - 1 - firstOperation) % operations);
}

/** Lines shown at once. Huge objects have thousands, which take long to lay out. */
const PAGE = 1500;

export const PatternLines = memo(function PatternLines(props: PatternLinesProps) {
  const { sections, hasRounds, abbreviation, onChoose, onWalk, chosen, isShown } = props;
  const { made } = props;
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => sections.flatMap((section) => section.lines), [sections]);
  const longestNumber = useMemo(
    () => Math.max(...lines.map(({ rounds }) => (rounds ? numbersOf(rounds).length : 0))),
    [lines],
  );
  const next = made?.next ?? null;
  const current = chosen === null ? -1 : lineOf(lines, chosen);
  const now = made === null ? -1 : next === null ? lines.length : lineOf(lines, next);

  const pages = Math.ceil(lines.length / PAGE);
  const [turned, setTurned] = useState(0);
  const page = Math.min(turned, pages - 1);
  // The line of a step that was chosen elsewhere is brought into view.
  const inView = current < 0 ? now : current;
  const pageOfCurrent = inView < 0 ? null : Math.min(pages - 1, Math.floor(inView / PAGE));
  useEffect(() => {
    if (pageOfCurrent !== null) setTurned(pageOfCurrent);
  }, [pageOfCurrent]);
  /** A line that is pressed stays under the pointer, unless what opens for it takes room from them. */
  const roomPressed = useRef<number | null>(null);
  const pressing = useCallback((act: () => void) => {
    roomPressed.current = roomOf(list.current);
    flushSync(act);
    roomPressed.current = null;
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page or form moves it as well, and nothing out of view can be scrolled to
  useLayoutEffect(() => {
    if (inView < 0 || roomPressed.current === roomOf(list.current)) return;
    const line = list.current?.querySelector<HTMLElement>(
      chosen === null ? '.now' : '[aria-selected="true"]',
    );
    if (line) bringIntoView(line, roomPressed.current === null ? SPARE : 0);
  }, [chosen, now, isShown, page, sections]);
  const latest = useRef(next);
  latest.current = next;
  const point = useCallback(
    (line: Line, operation: number | null) => {
      const own = latest.current;
      // The step to do is found again by its line, also in the middle of it.
      const part = own && partOf(line, own);
      const isOwn =
        own !== null &&
        line === lines[lineOf(lines, own)] &&
        (operation === null || part === null || operation === part);
      pressing(() => onChoose?.(isOwn ? null : moveOf(line) + (operation ?? 0)));
    },
    [onChoose, lines, pressing],
  );

  const press = (event: KeyboardEvent) => {
    if (onChoose === null || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape') return onChoose(null);
    if (!event.key.startsWith('Arrow') && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    onWalk(event.key);
  };

  let from = 0;
  const shown = sections.flatMap(({ name, count, lines: own }) => {
    const first = from;
    from += own.length;
    const inPage = own
      .map((line, i) => ({ line, index: first + i }))
      .filter(({ index }) => Math.floor(index / PAGE) === page);
    return inPage.length === 0 ? [] : [{ name, count, lines: inPage }];
  });
  return (
    <>
      {page > 0 && (
        <button type="button" onClick={() => setTurned(page - 1)}>
          Show what comes before
        </button>
      )}
      <div
        ref={list}
        role="listbox"
        style={{ '--longest-number': `${longestNumber}ch` } as CSSProperties}
        tabIndex={0}
        aria-label="Instructions"
        aria-activedescendant={
          current >= 0 && page === pageOfCurrent ? `${id}-${current}` : undefined
        }
        onKeyDown={press}
        onPointerDown={() => pressing(leaveField)}
      >
        {shown.map(({ name, count, lines: own }, i) => (
          // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be part of a list box
          <div key={i} role="group" aria-label={`${name}, ${formatCount(count)} stitches`}>
            <div className="part-title" aria-hidden="true">
              <span className="part-made">
                <span>{name}</span>
                <small>{formatCount(count)} stitches</small>
              </span>
            </div>
            {own.map(({ line, index }) => (
              <Option
                key={index}
                id={`${id}-${index}`}
                line={line}
                isChosen={index === current}
                marked={
                  hasRounds
                    ? null
                    : index === current && chosen !== null
                      ? partOf(line, chosen)
                      : index === now && next !== null
                        ? partOf(line, next)
                        : null
                }
                progress={index < now ? 'made' : index === now ? 'now' : null}
                abbreviation={abbreviation}
                onPoint={point}
              />
            ))}
          </div>
        ))}
      </div>
      {page + 1 < pages && (
        <button type="button" onClick={() => setTurned(page + 1)}>
          Show the next {formatCount(Math.min(PAGE, lines.length - (page + 1) * PAGE))}
        </button>
      )}
    </>
  );
});

/** Room that is left before and after a line which is brought into view, if there is as much. */
const SPARE = 60;

const roomOf = (list: HTMLElement | null) => list?.closest('.lines')?.clientHeight ?? 0;

function bringIntoView(line: HTMLElement, atMost: number) {
  const scrolled = line.closest('.lines');
  const title = line.parentElement?.querySelector('.part-title');
  if (!scrolled || !title) return;
  const { top: edge } = scrolled.getBoundingClientRect();
  // The title of the part covers what lies at the top.
  const top = edge + title.getBoundingClientRect().height;
  const bottom = edge + scrolled.clientHeight;
  const isTooLong = line.getBoundingClientRect().height > bottom - top;
  const target = (isTooLong && line.querySelector('.marked')) || line;
  const box = target.getBoundingClientRect();
  const spare = Math.min(atMost, Math.max(0, (bottom - top - box.height) / 2));
  if (box.top < top + spare) scrolled.scrollTop += box.top - top - spare;
  else if (box.bottom > bottom - spare) {
    // Of what is higher than there is room for, the beginning is seen.
    scrolled.scrollTop += Math.min(box.bottom - bottom, box.top - top) + spare;
  }
}

interface OptionProps {
  readonly id: string;
  readonly line: Line;
  readonly isChosen: boolean;
  /** The part of it that is chosen or worked now. */
  readonly marked: number | null;
  readonly progress: 'made' | 'now' | null;
  readonly abbreviation: string;
  readonly onPoint: (line: Line, operation: number | null) => void;
}

const Option = memo(function Option(props: OptionProps) {
  const { id, line, isChosen, marked, progress, abbreviation, onPoint } = props;
  const { instruction, rounds, isCutShort } = line;
  const click = ({ target }: MouseEvent) => {
    const at = (target as Element).closest<HTMLElement>('[data-operation]')?.dataset.operation;
    onPoint(line, at === undefined ? null : Number(at));
  };
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: keys go to the list box
    // biome-ignore lint/a11y/useFocusableInteractive: the list box keeps the focus
    <div
      id={id}
      role="option"
      aria-selected={isChosen}
      className={`instruction ${instruction.kind === 'work' ? '' : 'other'} ${progress ?? ''}`}
      onClick={click}
    >
      {rounds && (
        <span className="round">
          <span className="visually-hidden">{roundName(rounds)}: </span>
          <span aria-hidden="true">{numbersOf(rounds)}</span>
        </span>
      )}
      <span className="text">
        {progress === 'now' && <span className="visually-hidden">You are here: </span>}
        <Words instruction={instruction} abbreviation={abbreviation} marked={marked} />
      </span>
      {progress === 'made' && <Check className="tick" aria-label="Made" />}
      {isCutShort && <small>{NOT_FULL}</small>}
    </div>
  );
});
