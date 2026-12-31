import { TILES } from '@spiral-crochet/core';
import { useMemo } from 'react';
import type { StartsAt } from '../shape/view.ts';
import { formatNumber, type Unit } from '../units.ts';
import { boundsInMm } from './difference.ts';
import type { ObjectModel } from './model.ts';

/** The tiles, for work that goes up. */
const SIGNS = [
  { code: null, kind: 'plain', path: 'M2 2h12v12H2z' },
  { code: 'INC', kind: 'increase', path: 'M8 14.5 1.5 2h13z' },
  { code: 'DEC', kind: 'decrease', path: 'M8 1.5 1.5 14h13z' },
] as const;

interface StitchLegendProps {
  readonly model: ObjectModel;
  readonly startsAt: StartsAt;
  /** What the plain stitch is called. */
  readonly abbreviation: string;
}

/** How the stitches are drawn, and how many there are. Work that starts at the top goes down. */
export function StitchLegend({ model, startsAt, abbreviation }: StitchLegendProps) {
  const counts = useMemo(() => {
    const { kind, count } = model.stitches;
    const ofKind = (wanted: number) => kind.filter((one) => one === wanted).length;
    const [increases, decreases] = [ofKind(TILES.increase), ofKind(TILES.decrease)];
    // An increase makes two stitches.
    return [count - increases - decreases, increases / 2, decreases];
  }, [model]);
  return (
    <ul className={`stitch-legend from-${startsAt}`} aria-label="How the stitches are drawn">
      {SIGNS.map(({ code, kind, path }, i) => (
        <li key={kind}>
          <svg className={kind} viewBox="0 0 16 16" aria-hidden="true">
            <path d={path} />
          </svg>
          <span>{code ?? abbreviation}</span> <b>{counts[i].toLocaleString('en')}</b>
        </li>
      ))}
    </ul>
  );
}

/** Classes of the colours, from the outside in. */
const BANDS = [
  'outside-3',
  'outside-2',
  'outside-1',
  'as-drawn',
  'inside-1',
  'inside-2',
  'inside-3',
];

/** What the colours say about how far the stitches are off the drawn shape. */
export function DifferenceLegend({ model, unit }: { model: ObjectModel; unit: Unit }) {
  // Differences are too small for centimetres.
  const small = unit === 'in' ? 'in' : 'mm';
  const mm = boundsInMm(model).map((bound) => formatNumber(bound, small, 1));
  return (
    <div className="difference-legend">
      <p className="visually-hidden">
        Coloured from {mm[0]} {small} on, which is what one stitch more or less in a row makes. The
        colours change again at {mm[1]} and {mm[2]} {small}. Lines are the drawn shape.
      </p>
      <div aria-hidden="true">
        <p>Outside</p>
        <ul>
          {BANDS.map((name, i) => {
            const bound = [...mm.toReversed(), ...mm][i];
            return (
              <li key={name}>
                <i className={name} />
                {bound !== undefined && <span>{`${bound} ${small}`}</span>}
              </li>
            );
          })}
        </ul>
        <p>Inside</p>
        <p className="lines-mean">Drawn</p>
      </div>
    </div>
  );
}
