import { formatPhrases, PLAIN, placeOf } from '@spiral-crochet/core';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Chosen } from '../pattern/chosen.ts';
import type { Line, PatternSummary } from '../pattern/summary.ts';
import { Help } from '../ui/Popup.tsx';
import { formatLength, type Unit } from '../units.ts';
import { colouredFrom, offAt } from './difference.ts';

interface StitchPanelProps {
  readonly pattern: PatternSummary | null;
  readonly chosen: Chosen | null;
  /** The line of the pattern that makes the chosen stitch. */
  readonly line: Line | null;
  readonly onChoose: (chosen: Chosen | null) => void;
  readonly unit: Unit;
  /** It is that of an earlier shape. */
  readonly isOld: boolean;
  /** What needs attention, while no stitch does. */
  readonly children: ReactNode;
}

const whole = (count: number) => count.toLocaleString('en');
/** Differences are too small for centimetres. */
const small = (unit: Unit) => (unit === 'in' ? 'in' : 'mm');

/** What is known about the chosen stitch, or about all of them. */
export function StitchPanel(props: StitchPanelProps) {
  const { pattern, chosen, line, onChoose, unit, isOld, children } = props;
  if (pattern === null) return <p className="hint empty">Stitches appear with the pattern.</p>;
  const stitch = chosen?.stitch ?? null;
  const place = stitch === null || line === null ? null : placeIn(pattern, line, stitch);
  return (
    <>
      <div className="heading">
        <h2>
          {stitch === null ? (
            'All stitches'
          ) : (
            // As wide for every stitch
            <span className="either">
              <Title stitch={stitch} of={pattern.stitches} />
              <Title stitch={pattern.stitches - 1} of={pattern.stitches} isHidden />
            </span>
          )}
        </h2>
        <Help about="About the stitches">
          <h3>About the stitches</h3>
          <p>
            Choose one on the object, in the pattern or on the line along the bottom. The other two
            follow.
          </p>
          <p>
            Arrow keys: ← → one stitch, ↑ ↓ once around, or one line in the list. Esc lets go of the
            stitch.
          </p>
          <p>
            The object shows every stitch where its size and the counts put it. An increase or
            decrease adds a triangle. Stretch, drape, stuffing and corners that soften are not
            shown.
          </p>
        </Help>
        {stitch !== null && (
          <button
            type="button"
            className="icon quiet"
            title="Choose no stitch (Esc)"
            onClick={() => onChoose(null)}
          >
            <X aria-hidden="true" />
            <span className="visually-hidden">Choose no stitch</span>
          </button>
        )}
      </div>
      {stitch === null || place === null ? (
        <All pattern={pattern} unit={unit} onChoose={isOld ? null : onChoose}>
          {children}
        </All>
      ) : (
        <One {...{ pattern, stitch, place, unit, onChoose }} />
      )}
      <p className="visually-hidden" role="status">
        {stitch !== null &&
          place !== null &&
          `Stitch ${whole(stitch + 1)}, ${place.position}, ${pattern.object.stitches.around[stitch]} around`}
      </p>
    </>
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

interface OneProps {
  readonly pattern: PatternSummary;
  readonly stitch: number;
  readonly place: PlaceInLine;
  readonly unit: Unit;
  readonly onChoose: (chosen: Chosen) => void;
}

function One({ pattern, stitch, place, unit, onChoose }: OneProps) {
  const { start, object } = pattern;
  const { stitches, rounds } = object;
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
    <>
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
    </>
  );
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

interface AllProps {
  readonly pattern: PatternSummary;
  readonly unit: Unit;
  /** Null where none can be chosen. */
  readonly onChoose: ((chosen: Chosen) => void) | null;
  readonly children: ReactNode;
}

function All({ pattern: { object }, unit, onChoose, children }: AllProps) {
  const furthest = offAt(object, object.furthest);
  const isAll = object.closeShare === 1;
  const said = (mm: number) => formatLength(mm, small(unit), 1);
  return (
    <>
      <p>
        {isAll ? 'Every stitch is' : `${Math.floor(object.closeShare * 100)} % of the stitches are`}{' '}
        within {said(colouredFrom(object))} of your drawing, less than one stitch in a round.
        {furthest !== null && (
          <>
            {' '}
            The furthest is {said(furthest.mm)} {furthest.side} it.{' '}
            {onChoose && (
              <button
                type="button"
                className="link"
                onClick={() => onChoose({ stitch: object.furthest })}
              >
                Show it
              </button>
            )}
          </>
        )}
      </p>
      {children}
    </>
  );
}
