import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { addressOf } from './address.ts';
import { Editor } from './editor/Editor.tsx';
import { Pen } from './editor/Pen.tsx';
import type { Project } from './projects/project.ts';
import type { Listed, ProjectStorage } from './projects/storage.ts';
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
  if (address === '#/new/drawing') {
    return (
      <Pen
        storage={storage}
        // Going back from the object leads to the other ways to begin, and not into an empty drawing.
        onDone={({ id }) => location.replace(addressOf(id, true))}
      />
    );
  }
  const [, id, isDrawing] = /^#\/object\/([^/]+)(\/drawing)?$/.exec(address) ?? [];
  if (id === undefined) return <StartPage storage={storage} isNew={address === '#/new'} />;
  return <Opened key={id} {...{ id, storage }} startsDrawing={isDrawing !== undefined} />;
}

interface StartPageProps {
  readonly storage: ProjectStorage;
  readonly isNew: boolean;
}

function StartPage({ storage, isNew }: StartPageProps) {
  const [listed, setListed] = useState<Listed | null>(null);
  const refresh = useCallback(async () => setListed(await storage.list()), [storage]);
  useEffect(() => {
    void refresh();
    return storage.onChange(refresh);
  }, [refresh, storage]);
  if (listed === null) return null;
  return (
    <Start
      key={`${isNew}`}
      {...listed}
      storage={storage}
      isNew={isNew}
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
  const [project, setProject] = useState<Project | 'outdated' | 'missing' | null>(null);
  useEffect(() => {
    const open = async () => {
      const found = await storage.load(id);
      if (found !== undefined) return found;
      const { outdated } = await storage.list();
      return outdated.some((one) => one.id === id) ? 'outdated' : 'missing';
    };
    void open().then(setProject);
  }, [id, storage]);
  if (project === null) return null;
  if (project === 'outdated' || project === 'missing') {
    return (
      <main className="message">
        {project === 'outdated' ? (
          <h1>This object is from an earlier version of the app and cannot be opened</h1>
        ) : (
          <>
            <h1>This object is not here</h1>
            <p>It was deleted, or is in another browser. A copy saved there brings it over.</p>
          </>
        )}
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
      <p>A fault in the app. What was saved is still there.</p>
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
