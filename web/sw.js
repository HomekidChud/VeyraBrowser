const CACHE = "veyra-browser-shell-v8.52.3-browser-session-proof";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./styles/style.css?v=8.48.2-challenge", "./styles/extensions.css?v=8.48.0-ext-panel", "./styles/studio.css?v=3", "./styles/settings-deck.css?v=3", "./styles/velocity.css?v=2", "./styles/search-deck.css?v=17", "./styles/qr-open.css?v=1", "./src/bootstrap.js?v=8.52.3-browser-session-proof"];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("veyra-browser-shell-") && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.includes("/api/")) return;
  if (url.searchParams.get("incognito") === "1" || url.searchParams.has("private")) return;
  const scope = new URL(self.registration.scope).pathname;
  const shellPath = url.pathname.slice(scope.length);
  if (!url.pathname.startsWith(scope) || (request.mode !== "navigate" && !/^(?:src|styles|assets)\//.test(shellPath) && shellPath !== "manifest.webmanifest")) return;
  if (shellPath === "media/tiktok.html") return;
  const staticAsset = request.destination === "script" || request.destination === "style" || request.destination === "image" || request.destination === "font" || url.pathname.endsWith("manifest.webmanifest");
  if (!staticAsset && request.mode !== "navigate") return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (staticAsset) {
      const cached = await cache.match(request);
      // Code must never be pinned by this cache. The shell's ?v= token is
      // hand-edited, so leaving scripts cache-first meant a deploy without a
      // bump silently served the previous build to every returning visitor —
      // fixes shipped, but nobody ran them. Revalidate code against the
      // network on every load and fall back to the cached copy only offline.
      const isCode = /^(?:src|styles)\//.test(shellPath);
      if (isCode) {
        try {
          const fresh = await fetch(request);
          if (fresh && fresh.ok) cache.put(request, fresh.clone()).catch(() => {});
          return fresh;
        } catch {
          return cached || Response.error();
        }
      }
      const network = fetch(request).then(response => {

        if (response.ok) cache.put(request, response.clone()).catch(() => {});
        return response;
      }).catch(() => {

        return cached || Response.error();
      });
      return cached || network;
    }
    // Navigations: paint the cached document immediately, then refresh it in
    // the background. The shell is the same HTML for every visit, so waiting
    // on the network only delays the first frame.
    const cachedPage = await cache.match(request, { ignoreSearch: true });
    if (cachedPage) {
      event.waitUntil(fetch(request).then(response => {
        if (response.ok && /text\/html/i.test(response.headers.get("content-type") || "")) return cache.put(request, response.clone());
      }).catch(() => {}));
      return cachedPage;
    }
    try {
      const response = await fetch(request);
      if (response.ok && /text\/html/i.test(response.headers.get("content-type") || "")) cache.put(request, response.clone()).catch(() => {});
      return response;
    } catch {
      return (await cache.match("./index.html")) || Response.error();
    }
  })());
});
