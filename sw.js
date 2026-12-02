// App files: network first (so updates show up), cached copy when offline.
// Photos: cached after the first view (each photo has its own file name, so they never change).
const SHELL = 'df-shell-v15', PHOTOS = 'df-photos-v2';
const FILES = ['./', 'index.html', 'app.js', 'sb.js', 'pdf.js', 'units.js', 'letterhead.png', 'letterhead.jpg', 'icon-180.png', 'icon-192.png', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== SHELL && k !== PHOTOS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.includes('/storage/v1/object/public/')) {
    // Small photos (thumbnails) are kept on the phone, so a page of boxes still shows when the signal is weak.
    // The address is looked up without the retry number the app adds when a photo has to load again.
    const key = url.origin + url.pathname;
    if (!url.pathname.endsWith('_t.jpg')) { e.respondWith(fetch(req).catch(() => caches.match(key))); return; }
    e.respondWith(caches.open(PHOTOS).then(async c => {
      const hit = await c.match(key);
      if (hit) return hit;
      const res = await fetch(key, { mode: 'cors' });
      if (res.ok && (res.headers.get('content-type') || '').startsWith('image/')) c.put(key, res.clone());
      return res;
    }).catch(() => fetch(req)));
    return;
  }
  if (url.origin !== self.location.origin) return;
  e.respondWith(fetch(req, { cache: 'no-cache' }).then(res => {          // always check GitHub for a newer copy
    if (res.ok) { const copy = res.clone(); caches.open(SHELL).then(c => c.put(req, copy)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
