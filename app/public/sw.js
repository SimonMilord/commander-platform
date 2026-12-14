// Service worker: keeps the app shell available offline (E4-7).
// - Built assets (/assets/*, content-hashed): cache first.
// - Page navigations: network first, fall back to the cached shell.
// - API calls and other hosts: never touched (deck data is cached in IndexedDB by the app).
const CACHE = "cp-shell-v2";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add("/")).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          if (res.ok) void caches.open(CACHE).then((c) => c.put("/", copy));
          return res;
        })
        .catch(() => caches.match("/").then((r) => r ?? Response.error())),
    );
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(
      // ignoreVary: the dev/preview server sends "Vary: Origin", and module scripts are requested
      // with an Origin header while the warm-up fetches in main.tsx are not. Files are content-hashed.
      caches.match(req, { ignoreVary: true }).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              void caches.open(CACHE).then((c) => c.put(req, copy).then(() => trim(c)));
            }
            return res;
          }),
      ),
    );
  }
});

// Old builds leave hashed files behind: keep only the newest MAX_ASSETS (cache keys are in insertion order).
const MAX_ASSETS = 80;
async function trim(cache) {
  const keys = (await cache.keys()).filter((k) => new URL(k.url).pathname.startsWith("/assets/"));
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((k) => cache.delete(k)));
}
