// The app that used to be at this address is gone. This clears its saved copy, then removes itself.
// It only touches its own cache: other apps share this web address.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('life-manager')) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) if (!c.url.includes('/mini-me/')) c.navigate('mini-me/').catch(() => {});
})()));
