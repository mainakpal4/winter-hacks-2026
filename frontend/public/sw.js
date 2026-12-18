const SHELL_CACHE = "sardigo-shell-v1";
const BRIEF_CACHE = "sardigo-brief-v1";
const LAST_BRIEF_KEY = "/__last_brief__";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(["/", "/manifest.json"]))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // Cache last /brief POST response in Cache API
  if (event.request.method === "POST" && url.pathname.endsWith("/brief")) {
    event.respondWith(
      fetch(event.request.clone())
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(BRIEF_CACHE);
            await cache.put(LAST_BRIEF_KEY, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(BRIEF_CACHE);
          const cached = await cache.match(LAST_BRIEF_KEY);
          if (cached) return cached;
          return new Response(JSON.stringify({ error: "Offline and no cached briefing" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          });
        })
    );
    return;
  }

  if (event.request.method === "GET" && url.origin === self.location.origin) {
    event.respondWith(
      caches.match(event.request).then((cached) => cached || fetch(event.request))
    );
  }
});
