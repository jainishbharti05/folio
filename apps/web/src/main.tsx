import '@fontsource-variable/hanken-grotesk';
import '@fontsource-variable/literata/opsz.css';
import '@folio/document/styles/tokens.css';
import './design/base.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { applyTheme, readTheme } from './design/theme';
import { keepAppOnDevice } from './update/app-version';

applyTheme(readTheme());

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no element with the id "root".');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// If this fails, the app works as long as there is a connection, and the next start tries again.
keepAppOnDevice().catch(() => undefined);
