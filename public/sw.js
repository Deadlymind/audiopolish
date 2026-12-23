// Only the new design keeps itself on the device with a service worker (see src/design/arrive.tsx).
// In the classic design this one takes its place, removes what it kept, and then itself.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("loadout-")) await caches.delete(name);
      }
      await self.registration.unregister();
    })(),
  );
});
