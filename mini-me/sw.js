// Mini Me: newest version when online, saved copy when offline.
const CACHE = 'mini-me-v1';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim())); // other apps' saved copies are left alone
self.addEventListener('fetch', (e) => {
  const q = e.request;
  if (q.method !== 'GET' || new URL(q.url).origin !== location.origin || q.url.includes('version.json') || new URL(q.url).pathname.startsWith('/v1/')) return; // the server's private requests go straight through
  e.respondWith(fetch(new Request(q.url, { cache: 'no-cache', credentials: 'same-origin' }))
    .then((r) => { if (r.ok) { const k = r.clone(); caches.open(CACHE).then((c) => c.put(q, k)); } return r; })
    .catch(() => caches.match(q, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
// Nudges sent by your own server while the app is closed. No sound settings here, so the phone's own ring, vibrate or mute applies.
self.addEventListener('push', (e) => {
  let n = {}; try { n = e.data.json(); } catch (_) {}
  e.waitUntil(self.registration.showNotification(n.title || 'Mini Me', { body: n.body || '', icon: 'icon-192.png', badge: 'icon-192.png', tag: n.tag || 'minime', vibrate: [200, 100, 200] }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => {
    const w = l.find((c) => c.url.includes('/mini-me/')); return w ? w.focus() : self.clients.openWindow('./');
  }));
});
