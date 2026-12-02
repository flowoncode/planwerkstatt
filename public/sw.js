/*
 * Service Worker: macht die App offline nutzbar.
 * - Die App-Hülle wird bei der Installation vollständig vorgeladen.
 * - Dateien mit Hash im Namen (assets/) kommen immer aus dem Cache.
 * - index.html wird zuerst aus dem Netz geholt, damit neue Versionen ankommen; offline aus dem Cache.
 * VERSION und PRECACHE trägt der Build ein (siehe vite.config.ts).
 */
const VERSION = '__SW_VERSION__';
const PRECACHE = ['./'];
const CACHE = `rechnungen-${VERSION}`;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('rechnungen-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// Die neue Version übernimmt erst, wenn in der App auf „Neu laden“ geklickt wurde.
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put('./', response.clone());
    return response;
  } catch {
    return (await cache.match('./')) ?? Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isPage = request.mode === 'navigate' || url.pathname.endsWith('/index.html');
  event.respondWith(isPage ? networkFirst(request) : cacheFirst(request));
});
