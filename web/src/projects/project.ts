import type { Design } from '@spiral-crochet/core';
import type { Material, SetGauge } from './material.ts';

/** What the user makes. It is undone, saved and exported as one. */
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

export interface Project extends ProjectContent {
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

export function newProject(content: ProjectContent): Project {
  // `crypto.randomUUID` is missing where the page comes over plain HTTP.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return { ...content, id, editedAt: Date.now(), deletedAt: null };
}

export const renamed = <T extends ProjectContent>(content: T, name: string): T => ({
  ...content,
  design: { ...content.design, name: name.trim() || 'Untitled' },
});
