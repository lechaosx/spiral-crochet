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
    <p>
      Spiral Crochet has been updated in another window. Your objects are safe, and this page shows
      them again once it is loaded anew.
    </p>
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
            This browser does not let the page keep anything, so your work would be lost. Allow
            storage for this page or leave private browsing, and reload.
          </p>
        </main>
      ),
    ),
);
