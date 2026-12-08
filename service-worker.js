// Retire the old reader's HTTP caches when a tablet next opens this address.
// IndexedDB books and the localStorage reading records remain on the tablet.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  await Promise.all(['jiyu-book-v1', 'jiyu-book-shell-v2'].map((key) => caches.delete(key)));
  await self.clients.claim();
})()));
