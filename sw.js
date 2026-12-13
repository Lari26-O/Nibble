// Offline support: cache the app shell, network-first so updates show up quickly.
const CACHE = "nibble-v3";
const SHELL = ["./", "index.html", "css/styles.css", "js/app.js", "js/store.js", "js/ui.js", "js/quiz.js", "js/health.js", "js/ai.js", "js/off.js", "js/art.js",
  "js/data/foods.js", "js/data/recipes.js", "js/data/workouts.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; }).catch(() => caches.match(e.request)));
});
