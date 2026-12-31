import type { PenPoint } from '../shape/pen.ts';

const KEY = 'spiral-crochet-pen';

/** What was being drawn with the pen before the page was reloaded. */
export function unfinishedPoints(): readonly PenPoint[] {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function keepUnfinished(points: readonly PenPoint[]) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(points));
  } catch {
    // Without storage they last until the page is left.
  }
}
