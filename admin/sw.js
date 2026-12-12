// 7EdTech Admin service worker: makes the dashboard installable and lets the
// page itself open offline. Data always comes live from Firebase, never cache.
const CACHE = 'admin-v3';
const SHELL = ['./', 'index.html', 'admin.css', 'admin.js', 'rules.json', 'manifest.webmanifest', 'icon-192.png',
  '../js/config.js', '../js/icons.js', '../js/vendor/firebase.js', '../assets/logo.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
// caches are shared by the whole site, so only clear our own (the main app keeps lab-*)
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('admin-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// network first (so updates show up at once), cache only when offline
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
