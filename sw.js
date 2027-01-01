"use strict";
/* Service worker: precache the app shell so the installed PWA opens
   offline. Live open-data responses are NEVER cached: cross-origin
   requests are left to the network untouched (the app keeps its own
   last-good snapshots in localStorage and labels their fetched
   times). Shared origin: cleanup deletes ONLY this app's own-prefix
   caches, never sibling apps' shells. */
var CACHE = "hk-live-dashboard-v20270101f";
var SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./assets/style.css?v=20270101f",
  "./assets/app.js?v=20270101f",
  "./assets/favicon.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png",
  "./assets/icons/apple-touch-icon.png"
];
self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(SHELL); })
      .then(function () { return self.skipWaiting(); })
  );
});
self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key.indexOf("hk-live-dashboard-") === 0 && key !== CACHE
          ? caches.delete(key) : null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});
self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;
  var url = new URL(request.url);
  /* Live data is network-only: never intercept cross-origin API or
     CCTV image requests. */
  if (url.origin !== self.location.origin) return;
  /* Snapshot mirror data is freshness-sensitive: network-only, never
     served from the shell cache. Covers both the legacy ./data/ and
     the hk-live-data repo's /hk-live-data/data/ (same origin). */
  if (url.pathname.indexOf("/data/") !== -1) return;
  event.respondWith(
    caches.match(request).then(function (cached) {
      var network = fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE).then(function (cache) { cache.put(request, copy); });
        }
        return response;
      }).catch(function () {
        return cached || caches.match("./index.html");
      });
      /* Navigations network-first (fresh shell), assets cache-first. */
      return request.mode === "navigate" ? network : (cached || network);
    })
  );
});
