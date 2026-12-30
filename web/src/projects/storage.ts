import { parseDesign } from '@spiral-crochet/core';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { withUnknownMaterial } from './material.ts';
import type { Project } from './project.ts';

interface Schema extends DBSchema {
  projects: { key: string; value: Project };
}

/** Projects are stored as they were saved, by whichever version of the app that was. */
function upToDate(project: Project): Project {
  const parsed = parseDesign(project.design);
  // A damaged object is still listed, to be exported or deleted.
  if (!parsed.ok) return project;
  const { design } = parsed;
  if (project.material) return { ...project, design };
  return { ...project, ...withUnknownMaterial({ design, startsAt: project.startsAt }) };
}

/**
 * Projects in this browser, shared by all windows of the app. What the browser fails to save is kept
 * for as long as the page is open, and closing it has to be confirmed.
 */
export interface ProjectStorage {
  readonly list: () => Promise<Project[]>;
  readonly load: (id: string) => Promise<Project | undefined>;
  readonly save: (project: Project) => Promise<void>;
  readonly erase: (id: string) => Promise<void>;
  /** Whether a project, as it is now, would be lost with the page. */
  readonly isUnsaved: (id: string) => boolean;
  /** Calls back when another window has changed a project or one was not saved. Returns how to stop. */
  readonly onChange: (listener: (id: string) => void) => () => void;
}

export async function openStorage(): Promise<ProjectStorage> {
  const database: IDBPDatabase<Schema> = await openDB<Schema>('spiral-crochet', 1, {
    upgrade: (db) => {
      db.createObjectStore('projects', { keyPath: 'id' });
    },
  });
  const unsaved = new Map<string, Project>();
  window.addEventListener('beforeunload', (event) => {
    if (unsaved.size > 0) event.preventDefault();
  });
  const listeners = new Set<(id: string) => void>();
  const tell = (id: string) => {
    for (const listener of listeners) listener(id);
  };
  const channel = new BroadcastChannel('spiral-crochet-projects');
  channel.addEventListener('message', ({ data }: MessageEvent<string>) => tell(data));
  return {
    list: async () => {
      const saved = await database.getAll('projects');
      // Without a design there is nothing to show.
      const shown = saved.filter(({ id, design }) => design && !unsaved.has(id));
      return [...shown.map(upToDate), ...unsaved.values()];
    },
    load: async (id) => {
      const saved = unsaved.get(id) ?? (await database.get('projects', id));
      return saved?.design && upToDate(saved);
    },
    save: async (project) => {
      try {
        await database.put('projects', project);
      } catch (error) {
        unsaved.set(project.id, project);
        tell(project.id);
        throw error;
      }
      unsaved.delete(project.id);
      channel.postMessage(project.id);
    },
    erase: async (id) => {
      await database.delete('projects', id);
      unsaved.delete(id);
      channel.postMessage(id);
    },
    isUnsaved: (id) => unsaved.has(id),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
