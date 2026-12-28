/* Service worker: keeps a copy of the app so it opens with no internet.
   With internet it uses the newest files, so changes on GitHub reach phones by themselves. */
var CACHE = "bank-nkhonde-v11";
var SHELL = ["./", "index.html", "config.js", "cloud.js", "auth.js", "app.js", "styles.css", "lake.webp", "manifest.webmanifest",
             "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png"];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: "reload" }); }));
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  var net = fetch(e.request.url, { cache: "no-cache" }).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
    return res;
  });
  // Slow connection: after 4 seconds open the saved copy instead
  var slow = new Promise(function (ok) { setTimeout(ok, 4000); }).then(function () { return caches.match(e.request); })
    .then(function (hit) { return hit || net; });
  e.respondWith(Promise.race([net, slow]).catch(function () {
    return caches.match(e.request).then(function (hit) { return hit || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error()); });
  }));
});
