/** What is being edited: a point of the side, or the section between a point and the next. */
export type Selection =
  | { readonly kind: 'point'; readonly index: number }
  | { readonly kind: 'section'; readonly index: number };

export const isSelected = (selection: Selection | null, kind: Selection['kind'], index: number) =>
  selection?.kind === kind && selection.index === index;
