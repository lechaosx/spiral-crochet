import { formatInstruction } from '@spiral-crochet/core';
import { type KeyboardEvent, memo, useEffect, useId, useMemo, useRef, useState } from 'react';
import { type Chosen, choose, lineOf } from '../pattern/chosen.ts';
import type { Line, PatternSummary } from '../pattern/summary.ts';
import { roundName } from '../pattern/text.ts';

interface PatternLinesProps {
  readonly pattern: PatternSummary;
  readonly hasRounds: boolean;
  /** Null where none can be chosen, because the pattern is an old one. */
  readonly onChoose: ((chosen: Chosen | null) => void) | null;
  readonly chosen: Chosen | null;
  /** Whether the list is in view, which on a phone it may not be. */
  readonly isShown: boolean;
}

/** Lines or rounds shown at once. Huge objects have tens of thousands, which take long to lay out. */
const PAGE = 1500;

export const PatternLines = memo(function PatternLines(props: PatternLinesProps) {
  const { pattern, hasRounds, onChoose, chosen, isShown } = props;
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  /** What the list is divided into, each with the index of its first line. */
  const parts = useMemo(() => {
    if (!hasRounds)
      return pattern.lines.map((line, i) => ({ round: null, lines: [line], from: i }));
    let from = 0;
    return pattern.rounds.map((round) => {
      from += round.lines.length;
      return { round, lines: round.lines, from: from - round.lines.length };
    });
  }, [pattern, hasRounds]);
  const lines = useMemo(() => parts.flatMap((part) => part.lines), [parts]);
  const current = chosen === null ? -1 : lineOf(lines, chosen);

  const pages = Math.ceil(parts.length / PAGE);
  const [turned, setTurned] = useState(0);
  const page = Math.min(turned, pages - 1);
  const pageOf = (line: number) =>
    Math.floor(parts.findLastIndex(({ from }) => from <= line) / PAGE);
  // The line of a stitch that was chosen elsewhere is brought into view.
  const pageOfCurrent = current < 0 ? null : pageOf(current);
  useEffect(() => {
    if (pageOfCurrent !== null) setTurned(pageOfCurrent);
  }, [pageOfCurrent]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another page or form moves it as well, and nothing out of view can be scrolled to
  useEffect(() => {
    if (current >= 0) {
      list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }
  }, [current, isShown, page, parts]);

  const press = (event: KeyboardEvent) => {
    if (onChoose === null) return;
    if (event.key === 'Escape') return onChoose(null);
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
    onChoose(choose(lines[target]));
  };
  const option = (line: Line, index: number) => (
    <Option
      key={index}
      id={`${id}-${index}`}
      line={line}
      chosen={index === current ? chosen : null}
      hasAround={!hasRounds}
      stitches={pattern.object.stitches.operation}
      abbreviation={pattern.stitch.abbreviation}
      onChoose={onChoose}
    />
  );
  const shown = parts.slice(page * PAGE, (page + 1) * PAGE);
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
        className={hasRounds ? 'rounds' : undefined}
        tabIndex={0}
        aria-label="Instructions"
        aria-activedescendant={
          current >= 0 && page === pageOfCurrent ? `${id}-${current}` : undefined
        }
        onKeyDown={press}
      >
        {shown.map(({ round, lines: own, from }) =>
          round === null ? (
            option(own[0], from)
          ) : (
            // biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be part of a list box
            <div key={from} role="group" aria-label={roundName(round)}>
              <p className="round-name">{roundName(round)}</p>
              {own.map((line, i) => option(line, from + i))}
            </div>
          ),
        )}
      </div>
      {page + 1 < pages && (
        <button type="button" onClick={() => setTurned(page + 1)}>
          Show the next {Math.min(PAGE, parts.length - (page + 1) * PAGE).toLocaleString('en')}
        </button>
      )}
    </>
  );
});

interface OptionProps {
  readonly id: string;
  readonly line: Line;
  /** The chosen stitch if it belongs to this line. */
  readonly chosen: Chosen | null;
  readonly hasAround: boolean;
  /** The operation that makes each stitch. */
  readonly stitches: Int32Array;
  /** What the plain stitch is called. */
  readonly abbreviation: string;
  readonly onChoose: ((chosen: Chosen | null) => void) | null;
}

const Option = memo(function Option(props: OptionProps) {
  const { id, line, chosen, hasAround, stitches, abbreviation, onChoose } = props;
  const { instruction, around } = line;
  const isRun = instruction.kind === 'run';
  /** Which of its repeats the chosen stitch is in. */
  const nth =
    chosen === null
      ? null
      : isRun
        ? stitches[chosen.stitch] - instruction.firstOperation + 1
        : chosen.stitch - line.stitches.first + 1;
  const hasMany = (isRun || instruction.kind === 'ring') && instruction.count > 1;
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: keys go to the list box
    // biome-ignore lint/a11y/useFocusableInteractive: the list box keeps the focus
    <div
      id={id}
      role="option"
      aria-selected={chosen !== null}
      className={isRun ? 'instruction' : 'instruction step'}
      onClick={() => onChoose?.(chosen === null ? choose(line) : null)}
    >
      <span>
        {formatInstruction(instruction, abbreviation)}
        {nth !== null && hasMany && <small> number {nth.toLocaleString('en')}</small>}
      </span>
      {hasAround && around !== null && <small>{around} around</small>}
    </div>
  );
});
