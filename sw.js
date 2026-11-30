const CACHE = "mda-static-v5";
const FILES = [
  "/",
  "/index.html",
  "/teacher.html",
  "/checker.html",
  "/css/main.css",
  "/js/dom.js",
  "/js/labels.js",
  "/js/scoring.js",
  "/js/codec.js",
  "/js/checker.js",
  "/js/help-match.js",
  "/js/draw.js",
  "/js/storage.js",
  "/js/csv.js",
  "/js/art.js",
  "/js/game.js",
  "/js/teacher.js",
  "/js/checker-page.js",
  "/js/sw-register.js",
  "/data/config.json",
  "/data/question-bank.json",
  "/data/editor-scripts.json",
  "/data/checker-rules.json",
  "/data/help-keywords.json",
  "/data/revision-reasons.json",
  "/manifest.webmanifest",
  "/assets/icon-192.png",
  "/assets/icon-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(FILES);
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (key) { return key !== CACHE; }).map(function (key) { return caches.delete(key); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (event) {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;
  event.respondWith((async function () {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(event.request);
      if (fresh.ok) await cache.put(event.request, fresh.clone());
      return fresh;
    } catch (err) {
      const cached = await cache.match(event.request) || (event.request.mode === "navigate" ? await cache.match("/index.html") : null);
      if (cached) return cached;
      throw err;
    }
  })());
});
