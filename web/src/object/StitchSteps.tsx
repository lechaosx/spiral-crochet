import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';
import { type Chosen, nextShaping } from '../pattern/chosen.ts';
import type { PatternSummary } from '../pattern/summary.ts';
import { NumberField } from '../ui/fields.tsx';
import { parseCount } from '../units.ts';

interface StitchStepsProps {
  readonly pattern: PatternSummary;
  readonly chosen: Chosen | null;
  readonly onChoose: (chosen: Chosen) => void;
  /** Goes on from the chosen stitch in the direction of an arrow key. */
  readonly onWalk: (key: string) => void;
  /** The object is shown up to the chosen stitch. */
  readonly isUpTo: boolean;
  readonly onUpTo: (isUpTo: boolean) => void;
  /** It is that of an earlier shape. */
  readonly isOld: boolean;
}

/** Goes along the spiral, stitch by stitch or from one increase or decrease to the next. */
export function StitchSteps(props: StitchStepsProps) {
  const { pattern, chosen, onChoose, onWalk, isUpTo, onUpTo, isOld } = props;
  const { stitches: count, object } = pattern;
  const at = chosen?.stitch ?? -1;
  const step = (label: string, icon: ReactNode, target: number | null) => (
    <button
      type="button"
      className="icon"
      title={label}
      disabled={target === null || target < 0 || target >= count}
      onClick={() => target !== null && onChoose({ stitch: target })}
    >
      {icon}
      <span className="visually-hidden">{label}</span>
    </button>
  );
  /** In the number too, arrow keys go along the object unless something is being typed. */
  const press = (event: KeyboardEvent<HTMLElement>) => {
    const { target } = event;
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const isNumber = target instanceof HTMLInputElement && !('typing' in target.dataset);
    if (!isNumber || chosen === null || !event.key.startsWith('Arrow')) return;
    event.preventDefault();
    event.stopPropagation();
    onWalk(event.key);
  };
  return (
    <section className="steps" aria-label="Along the spiral" inert={isOld} onKeyDownCapture={press}>
      {step('Previous stitch', <ChevronLeft aria-hidden="true" />, at - 1)}
      <NumberField
        label="Stitch"
        isLabelHidden
        value={chosen === null ? null : at + 1}
        suffix=""
        min={1}
        max={count}
        parse={parseCount}
        onCommit={(number) => onChoose({ stitch: number - 1 })}
      />
      {step('Next stitch', <ChevronRight aria-hidden="true" />, at + 1)}
      {step(
        'Previous increase or decrease',
        <ChevronsLeft aria-hidden="true" />,
        nextShaping(object.stitches, at, -1),
      )}
      <button
        type="button"
        className="up-to"
        aria-pressed={isUpTo && chosen !== null}
        disabled={chosen === null}
        title={
          chosen === null
            ? 'Choose a stitch first'
            : 'Shows what is worked after the chosen stitch only faintly'
        }
        onClick={() => onUpTo(!isUpTo)}
      >
        Up to here
      </button>
      {step(
        'Next increase or decrease',
        <ChevronsRight aria-hidden="true" />,
        nextShaping(object.stitches, at, 1),
      )}
    </section>
  );
}
