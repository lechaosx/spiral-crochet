import type { Weight } from '../pattern/wording.ts';

const NAMES: Record<Weight, string> = {
  stop: 'Cannot be crocheted',
  change: 'Turns out different',
  note: 'Good to know',
};

/** A shape of its own for every weight, so that it does not take colour to tell them apart. */
export function WeightIcon({ weight }: { readonly weight: Weight }) {
  return (
    <svg className={`weight ${weight}`} width="20" height="20" viewBox="0 0 20 20" role="img">
      <title>{NAMES[weight]}</title>
      {weight === 'stop' && <path d="M6.3 1h7.400L19 6.300v7.400L13.7 19H6.300L1 13.700V6.300z" />}
      {weight === 'change' && <path d="M10 1.5 19.3 18H.7z" />}
      {weight === 'note' && <circle cx="10" cy="10" r="9" />}
      {weight === 'note' ? (
        <path className="sign" d="M10 9v5.500M10 5.300v.4" />
      ) : (
        <path
          className="sign"
          d={weight === 'stop' ? 'M10 5v6M10 14.300v.4' : 'M10 7v5M10 15v.4'}
        />
      )}
    </svg>
  );
}
