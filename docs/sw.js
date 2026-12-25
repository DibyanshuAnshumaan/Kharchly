// Keeps the whole app on the phone, so it opens with no internet connection.
// The build fills in the version and the file list.
const CACHE = 'kharchly-c4497d60ab79';
const FILES = ["./","app.css","app.js","apple-touch-icon.png","icon-192.png","icon-512.png","icon-maskable.png","licenses.txt","manifest.webmanifest","shortcut-add.png","theme.js"];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('kharchly-') && key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
    return saved ?? fetch(request);
  })());
});
