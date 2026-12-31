import { expect, it } from 'vitest';
import { formatLength, parseCount, parseLength, parseNumber } from '../src/units.ts';

it.each([
  ['12', 120],
  ['12,5', 125],
  [' 120 mm ', 120],
  ['4.5in', 114.3],
  ['4"', 101.6],
  ['-3 cm', -30],
])('reads %s as a length in cm', (text, mm) => {
  expect(parseLength(text, 'cm')).toBeCloseTo(mm, 9);
});

it.each(['', 'wide', '12 stitches', '1.2.3', '1e3'])('does not read "%s"', (text) => {
  expect(parseLength(text, 'cm')).toBeNull();
});

it('reads percentages and angles', () => {
  expect(parseNumber('45°')).toBe(45);
  expect(parseNumber('7,5 %')).toBe(7.5);
  expect(parseNumber('5 cm')).toBeNull();
});

it.each([
  ['1200', 1200],
  ['1,200', 1200],
  ['1.200', 1200],
  ['12 345', 12345],
  ['1,234,567', 1234567],
  [' 7 ', 7],
  ['+7', null],
  ['1,20', null],
  ['1.5', null],
  ['1,2000', null],
  ['', null],
])('reads "%s" as a count', (text, count) => {
  expect(parseCount(text)).toBe(count);
});

it('writes lengths as precisely as they matter', () => {
  expect(formatLength(164.25, 'cm')).toBe('16.4 cm');
  expect(formatLength(5.16, 'cm', 1)).toBe('0.52 cm');
  expect(formatLength(-0.01, 'mm')).toBe('0 mm');
});
