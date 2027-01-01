import type { Size } from '../shape/view.ts';
import { TAG_WIDTH } from './SizeTags.tsx';

/** What the sizes, the buttons and the numbers of the grid take of a drawing, in pixels. */
export function roomOnSheet({ width }: Size) {
  /** How far a sheet is from narrow to wide, so that the object grows steadily with it. */
  const share = Math.min(1, Math.max(0, (width - 560) / 80));
  const between = (narrow: number, wide: number) => narrow + share * (wide - narrow);
  // Buttons and sizes are larger for fingers.
  const isTouched = window.matchMedia('(pointer: coarse), (width < 760px)').matches;
  const bar = isTouched ? 52 : 44;
  const tagHeight = isTouched ? 30 : 23;
  return {
    margins: { top: bar + between(44, 52), sides: between(78, 118), bottom: 58 },
    /** Between the object and the columns of its sizes */
    gap: between(14, 40),
    tagHeight,
    /** The topmost place for a size, below what is said of them all */
    firstLevel: bar + 32 + tagHeight / 2,
  };
}

/** Where the two columns of sizes begin, beside an object that reaches from one place to another. */
export function columnsBeside(first: number, last: number, size: Size, gap: number) {
  const within = (x: number) => Math.min(size.width - TAG_WIDTH - 6, Math.max(16, x));
  return {
    left: within(Math.min(first - gap - 26, size.width / 2 - 90) - TAG_WIDTH),
    right: within(Math.max(last + gap, size.width / 2 + 60)),
  };
}
