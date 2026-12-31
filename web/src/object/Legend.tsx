import { TILES } from '@spiral-crochet/core';
import { useMemo } from 'react';
import type { StartsAt } from '../shape/view.ts';
import { formatNumber, type Unit } from '../units.ts';
import { bandsOf } from './difference.ts';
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

/**
 * How the stitches are drawn, and how many there are of each kind that there is. Work that starts at
 * the top goes down.
 */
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
      {SIGNS.map(({ code, kind, path }, i) =>
        counts[i] > 0 ? (
          <li key={kind}>
            <svg className={kind} viewBox="0 0 16 16" aria-hidden="true">
              <path d={path} />
            </svg>
            <span>{code ?? abbreviation}</span> <b>{counts[i].toLocaleString('en')}</b>
          </li>
        ) : null,
      )}
    </ul>
  );
}

/** The colours of the stitches that are far off the drawn shape, as far as there are any. */
export function DifferenceLegend({ model, unit }: { model: ObjectModel; unit: Unit }) {
  const bands = useMemo(() => bandsOf(model), [model]);
  if (bands.length === 0) return null;
  // Differences are too small for centimetres.
  const small = unit === 'in' ? 'in' : 'mm';
  const said = (mm: number) => formatNumber(mm, small, 1);
  return (
    <ul className="difference-legend" aria-label="Stitches that are off the drawn shape">
      {bands.map(({ name, side, from, to }) => (
        <li key={name}>
          <i className={name} />
          {to === null ? `over ${said(from)}` : `${said(from)}–${said(to)}`} {small} {side}
        </li>
      ))}
    </ul>
  );
}
