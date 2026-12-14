// Offline support: cache the app shell, network-first so updates show up quickly.
const CACHE = "nibble-v13";
const SHELL = ["./", "index.html", "css/styles.css", "js/app.js", "js/store.js", "js/ui.js", "js/quiz.js", "js/health.js", "js/ai.js", "js/off.js", "js/art.js", "js/reminders.js", "js/scanner.js", "js/config.js", "js/cloud.js", "js/merge.js",
  "js/data/foods.js", "js/data/recipes.js", "js/data/workouts.js", "js/data/recipe-photos.js", "manifest.webmanifest", "icons/icon.svg", "icons/icon-192.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; }).catch(() => caches.match(e.request)));
});
// Tapping a reminder opens (or focuses) Nibble
// Reminders sent by Nibble's server, even when the app is closed (these also show on a paired Apple Watch)
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Nibble 🍓", {
    body: d.body || "", tag: d.tag || "nibble", icon: "icons/icon-192.png", badge: "icons/icon-192.png",
    data: { url: d.url || "./" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const raw = e.notification.data?.url || "./";
  const url = new URL(raw.startsWith("#") ? "./" + raw : raw, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if ("focus" in c) { c.navigate?.(url); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
