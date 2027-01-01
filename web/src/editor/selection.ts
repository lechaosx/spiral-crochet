import { partNames } from '@spiral-crochet/core';
import type { Shape } from '../shape/nodes.ts';

/**
 * What is being edited: a point of the side, or the section between a point and the next, which is a
 * part of the object. The first point is where the first part begins.
 */
export type Selection =
  | { readonly kind: 'point'; readonly index: number }
  | { readonly kind: 'section'; readonly index: number };

/** What is opened about the whole object. `parts` is the list of them, where that is not in view anyway. */
export type Opened = 'parts' | 'yarn';

/** What the panel beside the object is about. Null is the whole object. */
export type Topic = Selection | { readonly kind: Opened } | null;

export const selectionIn = (topic: Topic): Selection | null =>
  topic?.kind === 'point' || topic?.kind === 'section' ? topic : null;

/** A part and the point at its end stand for each other where only one of the two can be chosen. */
export const asPart = (topic: Topic): Topic =>
  topic?.kind === 'point' ? { kind: 'section', index: Math.max(0, topic.index - 1) } : topic;
export const asPoint = (topic: Topic): Topic =>
  topic?.kind === 'section' ? { kind: 'point', index: topic.index + 1 } : topic;

/** What a point is called: what it lies between. */
export function nameOfPoint(shape: Shape, index: number): string {
  const names = partNames(shape);
  if (index === 0) return 'Start';
  return index === names.length ? 'End' : `${names[index - 1]} to ${names[index]}`;
}

export const isSelected = (selection: Selection | null, kind: Selection['kind'], index: number) =>
  selection?.kind === kind && selection.index === index;

/** Whether a point belongs to what is crocheted. */
export const isPointLocked = (index: number, begun: number) => begun > 0 && index <= begun;
