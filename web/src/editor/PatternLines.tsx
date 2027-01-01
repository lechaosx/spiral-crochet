import { formatCount, formatInstruction, type Instruction, wordsOf } from '@spiral-crochet/core';
import { Check } from 'lucide-react';
import {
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
import type { StitchTable } from '../object/model.ts';
import { lineOf, stepOf, stitchOfStep } from '../pattern/chosen.ts';
import type { Line, Section } from '../pattern/summary.ts';
import { leftText, NOT_FULL, roundName, unbroken } from '../pattern/text.ts';
import { leaveField } from '../ui/leave-field.ts';

export interface Made {
  /** Index of the line that is worked now, one behind the last if all are done. */
  readonly line: number;
  /** The next stitch to make. */
  readonly stitch: number;
}

/** A word before a line, about everything from there on. */
export interface LineMark {
  readonly line: number;
  readonly text: string;
}

interface PatternLinesProps {
  readonly sections: readonly Section[];
  /** They are split by round, and say how many stitches each has. */
  readonly hasRounds: boolean;
  readonly stitches: StitchTable;
  /** How many are left on the edge at the end. */
  readonly stitchesLeft: number;
  /** What the plain stitch is called. */
  readonly abbreviation: string;
  /** Null where none can be chosen, because the pattern is an old one. */
  readonly onChoose: ((stitch: number | null) => void) | null;
  /** Goes on from the chosen stitch in the direction of an arrow key. */
  readonly onWalk: (key: string) => void;
  readonly chosen: number | null;
  /** How far it is crocheted; null where that is not shown. */
  readonly made: Made | null;
  readonly mark: LineMark | null;
  /** Whether the list is in view, which on a phone it may not be. */
  readonly isShown: boolean;
}

/** Lines shown at once. Huge objects have thousands, which take long to lay out. */
const PAGE = 1500;

export const PatternLines = memo(function PatternLines(props: PatternLinesProps) {
  const { sections, hasRounds, stitches, abbreviation, onChoose, onWalk, chosen, isShown } = props;
  const { made, mark, stitchesLeft } = props;
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => sections.flatMap((section) => section.lines), [sections]);
  const current = chosen === null ? -1 : lineOf(lines, chosen);

  const pages = Math.ceil(lines.length / PAGE);
  const [turned, setTurned] = useState(0);
  const page = Math.min(turned, pages - 1);
  // The line of a stitch that was chosen elsewhere is brought into view.
  const inView = current < 0 ? (made?.line ?? -1) : current;
  const pageOfCurrent = inView < 0 ? null : Math.min(pages - 1, Math.floor(inView / PAGE));
  useEffect(() => {
    if (pageOfCurrent !== null) setTurned(pageOfCurrent);
  }, [pageOfCurrent]);
  /** What was chosen by pointing at it here stays under the pointer. */
  const pointedAt = useRef<number | null | undefined>(undefined);
  const isPressing = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page or form moves it as well, and nothing out of view can be scrolled to
  useLayoutEffect(() => {
    if (inView < 0 || isPressing.current) return;
    const isPointedAt = pointedAt.current === chosen;
    pointedAt.current = undefined;
    const line = list.current?.querySelector<HTMLElement>(
      chosen === null ? '.now' : '[aria-selected="true"]',
    );
    if (line && !isPointedAt) bringIntoView(line);
  }, [chosen, made?.line, isShown, page, sections]);
  const latest = useRef({ chosen, made });
  latest.current = { chosen, made };
  const point = useCallback(
    (line: Line, step: number | null) => {
      const { chosen: before, made: own } = latest.current;
      const isOwn =
        own !== null &&
        line === lines[own.line] &&
        (step === null || step === stepOf(line, own.stitch, stitches));
      // The line and the step that are worked on lead back to there, and not to where they begin.
      const chosenHere = step === null ? line.stitches.first : stitchOfStep(line, step, stitches);
      const next = isOwn ? null : chosenHere;
      if (next !== before) pointedAt.current = next;
      onChoose?.(next);
    },
    [onChoose, stitches, lines],
  );

  const press = (event: KeyboardEvent) => {
    if (onChoose === null || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape') return onChoose(null);
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      return onWalk(event.key);
    }
    const last = lines.length - 1;
    const targets: Record<string, number> = {
      ArrowDown: Math.min(last, current + 1),
      ArrowUp: Math.max(0, current - 1),
      Home: 0,
      End: last,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    onChoose(lines[target].stitches.first);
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
        tabIndex={0}
        aria-label="Instructions"
        aria-activedescendant={
          current >= 0 && page === pageOfCurrent ? `${id}-${current}` : undefined
        }
        onKeyDown={press}
        onPointerDown={() => {
          // Taking what is typed must not move the line that is pressed.
          isPressing.current = true;
          leaveField();
          isPressing.current = false;
        }}
      >
        {shown.map(({ name, count, lines: own }, i) => (
          // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be part of a list box
          <div key={i} role="group" aria-label={`${name}, ${formatCount(count)} stitches`}>
            <div className="part-title" aria-hidden="true">
              <span className="part-made">
                <span>{name}</span>
                <small>{formatCount(count)} stitches</small>
              </span>
              {hasRounds && <small>around</small>}
            </div>
            {own.map(({ line, index }) => (
              <Option
                key={index}
                id={`${id}-${index}`}
                line={line}
                isChosen={index === current}
                step={index === current && chosen !== null ? stepOf(line, chosen, stitches) : null}
                progress={made === null ? null : progressOf(index, made.line)}
                next={index === made?.line ? stepOf(line, made.stitch, stitches) : null}
                mark={index === mark?.line ? mark.text : null}
                hasRounds={hasRounds}
                abbreviation={abbreviation}
                onPoint={point}
              />
            ))}
          </div>
        ))}
      </div>
      {page + 1 < pages ? (
        <button type="button" onClick={() => setTurned(page + 1)}>
          Show the next {formatCount(Math.min(PAGE, lines.length - (page + 1) * PAGE))}
        </button>
      ) : (
        <p>{leftText(stitchesLeft)}</p>
      )}
    </>
  );
});

const progressOf = (index: number, now: number) =>
  index < now ? 'made' : index === now ? 'now' : null;

/** Room that is left before and after a line which is brought into view, if there is as much. */
const SPARE = 60;

function bringIntoView(line: HTMLElement) {
  const scrolled = line.closest('.lines');
  const title = line.parentElement?.querySelector('.part-title');
  if (!scrolled || !title) return;
  const { top: edge } = scrolled.getBoundingClientRect();
  // The title of the part covers what lies at the top.
  const top = edge + title.getBoundingClientRect().height;
  const bottom = edge + scrolled.clientHeight;
  const isTooLong = line.getBoundingClientRect().height > bottom - top;
  const target = (isTooLong && line.querySelector('[aria-current]')) || line;
  const box = target.getBoundingClientRect();
  const spare = Math.min(SPARE, Math.max(0, (bottom - top - box.height) / 2));
  if (box.top < top + spare) scrolled.scrollTop += box.top - top - spare;
  else if (box.bottom > bottom - spare) scrolled.scrollTop += box.bottom - bottom + spare;
}

interface OptionProps {
  readonly id: string;
  readonly line: Line;
  readonly isChosen: boolean;
  /** The step that makes the chosen stitch, if it is one of this line. */
  readonly step: number | null;
  readonly progress: 'made' | 'now' | null;
  /** The step that is worked now, if it is one of this line. */
  readonly next: number | null;
  readonly mark: string | null;
  readonly hasRounds: boolean;
  readonly abbreviation: string;
  readonly onPoint: (line: Line, step: number | null) => void;
}

const Option = memo(function Option(props: OptionProps) {
  const { id, line, isChosen, step, hasRounds, abbreviation, onPoint } = props;
  const { progress, next, mark } = props;
  const { instruction, rounds, around, isCutShort } = line;
  const click = ({ target }: MouseEvent) => {
    const at = (target as Element).closest<HTMLElement>('[data-step]')?.dataset.step;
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
      {mark !== null && <span className="mark">{mark}</span>}
      {rounds && (
        <span className="round">
          <span className="visually-hidden">{roundName(rounds)}: </span>
          <span aria-hidden="true">
            {rounds.from === rounds.to ? rounds.from : `${rounds.from}–${rounds.to}`}
          </span>
        </span>
      )}
      <span className="text">
        {progress === 'made' && <Check className="tick" aria-label="Made" />}
        {progress === 'now' && <span className="visually-hidden">You are here: </span>}
        <Words instruction={instruction} step={step} next={next} abbreviation={abbreviation} />
      </span>
      {hasRounds && around !== null && (
        <span className="around">
          {formatCount(around)}
          <span className="visually-hidden"> around</span>
        </span>
      )}
      {isCutShort && <small>{NOT_FULL}</small>}
    </div>
  );
});

function Words(
  props: Pick<OptionProps, 'step' | 'next' | 'abbreviation'> & { instruction: Instruction },
) {
  const { instruction, step, next, abbreviation } = props;
  if (instruction.kind !== 'work') return unbroken(formatInstruction(instruction, abbreviation));
  const words = wordsOf(instruction.phrases, abbreviation);
  // Where there is one only, the mark of the line says as much.
  const hasSeveral = words.filter(({ operation }) => operation !== null).length > 1;
  const marked = hasSeveral ? (step ?? next) : null;
  return words.map(({ text, operation }, i) =>
    operation === null ? (
      unbroken(text)
    ) : (
      <span
        key={i}
        className={operation === marked ? 'phrase marked' : 'phrase'}
        data-step={operation}
        aria-current={operation === step ? 'step' : undefined}
      >
        <Coloured text={unbroken(text)} />
      </span>
    ),
  );
}

/** Increases and decreases have the colours that they have on the object. */
const Coloured = ({ text }: { readonly text: string }) =>
  text.split(/((?:\d+\u00a0)?(?:INC|DEC))$/).map((words, i) =>
    i === 1 ? (
      <span key={i} className={words.endsWith('INC') ? 'inc' : 'dec'}>
        {words}
      </span>
    ) : (
      words
    ),
  );
