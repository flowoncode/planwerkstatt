import { render } from 'preact';
import { flush, getState, init } from './storage/store';
import { App } from './ui/App';
import { flushPendingEdits } from './ui/autosave';
import { registerServiceWorker } from './ui/serviceWorker';
import { showSplash } from './ui/splash';
import './ui/styles.css';

// Schutz vor Datenverlust: offene Eingaben übernehmen und Schreibvorgänge abschließen.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushPendingEdits();
});
window.addEventListener('pagehide', () => {
  flushPendingEdits();
  void flush();
});
window.addEventListener('beforeunload', (e) => {
  flushPendingEdits();
  const { status } = getState().save;
  if (status === 'pending' || status === 'saving') e.preventDefault();
});

showSplash();
render(<App />, document.getElementById('app')!);
void init();
if (import.meta.env.PROD) registerServiceWorker();
