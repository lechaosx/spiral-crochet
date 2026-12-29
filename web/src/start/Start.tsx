import { Copy, Download, FolderOpen, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { readProjectFile } from '../projects/file.ts';
import { newProject, type Project, type ProjectContent, renamed } from '../projects/project.ts';
import { STARTING_SHAPES } from '../projects/starting-shapes.ts';
import type { ProjectStorage } from '../projects/storage.ts';
import { downloadProject } from '../ui/download.ts';
import { Thumbnail } from '../ui/Thumbnail.tsx';
import { SpiralChart } from './SpiralChart.tsx';

interface StartProps {
  readonly projects: readonly Project[];
  readonly storage: ProjectStorage;
  readonly onOpen: (id: string) => void;
  /** Calls for the list to be read again. */
  readonly onChanged: () => void;
}

export function Start({ projects, storage, onOpen, onChanged }: StartProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const [justDeleted, setJustDeleted] = useState<Project | null>(null);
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
  const create = (content: ProjectContent, then: (id: string) => void) =>
    attempt(async () => {
      const project = newProject(content);
      await storage.save(project);
      then(project.id);
    });
  const openFile = async (file: File) => {
    const read = readProjectFile(await file.text());
    setProblem(read.ok ? null : `${file.name} could not be opened. ${read.reason}`);
    if (read.ok) await create(read.content, onOpen);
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

  return (
    <main className="start">
      <header>
        <SpiralChart />
        <h1>Spiral Crochet</h1>
        <p>
          Draw an object by its size and shape, turn it around, and get the stitches for it in one
          continuous spiral.
        </p>
        <button type="button" className="open-file" onClick={() => picker.current?.click()}>
          <FolderOpen aria-hidden="true" />
          Open a project file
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
      </header>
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
      {kept.length > 0 && (
        <section aria-labelledby="yours">
          <h2 id="yours">Your objects</h2>
          <ul className="cards">
            {kept.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                isUnsaved={storage.isUnsaved(project.id)}
                onRename={(name) =>
                  attempt(() => storage.save({ ...renamed(project, name), editedAt: Date.now() }))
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
        </section>
      )}
      <section aria-labelledby="new">
        <h2 id="new">Start something new</h2>
        <ul className="cards shelf">
          {STARTING_SHAPES.map(({ id, hint, content }) => (
            <li key={id}>
              <button type="button" className="card" onClick={() => create(content, onOpen)}>
                <Thumbnail {...content} />
                <strong>{content.design.name}</strong>
                <span className="hint">{hint}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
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
                  className="danger"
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
    </main>
  );
}

function explainFailure(error: unknown): string {
  const isFull = error instanceof DOMException && error.name === 'QuotaExceededError';
  const reason = isFull
    ? 'its storage is full'
    : `it reports “${error instanceof Error ? error.message : error}”`;
  return `The browser could not save that: ${reason}. The change lasts only while this page is open. Export the object to keep it.`;
}

interface ProjectCardProps {
  readonly project: Project;
  readonly isUnsaved: boolean;
  readonly onRename: (name: string) => void;
  readonly onDuplicate: () => void;
  readonly onDelete: () => void;
}

const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function ProjectCard(props: ProjectCardProps) {
  const { project, isUnsaved, onRename, onDuplicate, onDelete } = props;
  const { id, design, editedAt } = project;
  const [name, setName] = useState<string | null>(null);
  const finish = () => {
    if (name !== null && name !== design.name) onRename(name);
    setName(null);
  };
  const action = (label: string, icon: ReactNode, onClick: () => void) => (
    <button type="button" className="icon" title={label} onClick={onClick}>
      {icon}
      <span className="visually-hidden">
        {label} {design.name}
      </span>
    </button>
  );
  return (
    <li>
      {name === null ? (
        <a className="card" href={`#/object/${id}`}>
          <Thumbnail {...project} />
          <strong>{design.name}</strong>
          <span className={isUnsaved ? 'error' : 'hint'}>
            {isUnsaved ? 'Not saved in this browser' : DATE.format(editedAt)}
          </span>
        </a>
      ) : (
        <div className="card">
          <Thumbnail {...project} />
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
      <div className="card-actions">
        {action('Rename', <Pencil aria-hidden="true" />, () => setName(design.name))}
        {action('Duplicate', <Copy aria-hidden="true" />, onDuplicate)}
        {action('Export', <Download aria-hidden="true" />, () => downloadProject(project))}
        {action('Delete', <Trash2 aria-hidden="true" />, onDelete)}
      </div>
    </li>
  );
}
