// Keeps the pages and code of the app on the device, so the scorecard opens without a connection.
// The score itself is saved by the page (services/saved-match.ts), and API calls are never cached.
const CACHE = 'krikbuzz-v1';
const PAGES = ['/', '/match/demo'];

const isAsset = (url) =>
  url.origin === self.location.origin && url.pathname.startsWith('/_next/static/');

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PAGES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => name !== CACHE).map((n) => caches.delete(n))),
      )
      .then(() => self.clients.claim()),
  );
});

// The first page loads before this worker runs, so the page sends the list of what it used.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'cache') return;
  const urls = event.data.urls.filter((url) => isAsset(new URL(url)));
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.allSettled(urls.map((url) => cache.add(url)))),
  );
});

// These files have a hash in their name and never change.
async function fromCacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

async function fromNetworkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
    return response;
  } catch (error) {
    const cached = (await caches.match(request)) ?? (await caches.match('/'));
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (isAsset(new URL(request.url))) event.respondWith(fromCacheFirst(request));
  else if (request.mode === 'navigate') event.respondWith(fromNetworkFirst(request));
});

self.addEventListener('push', (event) => {
  const { title, body, matchId } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      // One notification per match: a new wicket replaces the one before it.
      tag: `wicket-${matchId}`,
      renotify: true,
      data: { url: `/match/${matchId}` },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url } = event.notification.data;
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((windows) => {
      const open = windows.find((client) => new URL(client.url).pathname === url);
      return open ? open.focus() : self.clients.openWindow(url);
    }),
  );
});
