/*
 * Service worker: keeps the whole app shell on the device so it starts with no network.
 * scripts/make-sw.mjs fills in the version (a hash of the build) and the file list.
 * Plain ES2017 on purpose: this file is not transpiled, and Safari 12 must parse it.
 */
var CACHE = 'mneme-__VERSION__';
var FILES = __FILES__;

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(function (cache) {
        return cache.addAll(FILES);
      })
      .then(function () {
        // Take over on the next start instead of waiting for every old page to close.
        return self.skipWaiting();
      }),
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) {
              return key.indexOf('mneme-') === 0 && key !== CACHE;
            })
            .map(function (key) {
              return caches.delete(key);
            }),
        );
      })
      .then(function () {
        return self.clients.claim();
      }),
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  // Only the app's own files. Google Drive requests go straight to the network.
  if (request.url.indexOf(self.location.origin + '/') !== 0) return;
  event.respondWith(
    caches.open(CACHE).then(function (cache) {
      return cache
        .match(request, { ignoreSearch: true })
        .then(function (hit) {
          if (hit || request.mode !== 'navigate') return hit;
          return cache.match('./');
        })
        .then(function (hit) {
          return hit || fetch(request);
        });
    }),
  );
});
