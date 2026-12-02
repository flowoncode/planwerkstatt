/** Registrierung des Service Workers und Hinweis auf eine neue Version. */
let waiting: ServiceWorker | null = null;
const listeners = new Set<() => void>();

export const updateAvailable = (): boolean => waiting !== null;

export function subscribeUpdate(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function setWaiting(worker: ServiceWorker | null): void {
  waiting = worker;
  listeners.forEach((fn) => fn());
}

/** Vom Hinweis aufgerufen: neue Version aktivieren; die Seite lädt danach neu. */
export function applyUpdate(): void {
  waiting?.postMessage('skipWaiting');
}

export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let reloading = false;
  sw.addEventListener('controllerchange', () => {
    // Nur neu laden, wenn eine neue Version eine alte ablöst (nicht bei der Erstinstallation).
    if (!waiting || reloading) return;
    reloading = true;
    location.reload();
  });
  window.addEventListener('load', () => {
    sw.register('./sw.js')
      .then((reg) => {
        if (reg.waiting && sw.controller) setWaiting(reg.waiting);
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          installing?.addEventListener('statechange', () => {
            if (installing.state === 'installed' && sw.controller) setWaiting(installing);
          });
        });
      })
      .catch((e) => console.warn('Service Worker nicht registriert', e));
  });
}
