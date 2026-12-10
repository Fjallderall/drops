/* Drops service worker — lets the participant app open offline after the
   first visit. Network-first, so a new version on the server is picked up
   whenever the phone has signal; the cached copy is only a fallback.
   Only the files in CORE are handled. Everything else (the admin page, the
   status dashboard, Apps Script requests) goes straight to the network.
   Bump CACHE when you add files to CORE. */
const CACHE = 'drops-shell-v37';
const CORE = ['./', './index.html', './drops.html', './manifest.webmanifest',
              './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const path = './' + url.pathname.split('/').pop();
  const isCore = CORE.includes(path) || url.pathname.endsWith('/');
  if (!isCore) return;
  e.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('./drops.html')))
  );
});
