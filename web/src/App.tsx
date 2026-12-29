import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';
import { Editor } from './editor/Editor.tsx';
import type { Project } from './projects/project.ts';
import type { ProjectStorage } from './projects/storage.ts';
import { Start } from './start/Start.tsx';
import { downloadProject } from './ui/download.ts';
import { Guard } from './ui/Guard.tsx';

const listenToHash = (listener: () => void) => {
  const follow = () => {
    // Leaving a field takes what was typed there, which has to be saved before the editor is gone.
    flushSync(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    listener();
  };
  window.addEventListener('hashchange', follow);
  return () => window.removeEventListener('hashchange', follow);
};

/** The address names the open project, so that a reload and the back button work as expected. */
const useOpenId = () => {
  const hash = useSyncExternalStore(listenToHash, () => location.hash);
  return /^#\/object\/(.+)$/.exec(hash)?.[1] ?? null;
};

export function App({ storage }: { readonly storage: ProjectStorage }) {
  const id = useOpenId();
  return id === null ? <StartPage storage={storage} /> : <Opened key={id} {...{ id, storage }} />;
}

function StartPage({ storage }: { readonly storage: ProjectStorage }) {
  const [projects, setProjects] = useState<readonly Project[] | null>(null);
  const refresh = useCallback(async () => setProjects(await storage.list()), [storage]);
  useEffect(() => {
    void refresh();
    return storage.onChange(refresh);
  }, [refresh, storage]);
  if (projects === null) return null;
  return (
    <Start
      projects={projects}
      storage={storage}
      onChanged={refresh}
      onOpen={(id) => {
        location.hash = `#/object/${id}`;
      }}
    />
  );
}

function Opened({ id, storage }: { readonly id: string; readonly storage: ProjectStorage }) {
  const [project, setProject] = useState<Project | null | undefined>(null);
  useEffect(() => {
    void storage.load(id).then(setProject);
  }, [id, storage]);
  if (project === null) return null;
  if (project === undefined) {
    return (
      <main className="start">
        <h1>This object is not here</h1>
        <p>It was deleted, or it is kept in another browser. A project file brings it over.</p>
        <a className="button" href="#/">
          All objects
        </a>
      </main>
    );
  }
  return (
    <Guard fallback={<Undrawable project={project} storage={storage} />}>
      <Editor project={project} storage={storage} />
    </Guard>
  );
}

function Undrawable({ project, storage }: { project: Project; storage: ProjectStorage }) {
  return (
    <main className="start">
      <h1>{project.design.name} cannot be shown</h1>
      <p>
        That is a fault in the app. What was saved is still there. A project file keeps it safe, and
        helps to find the fault.
      </p>
      <button
        type="button"
        onClick={async () => downloadProject((await storage.load(project.id)) ?? project)}
      >
        Export the project
      </button>
      <a className="button" href="#/">
        All objects
      </a>
    </main>
  );
}
