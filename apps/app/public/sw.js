const SW_VERSION = "indisoftpro-capture-sw-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      if (typeof caches !== "undefined") {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (!event.data) return;
  if (event.data.type === "GET_SW_VERSION" && event.ports?.[0]) {
    event.ports[0].postMessage({ version: SW_VERSION });
    return;
  }
  if (event.data.type === "CLEAR_CACHES" && typeof caches !== "undefined") {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((key) => caches.delete(key)))),
    );
  }
});

// Keep network-only for HTML, RSC, and /api/* so private tenant data is never cached in CacheStorage.
self.addEventListener("fetch", () => {
  // Intentionally pass through to browser fetch without event.respondWith.
});
