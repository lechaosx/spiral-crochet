import { formatCount, formatPhrases, PLAIN, placeOf } from '@spiral-crochet/core';
import { type ReactNode, useId } from 'react';
import type { Chosen } from '../pattern/chosen.ts';
import type { Line, PatternSummary } from '../pattern/summary.ts';
import { CloseButton, useOpened } from '../ui/Sheet.tsx';
import { formatLength, type Unit } from '../units.ts';

interface StitchPanelProps {
  /** Where the stitch is. */
  readonly place: string;
  readonly pattern: PatternSummary;
  readonly stitch: number;
  /** The line of the pattern that makes it. */
  readonly line: Line;
  readonly onChoose: (chosen: Chosen) => void;
  readonly unit: Unit;
  /** Goes on with the work from there. Null where that is the place already, or asked elsewhere. */
  readonly onHere: (() => void) | null;
  readonly onClose: () => void;
}

/** What is known about one stitch. */
export function StitchPanel(props: StitchPanelProps) {
  const { place, pattern, stitch, line, onChoose, unit, onHere, onClose } = props;
  const { start, object } = pattern;
  const { stitches, rounds } = object;
  const id = useId();
  const press = useOpened(onClose);
  const { step, position } = placeIn(pattern, line, stitch);
  const below = Array.from(
    { length: stitches.parents[stitch] },
    (_, i) => stitches.firstParent[stitch] + i,
  );
  const round = rounds.findLastIndex((first) => first <= stitch);
  const inRound = (rounds[round + 1] ?? stitches.count) - rounds[round];
  return (
    <section className="panel stitch" aria-labelledby={id} onKeyDown={press}>
      <div className="heading">
        <h2 id={id}>{place}</h2>
        <CloseButton onClose={onClose} />
      </div>
      <div className="step-now">
        <strong>{step}</strong>
        <p>{position}</p>
      </div>
      <Facts
        rows={[
          ['Stitch', `${formatCount(stitch + 1)} of ${formatCount(pattern.stitches)}`],
          ['In the round', `${formatCount(stitch - rounds[round] + 1)} of ${formatCount(inRound)}`],
          [
            'Worked into',
            below.length === 0
              ? start === 'chain'
                ? `chain ${stitch + 1}`
                : 'the magic ring'
              : below.map((parent, i) => (
                  <span key={parent}>
                    {i > 0 && ' and '}
                    <button
                      type="button"
                      className="link"
                      aria-label={`Stitch ${formatCount(parent + 1)}`}
                      onClick={() => onChoose({ stitch: parent })}
                    >
                      {formatCount(parent + 1)}
                    </button>
                  </span>
                )),
          ],
          ['Fabric from the start', formatLength(stitches.distance[stitch], unit)],
        ]}
      />
      {onHere && (
        <button type="button" onClick={onHere}>
          I am here
        </button>
      )}
    </section>
  );
}

interface PlaceInLine {
  /** What is worked there, as the pattern writes it. */
  readonly step: string;
  /** Which part of that the stitch is. */
  readonly position: string;
}

function placeIn(pattern: PatternSummary, { instruction }: Line, stitch: number): PlaceInLine {
  const { abbreviation } = pattern.stitch;
  const { operation } = pattern.object.stitches;
  if (instruction.kind !== 'work') {
    const count = pattern.around[0] ?? 0;
    return {
      step: `${pattern.start === 'chain' ? 'Chain' : 'Magic ring'}: ${count} ${abbreviation}`,
      position: `${abbreviation} ${stitch + 1} of ${count}`,
    };
  }
  const own = operation[stitch];
  const { run, nth, step, times } = placeOf(instruction.phrases, own - instruction.firstOperation);
  const code = run.code === PLAIN.code ? abbreviation : run.code;
  const half =
    operation[stitch + 1] === own
      ? ', first of the two'
      : operation[stitch - 1] === own
        ? ', second of the two'
        : '';
  return {
    step: formatPhrases(step, abbreviation),
    position: [
      `${code}${run.count > 1 ? ` ${formatCount(nth)} of ${formatCount(run.count)}` : ''}${half}`,
      ...times.toReversed().map((time) => `time ${time.nth} of ${time.of}`),
    ].join(' · '),
  };
}

const Facts = ({ rows }: { readonly rows: readonly (readonly [string, ReactNode])[] }) => (
  <dl className="facts">
    {rows.map(([name, value]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);
