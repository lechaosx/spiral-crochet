import { parseDesign } from '@spiral-crochet/core';
import { type DBSchema, type IDBPDatabase, openDB } from 'idb';
import { withUnknownMaterial } from './material.ts';
import type { Project, ProjectContent } from './project.ts';
import type { Work } from './work.ts';

type Designed = Omit<Project, 'work'>;

/**
 * What is crocheted of a project. It is a record of its own, because the versions of the app that
 * know nothing of it store all else anew, and do not touch records without a design.
 */
interface Crocheted {
  readonly id: `${string}/work`;
  readonly work: Work;
}

interface Schema extends DBSchema {
  projects: { key: string; value: Designed | Crocheted };
}

const workOf = (id: string): Crocheted['id'] => `${id}/work`;

const isCrocheted = (record: Designed | Crocheted): record is Crocheted =>
  'work' in record && record.id.endsWith('/work');

/** Projects are stored as they were saved, by whichever version of the app that was. */
function upToDate(project: Designed, work: Work | null): Project {
  const plans = work?.plans.map((plan) => ({ ...plan, content: contentUpToDate(plan.content) }));
  return { ...contentUpToDate(project), work: work && plans ? { ...work, plans } : null };
}

function contentUpToDate<T extends ProjectContent>(content: T): T {
  const parsed = parseDesign(content.design);
  // A damaged object is still listed, to be exported or deleted.
  if (!parsed.ok) return content;
  const { design } = parsed;
  if (content.material) return { ...content, design };
  return { ...content, ...withUnknownMaterial({ design, startsAt: content.startsAt }) };
}

/**
 * Goes up when anything is added that this version would drop from what it saves. Windows that are
 * still open with an older one then let go of the projects.
 */
const VERSION = 1;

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

/**
 * Opens the storage. `onNewer` is called once a newer version of the app stores the projects in a
 * way that this one does not know, after which nothing can be saved any more.
 */
export async function openStorage(onNewer: () => void): Promise<ProjectStorage> {
  const database: IDBPDatabase<Schema> = await openDB<Schema>('spiral-crochet', VERSION, {
    upgrade: (db) => {
      db.createObjectStore('projects', { keyPath: 'id' });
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
      const saved = await database.getAll('projects');
      // Without a design there is nothing to show.
      const works = new Map(saved.filter(isCrocheted).map(({ id, work }) => [id, work]));
      const shown = saved.filter(
        (one): one is Designed => !isCrocheted(one) && Boolean(one.design) && !unsaved.has(one.id),
      );
      return [
        ...shown.map((one) => upToDate(one, works.get(workOf(one.id)) ?? null)),
        ...unsaved.values(),
      ];
    },
    load: async (id) => {
      const kept = unsaved.get(id);
      if (kept) return kept;
      const { store } = database.transaction('projects');
      const [saved, crocheted] = await Promise.all([store.get(id), store.get(workOf(id))]);
      if (!saved || isCrocheted(saved) || !saved.design) return undefined;
      return upToDate(saved, crocheted && isCrocheted(crocheted) ? crocheted.work : null);
    },
    save: async (project) => {
      try {
        // Committed at once, so that closing the page right after a tap does not lose it.
        const saving = database.transaction('projects', 'readwrite');
        const { work, ...designed } = project;
        const records = work ? [designed, { id: workOf(project.id), work }] : [designed];
        const saved = records.map((record) => saving.store.put(record));
        saving.commit();
        await Promise.all([...saved, saving.done]);
      } catch (error) {
        unsaved.set(project.id, project);
        tell(project.id);
        throw error;
      }
      unsaved.delete(project.id);
      channel.postMessage(project.id);
    },
    erase: async (id) => {
      await database.delete('projects', IDBKeyRange.bound(id, workOf(id)));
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
