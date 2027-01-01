/**
 * What is being edited: a point of the side, or the section between a point and the next. A part of the
 * object is a section with the point at its end. The first point is where the first part begins.
 */
export type Selection =
  | { readonly kind: 'point'; readonly index: number }
  | { readonly kind: 'section'; readonly index: number };

/** What is opened about the whole object. `parts` is the list of them, where that is not in view anyway. */
export type Opened = 'parts' | 'yarn' | 'increases';

/** What the panel beside the object is about. Null is the whole object. */
export type Topic = Selection | { readonly kind: Opened } | null;

export const selectionIn = (topic: Topic): Selection | null =>
  topic?.kind === 'point' || topic?.kind === 'section' ? topic : null;

/** Index of the part that is chosen, -1 for where the first one begins and null if it is neither. */
export function partIn(topic: Topic): number | null {
  const selection = selectionIn(topic);
  if (selection === null) return null;
  return selection.kind === 'section' ? selection.index : selection.index - 1;
}

export const isSelected = (selection: Selection | null, kind: Selection['kind'], index: number) =>
  selection?.kind === kind && selection.index === index;
