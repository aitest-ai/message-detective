const CACHE = "mda-static-v10";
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
  "/js/storage.js",
  "/js/csv.js",
  "/js/art.js",
  "/js/codes.js",
  "/js/session.js",
  "/js/pii.js",
  "/js/grade.js",
  "/js/pin-policy.js",
  "/js/pin.js",
  "/js/face.js",
  "/js/sound.js",
  "/js/deal.js",
  "/js/period.js",
  "/js/roster.js",
  "/js/passlock.js",
  "/js/seat-pass.js",
  "/js/attempts.js",
  "/js/seal-boot.js",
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
  "/data/editor-triggers.json",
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

function aliasPath(pathname) {
  let path = pathname;
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  const lower = path.toLowerCase();
  if (lower === "/teacher") return "/teacher.html";
  if (lower === "/checker") return "/checker.html";
  if (lower === "/teacher.html") return "/teacher.html";
  if (lower === "/checker.html") return "/checker.html";
  return path;
}

self.addEventListener("fetch", function (event) {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== "GET") return;
  const cachePath = aliasPath(url.pathname);
  event.respondWith((async function () {
    const cache = await caches.open(CACHE);
    try {
      const fresh = await fetch(event.request);
      if (fresh.ok) {
        await cache.put(event.request, fresh.clone());
        return fresh;
      }
    } catch (err) { /* fall through to cache */ }
    const cached = await cache.match(event.request) || await cache.match(cachePath) || (event.request.mode === "navigate" ? await cache.match("/index.html") : null);
    if (cached) return cached;
    return fetch(event.request);
  })());
});
