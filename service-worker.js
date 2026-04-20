/* Ober Vision EA — service worker v13 */
const CACHE = 'ober-vision-v13';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './favicon.png'
];

const META_API_HOSTS = [
  'mt-client-api-v1.london.agiliumtrade.ai',
  'mt-market-data-client-api-v1.new-york.agiliumtrade.ai'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS).catch((err) => {
      console.warn('[SW] precache partial fail', err);
    }))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

function isMetaApi(url) {
  try { return META_API_HOSTS.includes(new URL(url).hostname); } catch (e) { return false; }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = req.url;

  if (isMetaApi(url)) {
    event.respondWith((async () => {
      try { return await fetch(req); }
      catch (err) {
        const cached = await caches.match(req);
        if (cached) return cached;
        throw err;
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cached = await caches.match(req);
    if (cached) return cached;
    try {
      const resp = await fetch(req);
      if (resp && resp.status === 200 && (resp.type === 'basic' || resp.type === 'cors')) {
        const copy = resp.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return resp;
    } catch (err) {
      const fallback = await caches.match('./index.html');
      if (fallback) return fallback;
      throw err;
    }
  })());
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'ober-bot-tick') {
    event.waitUntil((async () => {
      const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientsList) {
        client.postMessage({ type: 'OBER_BOT_TICK', at: Date.now() });
      }
    })());
  }
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'PING') {
    event.source && event.source.postMessage({ type: 'PONG', at: Date.now() });
    return;
  }
  if (data.type === 'BG_FETCH' && data.url) {
    event.waitUntil((async () => {
      try {
        const resp = await fetch(data.url, data.init || {});
        const text = await resp.text();
        event.source && event.source.postMessage({
          type: 'BG_FETCH_RESULT', id: data.id, status: resp.status, body: text
        });
      } catch (err) {
        event.source && event.source.postMessage({
          type: 'BG_FETCH_ERROR', id: data.id, error: String(err)
        });
      }
    })());
  }
});
