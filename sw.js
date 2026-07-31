const CACHE = 'timetracker-offline-v8';
const MIGRATION_CACHE = 'timetracker-migration-v1';
const SNAPSHOT_URL = './__migration_snapshot__.json';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-32.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key !== CACHE && key !== MIGRATION_CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  const msg = event.data || {};

  if (msg.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (msg.type === 'SAVE_MIGRATION_SNAPSHOT' && msg.payload) {
    event.waitUntil(
      caches.open(MIGRATION_CACHE).then(cache =>
        cache.put(
          SNAPSHOT_URL,
          new Response(JSON.stringify(msg.payload), {
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store'
            }
          })
        )
      )
    );
  }

  if (msg.type === 'GET_MIGRATION_SNAPSHOT') {
    event.waitUntil((async () => {
      const cache = await caches.open(MIGRATION_CACHE);
      const response = await cache.match(SNAPSHOT_URL);
      let payload = null;
      try {
        if (response) payload = await response.json();
      } catch (_) {}
      if (event.ports && event.ports[0]) {
        event.ports[0].postMessage({ payload });
      }
    })());
  }
});

async function networkFirstNavigation(request) {
  const cache = await caches.open(CACHE);
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const response = await fetch(request, { signal: controller.signal });
    clearTimeout(timeout);
    if (response && response.ok) {
      await cache.put('./index.html', response.clone());
      return response;
    }
    throw new Error('Bad network response');
  } catch (_) {
    return (await cache.match('./index.html')) ||
           (await cache.match('./')) ||
           new Response('برنامه آفلاین در دسترس نیست. یک‌بار با اینترنت باز کنید.', {
             status: 503,
             headers: { 'Content-Type': 'text/plain; charset=utf-8' }
           });
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) await cache.put(request, response.clone());
        return response;
      } catch (_) {
        return new Response('', { status: 504, statusText: 'Offline' });
      }
    })());
  }
});
