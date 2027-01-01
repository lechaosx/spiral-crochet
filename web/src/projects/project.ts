import type { Design } from '@spiral-crochet/core';
import type { Material, SetGauge } from './material.ts';
import type { Work } from './work.ts';

/**
 * Of what is saved, in files as in the browser. Goes up with every change that another version of the
 * app would drop or misread. What an earlier one has saved is not opened.
 */
export const VERSION = 8;

/** What the user designs. It is undone as one. */
export interface ProjectContent {
  /**
   * As it is drawn. Its name is that of the project. Core takes what `asWorked` makes of it, to work
   * out a pattern and just as much to go on from one, or the rest comes out mirrored.
   */
  readonly design: Design;
  /** Which end the work begins with, the way the finished object stands. */
  readonly startsAt: 'top' | 'bottom';
  readonly material: Material;
  /** The sizes that the user gave. The gauge of the design follows from them and the material. */
  readonly setGauges: readonly SetGauge[];
}

/** A design together with what is crocheted of it, which is saved and exported as one. */
export interface Creation extends ProjectContent {
  /** Null until it is begun. */
  readonly work: Work | null;
}

/** A creation as it is edited, with what undo and redo lead to. That stays in this browser. */
export interface Edited extends Creation {
  readonly past: readonly ProjectContent[];
  readonly future: readonly ProjectContent[];
}

export interface Project extends Edited {
  readonly id: string;
  /** Milliseconds since 1970. */
  readonly editedAt: number;
  /** Null unless it is in the bin. */
  readonly deletedAt: number | null;
}

export const contentOf = ({ design, startsAt, material, setGauges }: ProjectContent) => ({
  design,
  startsAt,
  material,
  setGauges,
});

export function newProject(content: ProjectContent, work: Work | null = null): Project {
  // `crypto.randomUUID` is missing where the page comes over plain HTTP.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return {
    ...contentOf(content),
    ...{ work, past: [], future: [] },
    ...{ id, editedAt: Date.now(), deletedAt: null },
  };
}

export const renamed = <T extends ProjectContent>(content: T, name: string): T => ({
  ...content,
  design: { ...content.design, name: name.trim() || 'Untitled' },
});
