// Service worker: la app funciona sin conexión (las búsquedas online e IA no).
const CACHE = "calcounter-v14";
const SHELL = ["./", "index.html", "css/styles.css", "js/app.js", "js/store.js", "js/foods.js", "js/api.js", "js/scanner.js", "js/icons.js", "js/controls.js", "js/cardio.js", "js/native.js", "js/sync.js", "fonts/onest-latin.woff2", "manifest.webmanifest", "icons/icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  // APIs: siempre a la red.
  if (/openfoodfacts|generativelanguage|accounts\.google/.test(url.hostname) || url.pathname.startsWith("/api/")) return;
  // Red primero para nuestros archivos (así ves los cambios), caché si no hay conexión.
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok && (url.origin === location.origin || /jsdelivr/.test(url.hostname))) {
          const copy = r.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return r;
      })
      .catch(() => caches.match(e.request))
  );
});
