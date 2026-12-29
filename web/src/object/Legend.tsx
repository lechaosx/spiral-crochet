import type { Chosen } from '../pattern/chosen.ts';
import type { StartsAt } from '../shape/view.ts';
import { formatNumber, type Unit } from '../units.ts';
import { BOUNDS, boundsInMm, offAt } from './difference.ts';
import type { ObjectModel } from './model.ts';

/** The signs of crochet charts, which is also how the stitches are drawn. */
const SIGNS = [
  { code: 'HDC', kind: 'plain', path: 'M8 14V3M4 3h8' },
  { code: 'INC', kind: 'increase', path: 'M8 14 4 4M8 14l4-10M2 4h4M10 4h4' },
  { code: 'DEC', kind: 'decrease', path: 'M8 4 4 14M8 4l4 10M5 4h6' },
] as const;

/** Work that starts at the top goes down, and so do its stitches. */
export const StitchLegend = ({ startsAt }: { readonly startsAt: StartsAt }) => (
  <ul className={`stitch-legend from-${startsAt}`} aria-label="How the stitches are drawn">
    {SIGNS.map(({ code, kind, path }) => (
      <li key={code}>
        <svg className={kind} viewBox="0 0 16 16" aria-hidden="true">
          <path d={path} />
        </svg>
        {code}
      </li>
    ))}
  </ul>
);

/** Classes of the colours, from the inside out. */
const BANDS = [
  'inside-3',
  'inside-2',
  'inside-1',
  'as-drawn',
  'outside-1',
  'outside-2',
  'outside-3',
];

interface DifferenceLegendProps {
  readonly model: ObjectModel;
  readonly unit: Unit;
  readonly onChoose: ((chosen: Chosen) => void) | null;
}

export function DifferenceLegend({ model, unit, onChoose }: DifferenceLegendProps) {
  // Differences are too small for centimetres.
  const small = unit === 'in' ? 'in' : 'mm';
  const mm = boundsInMm(model).map((bound) => formatNumber(bound, small, 1));
  const furthest = offAt(model, model.furthest);
  const share = Math.floor(model.closeShare * 100);
  return (
    <div className="difference-legend">
      <p className="visually-hidden">
        Coloured from {mm[0]} {small} on, which is what one stitch more or less in a row makes. The
        colours change again at {mm[1]} and {mm[2]} {small}.
      </p>
      <div aria-hidden="true" className="scale">
        <span>Inside</span>
        <span>As drawn</span>
        <span>Outside</span>
        {BANDS.map((name) => (
          <i key={name} className={name} />
        ))}
        <span className="unit">{small} off</span>
        {[...mm.toReversed(), ...mm].map((bound, i) => (
          <span key={i} className="bound">
            {bound}
          </span>
        ))}
        <span className="unit">Stitches</span>
        {[...BOUNDS.toReversed(), ...BOUNDS].map((bound, i) => (
          <span key={i} className="bound">
            {bound}
          </span>
        ))}
      </div>
      <p>
        {model.closeShare === 1 ? 'All stitches are' : `${share} % of the stitches are`} off by less
        than one more stitch in a row would make.
        {furthest !== null && (
          <>
            {' '}
            The furthest is {formatNumber(furthest.mm, small, 1)} {small} {furthest.side}
            {' the drawn shape. '}
            {onChoose && (
              <button
                type="button"
                className="link"
                onClick={() => onChoose({ stitch: model.furthest })}
              >
                Show it
              </button>
            )}
          </>
        )}
      </p>
    </div>
  );
}
