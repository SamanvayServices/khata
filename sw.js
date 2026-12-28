// Lets the site open without internet. Records themselves are handled by Firebase, not here.
const CACHE = 'cashbook-1';
const FB = 'https://www.gstatic.com/firebasejs/13.5.1/';
const OWN = ['./', 'config.js', 'cloud.js', 'jszip.min.js', 'manifest.webmanifest', 'icon-192.png'];
const LIB = ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js'].map(f => FB + f);
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await c.addAll(OWN);
  await Promise.allSettled(LIB.map(u => c.add(u)));
  self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  const own = u.origin === location.origin;
  const lib = u.href.startsWith('https://www.gstatic.com/firebasejs/') || u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com';
  if (!own && !lib) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), key = own && r.mode === 'navigate' ? './' : r;
    // Library files never change for a given address, so the saved copy is used first
    if (lib) { const hit = await c.match(r); if (hit) return hit; }
    try {
      const res = await fetch(r);
      if (res.ok || res.type === 'opaque') c.put(key, res.clone());
      return res;
    } catch (err) {
      const hit = await c.match(key);
      if (hit) return hit;
      throw err;
    }
  })());
});
