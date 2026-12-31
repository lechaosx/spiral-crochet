import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { addressOf } from './address.ts';
import { Editor } from './editor/Editor.tsx';
import { Pen } from './editor/Pen.tsx';
import type { Project } from './projects/project.ts';
import type { ProjectStorage } from './projects/storage.ts';
import { Start } from './start/Start.tsx';
import { downloadProject } from './ui/download.ts';
import { Guard } from './ui/Guard.tsx';
import { leaveField } from './ui/leave-field.ts';

const listenToHash = (listener: () => void) => {
  const follow = () => {
    // What was typed has to be saved before the editor is gone.
    leaveField();
    listener();
  };
  window.addEventListener('hashchange', follow);
  return () => window.removeEventListener('hashchange', follow);
};

/** The address names the open project, so that a reload and the back button work as expected. */
const useAddress = () => useSyncExternalStore(listenToHash, () => location.hash);

export function App({ storage }: { readonly storage: ProjectStorage }) {
  const address = useAddress();
  if (address === '#/new') {
    return (
      <Pen
        storage={storage}
        // Going back from the object leads to all objects, and not into an empty drawing.
        onDone={({ id }) => location.replace(addressOf(id, true))}
      />
    );
  }
  const [, id, isDrawing] = /^#\/object\/([^/]+)(\/drawing)?$/.exec(address) ?? [];
  if (id === undefined) return <StartPage storage={storage} />;
  return <Opened key={id} {...{ id, storage }} startsDrawing={isDrawing !== undefined} />;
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
        location.hash = addressOf(id, false);
      }}
    />
  );
}

interface OpenedProps {
  readonly id: string;
  readonly storage: ProjectStorage;
  readonly startsDrawing: boolean;
}

function Opened({ id, storage, startsDrawing }: OpenedProps) {
  const [project, setProject] = useState<Project | null | undefined>(null);
  useEffect(() => {
    void storage.load(id).then(setProject);
  }, [id, storage]);
  if (project === null) return null;
  if (project === undefined) {
    return (
      <main className="message">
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
      <Editor {...{ project, storage, startsDrawing }} />
    </Guard>
  );
}

function Undrawable({ project, storage }: { project: Project; storage: ProjectStorage }) {
  return (
    <main className="message">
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
