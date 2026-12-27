// Keeps the whole app on the phone, so it opens with no internet connection.
// The build fills in the version and the file list.
const CACHE = 'kharchly-a7e108ee591c';
const FILES = ["./","app.css","app.js","icon-192.png","manifest.webmanifest","theme.js"];
// What another app shares to Kharchly on Android waits here until the app takes it, a moment later. See src/lib/shared.ts.
const SHELF = 'kharchly-shared', MOST = 10, MOST_BYTES = 80_000_000;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith('kharchly-') && key !== CACHE && key !== SHELF) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'POST' && request.url === new URL('./?share', self.registration.scope).href) { event.respondWith(putAside(request)); return; }
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(request.mode === 'navigate' ? './' : request, { ignoreSearch: true });
    return saved ?? fetch(request);
  })());
});
async function putAside(request) {
  try {
    const form = await request.formData();
    await caches.delete(SHELF); // only the latest one counts
    const shelf = await caches.open(SHELF);
    const pictures = form.getAll('pictures').filter((f) => typeof f !== 'string' && f.size > 0 && f.size <= MOST_BYTES).slice(0, MOST);
    for (let i = 0; i < pictures.length; i++) await shelf.put(`./shared/${i}`, new Response(pictures[i], { headers: { 'Content-Type': pictures[i].type || 'application/octet-stream' } }));
    const text = ['title', 'text'].map((k) => form.get(k)).filter((v) => typeof v === 'string').join('\n').slice(0, 2000);
    if (text.trim()) await shelf.put('./shared/text', new Response(text));
  } catch { /* the app opens all the same */ }
  return Response.redirect('./?shared', 303);
}
