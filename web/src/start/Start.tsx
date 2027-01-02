import { ArrowLeft, FolderOpen, Plus, Trash2 } from 'lucide-react';
import { type MouseEvent, useEffect, useRef, useState } from 'react';
import { readProjectFile } from '../projects/file.ts';
import { newProject, type Project, type ProjectContent, renamed } from '../projects/project.ts';
import type { Listed, ProjectStorage } from '../projects/storage.ts';
import type { Work } from '../projects/work.ts';
import { Guard } from '../ui/Guard.tsx';
import { Mark } from '../ui/Mark.tsx';
import { Settings } from '../ui/Settings.tsx';
import { Ground } from './Ground.tsx';
import { BringBack, ItemRow, LargeItem } from './Item.tsx';
import { NewObject } from './NewObject.tsx';

interface StartProps extends Listed {
  readonly storage: ProjectStorage;
  /** The ways to begin are asked for, whatever there is already. */
  readonly isNew: boolean;
  readonly onOpen: (id: string) => void;
  /** Calls for the list to be read again. */
  readonly onChanged: () => void;
}

export function Start({ projects, outdated, storage, isNew, onOpen, onChanged }: StartProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const broughtBack = useRef<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const shown = useOrder(projects);
  const binned = projects
    .filter((project) => !shown.includes(project))
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
  const isBeginning = isNew || shown.length === 0;
  const canGoBack = isNew && shown.length > 0;
  const hasPanel = !canGoBack && (shown.length > 0 || outdated.length > 0 || binned.length > 0);

  useEffect(() => {
    document.title = canGoBack ? 'New object – Spiral Crochet' : 'Spiral Crochet';
  }, [canGoBack]);

  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
      setProblem(null);
    } catch (error) {
      setProblem(explainFailure(error));
    }
    onChanged();
  };
  const begin = async (content: ProjectContent, work: Work | null = null) => {
    const project = newProject(content, work);
    // One that is not saved is kept while the page is open, and says so once it is opened.
    await storage.save(project).catch(() => {});
    onOpen(project.id);
  };
  const openFile = async (file: File) => {
    const read = readProjectFile(await file.text());
    setProblem(read.ok ? null : `${file.name} could not be opened. ${read.reason}`);
    if (read.ok) await begin(read.content, read.work);
  };
  const restore = (project: Project) =>
    attempt(() => storage.save({ ...project, deletedAt: null }));
  const erase = (id: string) => attempt(() => storage.erase(id));
  const itemOf = (project: Project) => ({
    project,
    isUnsaved: storage.isUnsaved(project.id),
    isBroughtBack: broughtBack.current === project.id,
    onRename: (name: string) => attempt(() => storage.save(renamed(project, name))),
    onDuplicate: () =>
      attempt(() => {
        const copy = newProject(renamed(project, `${project.design.name} copy`));
        // It follows what it was made of.
        return storage.save({ ...copy, editedAt: project.editedAt - 1 });
      }),
    onDelete: () => attempt(() => storage.save({ ...project, deletedAt: Date.now() })),
    onRestore: () => restore(project),
  });
  const [large, ...others] = shown;

  return (
    <div className="editor start" data-ground={isBeginning ? 'shapes' : 'object'}>
      <header className="top">
        {canGoBack ? (
          <a className="button icon quiet" href="#/" title="All objects">
            <ArrowLeft aria-hidden="true" />
            <span className="visually-hidden">All objects</span>
          </a>
        ) : (
          <Mark />
        )}
        <h1>{canGoBack ? 'New object' : 'Spiral Crochet'}</h1>
        <button type="button" className="quiet open-file" onClick={() => picker.current?.click()}>
          <FolderOpen aria-hidden="true" />
          <span>Open a file</span>
        </button>
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          aria-label="Project file"
          hidden
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            // Choosing the same file again has to count as a change.
            event.target.value = '';
            if (file) void openFile(file);
          }}
        />
        <Settings />
        {problem && (
          <p className="problem error" role="alert">
            {problem}
          </p>
        )}
      </header>
      <main className="middle mat">
        {isBeginning ? (
          <NewObject onBegin={begin} />
        ) : (
          <Guard key={large.id} fallback={null}>
            <Ground project={large} />
          </Guard>
        )}
      </main>
      {hasPanel && (
        <aside className="right" aria-label="Your objects" {...onlyFirstClick}>
          {large && <LargeItem key={large.id} {...itemOf(large)} />}
          {others.length > 0 && (
            <ul className="objects" aria-label="Other objects">
              {others.map((project) => (
                <ItemRow key={project.id} {...itemOf(project)} />
              ))}
            </ul>
          )}
          {large && (
            <a className="button quiet new" href="#/new">
              <Plus aria-hidden="true" />
              New object
            </a>
          )}
          {outdated.length > 0 && (
            <div className="bin">
              <p>From an earlier version of the app, and cannot be opened:</p>
              <ul>
                {outdated.map(({ id, name }) => (
                  <li key={id}>
                    <span>{name}</span>
                    <EraseButton name={name} onClick={() => erase(id)} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {binned.length > 0 && (
            <details className="bin">
              <summary>Deleted objects ({binned.length})</summary>
              <ul>
                {binned.map((project) => (
                  <li key={project.id}>
                    <span>{project.design.name}</span>
                    <BringBack
                      name={project.design.name}
                      onClick={() => {
                        broughtBack.current = project.id;
                        restore(project);
                      }}
                    />
                    <EraseButton name={project.design.name} onClick={() => erase(project.id)} />
                  </li>
                ))}
              </ul>
            </details>
          )}
        </aside>
      )}
    </div>
  );
}

/**
 * The objects by when they were worked on last, as it was when the page was opened. Nothing that
 * happens since moves them, and one that is deleted keeps its place.
 */
function useOrder(projects: readonly Project[]): readonly Project[] {
  const [times, setTimes] = useState<ReadonlyMap<string, number>>(new Map());
  const added = projects.filter(({ id, deletedAt }) => deletedAt === null && !times.has(id));
  if (added.length > 0) {
    // What comes later comes below the first one, which stays the one to go on with.
    const latest = times.size === 0 ? Number.POSITIVE_INFINITY : Math.max(...times.values()) - 1;
    const more = added.map(({ id, editedAt }) => [id, Math.min(editedAt, latest)] as const);
    setTimes(new Map([...times, ...more]));
  }
  return projects
    .filter(({ id }) => times.has(id))
    .sort((a, b) => (times.get(b.id) ?? 0) - (times.get(a.id) ?? 0));
}

/** What a click opens or takes away can leave something else for the second one of a double click. */
const onlyFirstClick = {
  onMouseDown: (event: MouseEvent) => {
    // It would take the focus from what the first one brought.
    if (event.detail > 1 && !(event.target instanceof HTMLInputElement)) event.preventDefault();
  },
  onClickCapture: (event: MouseEvent) => {
    if (event.detail < 2) return;
    event.preventDefault();
    event.stopPropagation();
  },
};

const EraseButton = ({ name, onClick }: { name: string; onClick: () => void }) => (
  <button type="button" onClick={onClick}>
    <Trash2 aria-hidden="true" />
    Delete for good
    <span className="visually-hidden"> {name}</span>
  </button>
);

function explainFailure(error: unknown): string {
  const isFull = error instanceof DOMException && error.name === 'QuotaExceededError';
  const reason = isFull
    ? 'its storage is full'
    : `it reports “${error instanceof Error ? error.message : error}”`;
  return `The browser could not save that: ${reason}. It is undone once this page is closed.`;
}
