/** Lengths are kept in millimetres. Units exist only where they are shown or typed. */
export type Unit = 'cm' | 'mm' | 'in';

export const UNITS: Record<Unit, { readonly mm: number; readonly digits: number }> = {
  cm: { mm: 10, digits: 1 },
  mm: { mm: 1, digits: 0 },
  in: { mm: 25.4, digits: 2 },
};

/** `extraDigits` shows more than suits a size, for stitches. */
export function formatNumber(mm: number, unit: Unit, extraDigits = 0): string {
  const { mm: perUnit, digits } = UNITS[unit];
  const rounded = Number((mm / perUnit).toFixed(digits + extraDigits));
  // Adding zero turns a negative zero into a plain one.
  return String(rounded + 0);
}

export const formatLength = (mm: number, unit: Unit, extraDigits = 0): string =>
  `${formatNumber(mm, unit, extraDigits)} ${unit}`;

/** A minimum, rounded up to what is shown, so that it is enough when it is typed. */
export function roundUp(mm: number, unit: Unit): number {
  const { mm: perUnit, digits } = UNITS[unit];
  const steps = 10 ** digits;
  return (Math.ceil((mm / perUnit) * steps - 1e-9) / steps) * perUnit;
}

const SUFFIXES: Record<string, Unit> = { cm: 'cm', mm: 'mm', in: 'in', inch: 'in', '"': 'in' };

/** Reads a number with an optional unit, which is `unit` if none is given. Null if it is neither. */
export function parseLength(text: string, unit: Unit): number | null {
  const match = /^\s*([+-]?(?:\d+[.,]?\d*|[.,]\d+))\s*(cm|mm|in|inch|")?\s*$/i.exec(text);
  if (match === null) return null;
  const [, number, suffix] = match;
  const typedUnit = suffix === undefined ? unit : SUFFIXES[suffix.toLowerCase()];
  return Number(number.replace(',', '.')) * UNITS[typedUnit].mm;
}

export function parseNumber(text: string): number | null {
  const match = /^\s*([+-]?(?:\d+[.,]?\d*|[.,]\d+))\s*[%°]?\s*$/.exec(text);
  return match === null ? null : Number(match[1].replace(',', '.'));
}

/** Reads a whole number, also with its thousands set apart. Null if it is none. */
export const parseCount = (text: string): number | null =>
  /^\s*(\d+|\d{1,3}([,.\s]\d{3})+)\s*$/.test(text) ? Number(text.replace(/\D/g, '')) : null;

/** Ways to say how large a row is. The design keeps its circumference. */
export type Measure = 'across' | 'around';

/** Millimetres of a measure per millimetre of circumference. */
export const MEASURES: Record<Measure, number> = {
  across: 1 / Math.PI,
  around: 1,
};

/** Millimetres of radius per millimetre of a measure. */
export const radiusPer = (measure: Measure): number => 1 / (2 * Math.PI * MEASURES[measure]);
