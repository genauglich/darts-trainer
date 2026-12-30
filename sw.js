// Offline-Betrieb: immer zuerst die neueste Version aus dem Netz, sonst aus dem Zwischenspeicher.
const CACHE = 'darts-v14';
const FILES = ['./', 'index.html', 'css/app.css', 'js/board.js', 'js/align.js', 'js/detect.js', 'js/store.js', 'js/modes.js', 'js/stats.js', 'js/sound.js', 'js/play.js', 'js/app.js', 'js/home.js', 'js/trend.js', 'js/backup.js', 'js/history.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k.startsWith('darts-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request.url, { cache: 'no-cache' }).then(r => {
      if (r.ok) e.waitUntil(cache.put(e.request, r.clone()));
      return r;
    });
    if (!cached) return net;
    // Bei schlechtem Netz nach 3 Sekunden die gespeicherte Version nehmen
    return Promise.race([net.then(r => r.ok ? r : cached).catch(() => cached), new Promise(ok => setTimeout(ok, 3000, cached))]);
  })());
});
