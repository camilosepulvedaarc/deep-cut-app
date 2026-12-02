// Offline support: try the network first (so updates show up), fall back to the cached copy.
const CACHE = "deepcut-v8";
const FILES = ["./", "index.html", "questions.js", "views.js", "sprites.js", "ocean.js", "audio.js", "manifest.webmanifest",
  "fonts/pressstart2p.woff2", "fonts/vt323.woff2", "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  // cache: "no-cache" makes the phone ask GitHub whether the file changed instead of reusing its own 10-minute copy
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(res => {
    const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
