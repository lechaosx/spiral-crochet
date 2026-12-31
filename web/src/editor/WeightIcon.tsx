import type { Weight } from '../pattern/wording.ts';

const NAMES: Record<Weight, string> = {
  stop: 'Cannot be crocheted',
  change: 'Turns out different',
  note: 'Good to know',
};

const OCTAGON = 'M6.3 1h7.4L19 6.3v7.4L13.7 19H6.3L1 13.7V6.3z';

/** Filled, outlined or round, so that it does not take colour to tell them apart. */
export function WeightIcon({ weight }: { readonly weight: Weight }) {
  return (
    <svg className={`weight ${weight}`} width="18" height="18" viewBox="0 0 20 20" role="img">
      <title>{NAMES[weight]}</title>
      {weight === 'note' ? <circle cx="10" cy="10" r="8.5" /> : <path d={OCTAGON} />}
      <path className="sign" d={weight === 'note' ? 'M10 9v5.5M10 5.3v.4' : 'M10 5v6M10 14.3v.4'} />
    </svg>
  );
}
