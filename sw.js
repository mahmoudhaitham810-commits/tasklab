// 7EdTech Lab service worker. It is here so the site can be installed as an
// app. Everything is network first, so a new version shows up on the next
// load; the cache is only a fallback when the connection drops. The admin
// dashboard has its own worker under admin/, which wins for that folder.
const CACHE = 'lab-v2';
const SHELL = ['./', 'index.html', 'css/style.css', 'js/main.js', 'manifest.webmanifest', 'assets/logo.png', 'icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('lab-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  // only our own files; never the admin folder, live data, or partial (range) requests
  if (req.method !== 'GET' || url.origin !== location.origin || req.headers.has('range')) return;
  if (url.pathname.startsWith(new URL('admin/', self.registration.scope).pathname)) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(async () => (await caches.match(req, { ignoreSearch: req.mode === 'navigate' })) ||
      (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))
  );
});
