// StudyLeague service worker - build 8.46 (offline app shell)
const CACHE = 'studyleague-v66';
const ASSETS = ['./', './index.html', './ios.css', './desktop-glass.css', './navigation.css', './targeted-glass.css', './sitewide-glass.css', './liquid-glass.css', './liquidglass-init.js', './vendor/ybouane-liquidglass-1.0.3.js', './vendor/LIQUIDGLASS-LICENSE.txt', './vendor/THIRD-PARTY-NOTICES.txt', './version.json', './manifest.webmanifest', './icon-192.png', './icon-512.png', './studyleague-logo.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return; // never cache Firebase
  if (url.pathname.endsWith('/version.json')) { e.respondWith(fetch(e.request)); return; } // always fresh

  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => {
      if (r && r.ok) {
        const copy = r.clone();
        caches.open(CACHE).then((c) => c.put('./index.html', copy));
      }
      return r;
    }).catch(() => caches.match('./index.html').then((hit) => hit || caches.match('./'))));
    return;
  }

  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    if (r && r.ok) {
      const copy = r.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return r;
  })));
});
