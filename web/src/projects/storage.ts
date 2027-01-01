import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { type Project, VERSION } from './project.ts';

interface Saved extends Project {
  readonly version: number;
}

/** What an earlier version of the app has saved, as far as it is still read. */
interface Earlier {
  readonly id: string;
  readonly version?: number;
  /** Not there in the records of what was crocheted of an object, by the key `${id}/work`. */
  readonly design?: { readonly name: string };
}

interface Schema extends DBSchema {
  projects: { key: string; value: Saved | Earlier };
}

const isCurrent = (one: Saved | Earlier): one is Saved => one.version === VERSION;

export interface Listed {
  readonly projects: readonly Project[];
  /** Objects that an earlier version of the app has saved, which can only be deleted. */
  readonly outdated: readonly { readonly id: string; readonly name: string }[];
}

/**
 * Projects in this browser, shared by all windows of the app. What the browser fails to save is kept
 * for as long as the page is open, and closing it has to be confirmed.
 */
export interface ProjectStorage {
  readonly list: () => Promise<Listed>;
  readonly load: (id: string) => Promise<Project | undefined>;
  readonly save: (project: Project) => Promise<void>;
  readonly erase: (id: string) => Promise<void>;
  /** Whether a project, as it is now, would be lost with the page. */
  readonly isUnsaved: (id: string) => boolean;
  /** Calls back when another window has changed a project or one was not saved. Returns how to stop. */
  readonly onChange: (listener: (id: string) => void) => () => void;
}

/**
 * Opens the storage. `onNewer` is called once a newer version of the app stores the projects in a
 * way that this one does not know, after which nothing can be saved any more.
 */
export async function openStorage(onNewer: () => void): Promise<ProjectStorage> {
  const database: IDBPDatabase<Schema> = await openDB<Schema>('spiral-crochet', VERSION, {
    upgrade: (db, before) => {
      if (before === 0) db.createObjectStore('projects', { keyPath: 'id' });
    },
    blocking: () => {
      // The newer version waits for this.
      database.close();
      onNewer();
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
      const projects = [...unsaved.values()];
      const outdated: Listed['outdated'][number][] = [];
      for (const one of await database.getAll('projects')) {
        // Without a design there is nothing to show.
        if (!one.design) continue;
        if (!isCurrent(one)) outdated.push({ id: one.id, name: one.design.name });
        else if (!unsaved.has(one.id)) projects.push(one);
      }
      return { projects, outdated };
    },
    load: async (id) => {
      const kept = unsaved.get(id);
      if (kept) return kept;
      const saved = await database.get('projects', id);
      return saved?.design && isCurrent(saved) ? saved : undefined;
    },
    save: async (project) => {
      try {
        // Committed at once, so that closing the page right after a tap does not lose it.
        const saving = database.transaction('projects', 'readwrite');
        const saved = saving.store.put({ ...project, version: VERSION });
        saving.commit();
        await Promise.all([saved, saving.done]);
      } catch (error) {
        unsaved.set(project.id, project);
        tell(project.id);
        throw error;
      }
      unsaved.delete(project.id);
      channel.postMessage(project.id);
    },
    erase: async (id) => {
      await database.delete('projects', IDBKeyRange.bound(id, `${id}/work`));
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
