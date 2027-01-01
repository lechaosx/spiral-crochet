import { formatPhrases, PLAIN, placeOf } from '@spiral-crochet/core';
import type { ReactNode } from 'react';
import type { Chosen } from '../pattern/chosen.ts';
import type { Line, PatternSummary } from '../pattern/summary.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { formatLength, type Unit } from '../units.ts';
import { offAt } from './difference.ts';

interface StitchPanelProps {
  readonly pattern: PatternSummary;
  readonly stitch: number;
  /** The line of the pattern that makes it. */
  readonly line: Line;
  readonly onChoose: (chosen: Chosen) => void;
  readonly unit: Unit;
  readonly onClose: () => void;
}

const whole = (count: number) => count.toLocaleString('en');
/** Differences are too small for centimetres. */
const small = (unit: Unit) => (unit === 'in' ? 'in' : 'mm');

/** What is known about one stitch. */
export function StitchPanel(props: StitchPanelProps) {
  const { pattern, stitch, line, onChoose, unit, onClose } = props;
  const { start, object } = pattern;
  const { stitches, rounds } = object;
  const place = placeIn(pattern, line, stitch);
  const below = Array.from(
    { length: stitches.parents[stitch] },
    (_, i) => stitches.firstParent[stitch] + i,
  );
  const off = offAt(object, stitch);
  const surplus = stitches.surplus[stitch];
  const size = Math.abs(surplus).toFixed(1);
  const round = rounds.findLastIndex((first) => first <= stitch);
  const inRound = (rounds[round + 1] ?? stitches.count) - rounds[round];
  return (
    <Sheet
      title={
        // As wide for every stitch
        <span className="either">
          <Title stitch={stitch} of={pattern.stitches} />
          <Title stitch={pattern.stitches - 1} of={pattern.stitches} isHidden />
        </span>
      }
      className="stitch"
      onClose={onClose}
    >
      <div className="step-now">
        <strong>{place.step}</strong>
        <p>{place.position}</p>
      </div>
      <Facts
        rows={[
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
                      aria-label={`Stitch ${whole(parent + 1)}`}
                      onClick={() => onChoose({ stitch: parent })}
                    >
                      {whole(parent + 1)}
                    </button>
                  </span>
                )),
          ],
          ['Around now', `${stitches.around[stitch]} stitches`],
          ['Round', `${whole(round + 1)} of ${whole(rounds.length)}`],
          ['Stitch of the round', `${whole(stitch - rounds[round] + 1)} of ${whole(inRound)}`],
          ['Fabric from the start', formatLength(stitches.distance[stitch], unit)],
        ]}
      />
      <section>
        <h3>Against the drawing</h3>
        <Facts
          rows={[
            [
              'Stitched',
              off === null ? 'as drawn' : `${formatLength(off.mm, small(unit), 1)} ${off.side}`,
            ],
            [
              'In its row',
              size === '0.0' ? 'as many as fit' : `${size} ${surplus > 0 ? 'too many' : 'too few'}`,
            ],
          ]}
        />
      </section>
    </Sheet>
  );
}

const Title = (props: { stitch: number; of: number; isHidden?: true }) => (
  <span aria-hidden={props.isHidden}>
    Stitch {whole(props.stitch + 1)} <small>of {whole(props.of)}</small>
  </span>
);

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
      `${code}${run.count > 1 ? ` ${whole(nth)} of ${whole(run.count)}` : ''}${half}`,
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
