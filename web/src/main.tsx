import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import '@fontsource/caprasimo/latin.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/start.css';
import './styles/editor.css';
import './styles/object.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { openStorage } from './projects/storage.ts';

const root = document.getElementById('root');
if (root === null) throw new Error('The page has no root element');

const show = createRoot(root);
openStorage().then(
  (storage) =>
    show.render(
      <StrictMode>
        <App storage={storage} />
      </StrictMode>,
    ),
  () =>
    show.render(
      <main className="start">
        <h1>Spiral Crochet needs storage</h1>
        <p>
          This browser does not let the page keep anything, so your work would be lost. Allow
          storage for this page or leave private browsing, and reload.
        </p>
      </main>,
    ),
);
