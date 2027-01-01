import '@fontsource-variable/sofia-sans/wght.css';
import '@fontsource-variable/sofia-sans-extra-condensed/wght.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/frame.css';
import './styles/mat.css';
import './styles/panels.css';
import './styles/crochet.css';
import './styles/start.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { keepOffline } from './offline.ts';
import { openStorage } from './projects/storage.ts';

if (import.meta.env.PROD) keepOffline();

const root = document.getElementById('root');
if (root === null) throw new Error('The page has no root element');

const show = createRoot(root);

const Outdated = () => (
  <main className="message">
    <h1>A newer version</h1>
    <p>It is open in another window. Reload this one to go on.</p>
    <button type="button" onClick={() => location.reload()}>
      Reload
    </button>
  </main>
);

openStorage(() => show.render(<Outdated />)).then(
  (storage) =>
    show.render(
      <StrictMode>
        <App storage={storage} />
      </StrictMode>,
    ),
  (error: unknown) =>
    show.render(
      error instanceof DOMException && error.name === 'VersionError' ? (
        <Outdated />
      ) : (
        <main className="message">
          <h1>Spiral Crochet needs storage</h1>
          <p>
            This browser keeps nothing for the page. Allow storage or leave private browsing, and
            reload.
          </p>
        </main>
      ),
    ),
);
