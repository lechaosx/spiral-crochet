import { PLAIN } from '@spiral-crochet/core';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { type Chosen, lineOf, nextShaping } from '../pattern/chosen.ts';
import type { PatternSummary } from '../pattern/summary.ts';
import { NumberField } from '../ui/fields.tsx';
import { formatLength, type Unit } from '../units.ts';
import { offAt } from './difference.ts';

interface StitchBarProps {
  readonly pattern: PatternSummary;
  /** One of the stitches of the pattern. */
  readonly chosen: Chosen | null;
  readonly onChoose: (chosen: Chosen | null) => void;
  readonly unit: Unit;
  /** It is that of an earlier shape. */
  readonly isOld: boolean;
  readonly children?: ReactNode;
}

const whole = (count: number) => count.toLocaleString('en');

/** Goes along the spiral, stitch by stitch, and says what is known about the one it is at. */
export function StitchBar({ pattern, chosen, onChoose, unit, isOld, children }: StitchBarProps) {
  const { stitches: count, lines } = pattern;
  const stitch = chosen?.stitch ?? null;
  const go = (index: number) =>
    onChoose({ stitch: Math.min(count - 1, Math.max(0, Math.round(index))) });
  const step = (label: string, icon: ReactNode, target: number | null) => (
    <button
      type="button"
      className="icon"
      title={label}
      disabled={target === null || target < 0 || target >= count}
      onClick={() => target !== null && go(target)}
    >
      {icon}
      <span className="visually-hidden">{label}</span>
    </button>
  );
  const at = stitch ?? -1;
  return (
    <section className="stitch-bar" aria-label="Along the spiral" inert={isOld}>
      <div className="stitch-slider">
        <input
          type="range"
          aria-label="Follow the spiral"
          aria-valuetext={
            stitch === null ? 'No stitch chosen' : `Stitch ${whole(stitch + 1)} of ${whole(count)}`
          }
          min={1}
          max={count}
          value={at + 1 || 1}
          onChange={(event) => go(Number(event.target.value) - 1)}
        />
        <span aria-hidden="true">{whole(count)}</span>
      </div>
      <div className="stitch-steps">
        {step(
          'Previous increase or decrease',
          <ChevronsLeft aria-hidden="true" />,
          stitch === null ? null : (nextShaping(lines, at, -1, PLAIN.code)?.first ?? null),
        )}
        {step(
          'Previous stitch',
          <ChevronLeft aria-hidden="true" />,
          stitch === null ? null : at - 1,
        )}
        <NumberField
          label="Stitch"
          isLabelHidden
          value={at + 1}
          suffix=""
          min={1}
          max={count}
          onCommit={(number) => go(number - 1)}
        />
        {step('Next stitch', <ChevronRight aria-hidden="true" />, at + 1)}
        {step(
          'Next increase or decrease',
          <ChevronsRight aria-hidden="true" />,
          nextShaping(lines, at, 1, PLAIN.code)?.first ?? null,
        )}
      </div>
      {stitch === null ? (
        <p className="hint">
          Choose a stitch on the object or a line of the pattern, or follow the spiral from its
          start.
        </p>
      ) : (
        <div className="chosen">
          <Facts pattern={pattern} stitch={stitch} unit={unit} />
          <button
            type="button"
            className="icon"
            title="Choose no stitch"
            onClick={() => onChoose(null)}
          >
            <X aria-hidden="true" />
            <span className="visually-hidden">Choose no stitch</span>
          </button>
        </div>
      )}
      {children}
      <p className="visually-hidden" role="status">
        {stitch !== null && summaryOf(pattern, stitch)}
      </p>
    </section>
  );
}

function summaryOf(pattern: PatternSummary, stitch: number): string {
  const { code, part } = operationOf(pattern, stitch);
  const around = pattern.object.stitches.around[stitch];
  return [`Stitch ${whole(stitch + 1)}`, code, part, `${around} around`].filter(Boolean).join(', ');
}

/** What the instruction of a stitch calls it, and which part of that it is. */
function operationOf(pattern: PatternSummary, stitch: number) {
  const { lines, object, stitch: label, start } = pattern;
  const { instruction } = lines[lineOf(lines, { stitch })];
  const { operation } = object.stitches;
  if (instruction.kind !== 'run') {
    const part = start === 'chain' ? 'into the chain' : 'in the magic ring';
    return { code: label.abbreviation, part };
  }
  const own = operation[stitch];
  const code = instruction.code === PLAIN.code ? label.abbreviation : instruction.code;
  if (operation[stitch + 1] === own) return { code, part: 'first of the two' };
  if (operation[stitch - 1] === own) return { code, part: 'second of the two' };
  return { code, part: '' };
}

function Facts(props: Pick<StitchBarProps, 'pattern' | 'unit'> & { readonly stitch: number }) {
  const { pattern, stitch, unit } = props;
  const { object } = pattern;
  const { stitches, rounds } = object;
  const { code, part } = operationOf(pattern, stitch);
  const parents = Array.from({ length: stitches.parents[stitch] }, (_, i) =>
    whole(stitches.firstParent[stitch] + i + 1),
  );
  const off = offAt(object, stitch);
  // Differences are too small for centimetres.
  const small = unit === 'in' ? 'in' : 'mm';
  return (
    <dl className="facts">
      <div className="operation">
        <dt>Instruction</dt>
        <dd>
          <strong>{code}</strong> {part}
          {parents.length > 0 && <small>worked into {parents.join(' and ')}</small>}
        </dd>
      </div>
      <div>
        <dt>Around</dt>
        <dd>
          {stitches.around[stitch]} stitches
          <small>round {whole(rounds.findLastIndex((first) => first <= stitch) + 1)}</small>
        </dd>
      </div>
      <div>
        <dt>From the start</dt>
        <dd>
          {formatLength(stitches.distance[stitch], unit)}
          <small>along the fabric</small>
        </dd>
      </div>
      <div>
        <dt>Drawn shape</dt>
        <dd>
          {off === null ? 'Met' : `${formatLength(off.mm, small, 1)} ${off.side}`}
          <small>{surplusText(stitches.surplus[stitch])}</small>
        </dd>
      </div>
    </dl>
  );
}

function surplusText(surplus: number): string {
  const size = Math.abs(surplus);
  if (size < 0.05) return 'as many stitches as fit';
  return `${size.toFixed(1)} stitches ${surplus > 0 ? 'more' : 'fewer'} than fit`;
}
