self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Keep network-only for /api/* and authenticated HTML so private tenant data is never cached in CacheStorage.
self.addEventListener("fetch", () => {
  // Intentionally pass through to browser fetch.
});
