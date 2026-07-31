const CACHE = 'timetracker-offline-v11-copy-button';
const MIGRATION_CACHE = 'timetracker-migration-v1';
const BASE = new URL('./', self.registration.scope);
const url = path => new URL(path, BASE).toString();
const SNAPSHOT_URL = url('__migration_snapshot__.json');
const APP_SHELL = [
  url('./'),
  url('index.html'),
  url('manifest.json'),
  url('icons/icon-32.png'),
  url('icons/icon-180.png'),
  url('icons/icon-192.png'),
  url('icons/icon-512.png')
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const asset of APP_SHELL) {
      try {
        const response = await fetch(asset, { cache: 'reload' });
        if (response.ok) await cache.put(asset, response);
      } catch (_) {}
    }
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
  if (msg.type === 'SKIP_WAITING') { self.skipWaiting(); return; }
  if (msg.type === 'SAVE_MIGRATION_SNAPSHOT' && msg.payload) {
    event.waitUntil(caches.open(MIGRATION_CACHE).then(cache =>
      cache.put(SNAPSHOT_URL, new Response(JSON.stringify(msg.payload), {
        headers: {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}
      }))));
  }
  if (msg.type === 'GET_MIGRATION_SNAPSHOT') {
    event.waitUntil((async () => {
      const cache = await caches.open(MIGRATION_CACHE);
      const response = await cache.match(SNAPSHOT_URL);
      let payload = null;
      try { if (response) payload = await response.json(); } catch (_) {}
      event.ports?.[0]?.postMessage({ payload });
    })());
  }
});

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    if (response && response.ok) await cache.put(request, response.clone());
    return response;
  } catch (_) {
    return (await cache.match(request)) || (fallbackUrl ? await cache.match(fallbackUrl) : null) ||
      new Response('برنامه آفلاین در دسترس نیست. یک‌بار با اینترنت باز کنید.', {
        status:503, headers:{'Content-Type':'text/plain; charset=utf-8'}
      });
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const requestUrl = new URL(request.url);
  if (requestUrl.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, url('index.html')));
    return;
  }

  if (requestUrl.pathname.endsWith('/manifest.json')) {
    event.respondWith(networkFirst(request, url('manifest.json')));
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(request);
    const refresh = fetch(request, { cache:'no-cache' }).then(async response => {
      if (response && response.ok) await cache.put(request, response.clone());
      return response;
    }).catch(() => null);
    return cached || await refresh || new Response('', {status:504,statusText:'Offline'});
  })());
});
