/* Trail Maps: keeps the app working offline. Only ever touches its own files. */
importScripts('version.js');
const PRE = 'trail-maps-nav-shell-', CACHE = PRE + self.TM.VERSION;
const FILES = ['index.html', 'styles.css', 'version.js', 'geo.js', 'network.js', 'routes.js', 'lots.js', 'nav.js', 'games.js', 'store.js', 'practice.js', 'map.js', 'app.js',
  'maplibre-gl.js', 'maplibre-gl.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  // The version on the end makes sure we get the new upload, not an old copy
  await Promise.all(FILES.map(async f => {
    const r = await fetch(f + '?v=' + self.TM.VERSION, { cache: 'reload' });
    if (!r.ok) throw new Error('Missing file: ' + f);
    await c.put(f, r);
  }));
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PRE) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('message', e => { if (e.data === 'update-now') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), base = new URL(self.registration.scope);
  if (e.request.method !== 'GET' || u.origin !== base.origin || !u.pathname.startsWith(base.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = e.request.mode === 'navigate' ? await c.match('index.html') : await c.match(u.origin + u.pathname);
    return hit || fetch(e.request);
  })());
});
