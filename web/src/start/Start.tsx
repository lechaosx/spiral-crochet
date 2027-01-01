import {
  Copy,
  Download,
  Ellipsis,
  FolderOpen,
  Pencil,
  PencilRuler,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { howFar } from '../crochet/steps.ts';
import { readProjectFile } from '../projects/file.ts';
import { newProject, type Project, type ProjectContent, renamed } from '../projects/project.ts';
import { STARTING_SHAPES } from '../projects/starting-shapes.ts';
import type { Listed, ProjectStorage } from '../projects/storage.ts';
import { keepUnfinished } from '../projects/unfinished.ts';
import { followed, type Work } from '../projects/work.ts';
import { distanceMade } from '../shape/made.ts';
import type { Shape } from '../shape/nodes.ts';
import { sizesOf } from '../shape/view.ts';
import { downloadProject } from '../ui/download.ts';
import { Mark } from '../ui/Mark.tsx';
import { closePopup, Popup } from '../ui/Popup.tsx';
import { usePreferences } from '../ui/preferences.ts';
import { Settings } from '../ui/Settings.tsx';
import { Thumbnail } from '../ui/Thumbnail.tsx';
import { formatLength } from '../units.ts';

interface StartProps extends Listed {
  readonly storage: ProjectStorage;
  readonly onOpen: (id: string) => void;
  /** Calls for the list to be read again. */
  readonly onChanged: () => void;
}

export function Start({ projects, outdated, storage, onOpen, onChanged }: StartProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const [justDeleted, setJustDeleted] = useState<Project | null>(null);
  const [{ unit }] = usePreferences();
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = 'Spiral Crochet';
  }, []);

  const attempt = async (work: () => Promise<void>) => {
    try {
      await work();
      setProblem(null);
    } catch (error) {
      setProblem(explainFailure(error));
    }
    onChanged();
  };
  const create = (content: ProjectContent, then: (id: string) => void, work: Work | null = null) =>
    attempt(async () => {
      const project = newProject(content, work);
      await storage.save(project);
      then(project.id);
    });
  const openFile = async (file: File) => {
    const read = readProjectFile(await file.text());
    setProblem(read.ok ? null : `${file.name} could not be opened. ${read.reason}`);
    if (read.ok) await create(read.content, onOpen, read.work);
  };
  const restore = (project: Project) =>
    attempt(async () => {
      await storage.save({ ...project, deletedAt: null });
      setJustDeleted(null);
    });

  const kept = projects
    .filter(({ deletedAt }) => deletedAt === null)
    .sort((a, b) => b.editedAt - a.editedAt);
  const binned = projects
    .filter(({ deletedAt }) => deletedAt !== null)
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));

  const sizes = kept.flatMap(({ design }) => drawnSize(design.shape) ?? []);
  const tallest = Math.max(1, ...sizes.map(({ height }) => height));
  const widest = Math.max(1, ...sizes.map(({ width }) => width));

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only keeps the focus where it is
    <div
      className="start"
      onMouseDown={(event) => {
        // The second of two clicks on "Rename" would take the focus from the field that the first brought.
        if (event.detail > 1 && !(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
    >
      <header className="top">
        <Mark />
        <h1>Spiral Crochet</h1>
        <button type="button" className="open-file" onClick={() => picker.current?.click()}>
          <FolderOpen aria-hidden="true" />
          Open a file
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
      </header>
      <main>
        <section
          className="yours"
          aria-labelledby="yours"
          style={{ '--tallest': tallest, '--widest': widest } as React.CSSProperties}
        >
          <h2 id="yours">Your objects</h2>
          {problem && (
            <p className="banner error" role="alert">
              {problem}
            </p>
          )}
          <div role="status">
            {justDeleted && (
              <p className="banner">
                {justDeleted.design.name} is deleted.
                <button type="button" onClick={() => restore(justDeleted)}>
                  <RotateCcw aria-hidden="true" />
                  Bring it back
                </button>
              </p>
            )}
          </div>
          {kept.length > 0 ? (
            <>
              <p className="scale-bar">{unit === 'in' ? '4 in' : '10 cm'}</p>
              <ul className="objects">
                {kept.map((project) => (
                  <ProjectItem
                    key={project.id}
                    project={project}
                    isUnsaved={storage.isUnsaved(project.id)}
                    onRename={(name) =>
                      attempt(() =>
                        storage.save({ ...renamed(project, name), editedAt: Date.now() }),
                      )
                    }
                    onDuplicate={() =>
                      create(renamed(project, `${project.design.name} copy`), () => {})
                    }
                    onDelete={() =>
                      attempt(async () => {
                        await storage.save({ ...project, deletedAt: Date.now() });
                        setJustDeleted(project);
                      })
                    }
                  />
                ))}
              </ul>
            </>
          ) : (
            <p className="nothing">What you make stands here.</p>
          )}
          {outdated.length > 0 && (
            <div className="bin">
              <p>From an earlier version of the app, and cannot be opened:</p>
              <ul>
                {outdated.map(({ id, name }) => (
                  <li key={id}>
                    <span>{name}</span>
                    <button type="button" onClick={() => attempt(() => storage.erase(id))}>
                      <Trash2 aria-hidden="true" />
                      Delete for good
                      <span className="visually-hidden"> {name}</span>
                    </button>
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
                    <button type="button" onClick={() => restore(project)}>
                      <RotateCcw aria-hidden="true" />
                      Bring back
                      <span className="visually-hidden"> {project.design.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        attempt(async () => {
                          await storage.erase(project.id);
                          if (justDeleted?.id === project.id) setJustDeleted(null);
                        })
                      }
                    >
                      <Trash2 aria-hidden="true" />
                      Delete for good
                      <span className="visually-hidden"> {project.design.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
        <section className="new" aria-labelledby="new">
          <h2 id="new">Start something new</h2>
          {/* biome-ignore lint/a11y/useValidAnchor: it leads to a page, which going back leaves as it is */}
          <a className="button solid" href="#/new" onClick={() => keepUnfinished([])}>
            <PencilRuler aria-hidden="true" />
            New object
          </a>
          <p className="hint">Or begin with one of these:</p>
          <ul>
            {STARTING_SHAPES.map(({ id, content }) => {
              const { height, width } = sizesOf(content.design.shape);
              return (
                <li key={id}>
                  <button type="button" onClick={() => create(content, onOpen)}>
                    <Thumbnail {...content} />
                    <strong>{content.design.name}</strong>
                    <small>
                      {formatLength(height, unit)} high, {formatLength(width, unit)} wide
                    </small>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </main>
    </div>
  );
}

/** Null for a shape that cannot be drawn, which must not take the others off the page. */
function drawnSize(shape: Shape) {
  try {
    return sizesOf(shape);
  } catch {
    return null;
  }
}

function explainFailure(error: unknown): string {
  const isFull = error instanceof DOMException && error.name === 'QuotaExceededError';
  const reason = isFull
    ? 'its storage is full'
    : `it reports “${error instanceof Error ? error.message : error}”`;
  return `The browser could not save that: ${reason}. Export the object, or it is gone once this page is closed.`;
}

interface ProjectItemProps {
  readonly project: Project;
  readonly isUnsaved: boolean;
  readonly onRename: (name: string) => void;
  readonly onDuplicate: () => void;
  readonly onDelete: () => void;
}

const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** How far a project is in words, and along its side. A damaged one says nothing. */
function progressOf({ work }: Project): { readonly text: string; readonly made: number } {
  if (!work) return { text: 'Not begun yet', made: 0 };
  try {
    const { share, isDone } = howFar(work);
    return {
      // Only what is done is all of it.
      text: isDone ? 'Finished' : `Crocheting, ${Math.floor(100 * share)} %`,
      made: isDone
        ? Number.POSITIVE_INFINITY
        : distanceMade(followed(work).content.design.shape, share),
    };
  } catch {
    return { text: '', made: 0 };
  }
}

function ProjectItem(props: ProjectItemProps) {
  const { project, isUnsaved, onRename, onDuplicate, onDelete } = props;
  const { id, design, startsAt, editedAt } = project;
  const [name, setName] = useState<string | null>(null);
  const { text, made } = progressOf(project);
  const finish = () => {
    if (name !== null && name !== design.name) onRename(name);
    setName(null);
  };
  const action = (label: string, icon: ReactNode, act: () => void) => (
    <button
      type="button"
      className="quiet"
      onClick={({ currentTarget }) => {
        closePopup(currentTarget);
        act();
      }}
    >
      {icon}
      {label}
    </button>
  );
  const picture = <Thumbnail {...{ design, startsAt, made }} />;
  return (
    <li>
      {name === null ? (
        <a
          className="object"
          href={`#/object/${id}`}
          onClick={(event) => {
            // The menu lies over other objects, and the second of two clicks there meets one of them.
            if (event.detail > 1) event.preventDefault();
          }}
        >
          {picture}
          <strong>{design.name}</strong>
          <span className="how-far">{text}</span>
          <span className={isUnsaved ? 'error' : undefined}>
            {isUnsaved ? 'Not saved in this browser' : DATE.format(editedAt)}
          </span>
        </a>
      ) : (
        <div className="object">
          {picture}
          <input
            aria-label="New name"
            // biome-ignore lint/a11y/noAutofocus: it appears because the user asked to type here
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onFocus={(event) => event.target.select()}
            onBlur={finish}
            onKeyDown={(event) => {
              if (event.key === 'Enter') finish();
              if (event.key === 'Escape') setName(null);
            }}
          />
        </div>
      )}
      <div className="object-menu">
        <Popup
          label={`What to do with ${design.name}`}
          className="icon quiet"
          opener={
            <>
              <Ellipsis aria-hidden="true" />
              <span className="visually-hidden">Rename, copy, export or delete {design.name}</span>
            </>
          }
        >
          {action('Rename', <Pencil aria-hidden="true" />, () => setName(design.name))}
          {action('Duplicate', <Copy aria-hidden="true" />, onDuplicate)}
          {action('Export', <Download aria-hidden="true" />, () => downloadProject(project))}
          {action('Delete', <Trash2 aria-hidden="true" />, onDelete)}
        </Popup>
      </div>
    </li>
  );
}
