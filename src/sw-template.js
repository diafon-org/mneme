/*
 * Service worker: keeps the whole app shell on the device so it starts with no network.
 * scripts/make-sw.mjs fills in the version (a hash of the build) and the file list.
 * Plain ES2017 on purpose: this file is not transpiled, and Safari 12 must parse it.
 */
var CACHE = 'mneme-__VERSION__';
var FILES = __FILES__;
var COVERS = 'covers-v1';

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
  // Older caches are kept for now: a page that started loading from the old
  // version may still ask for its files. The page asks for the cleanup once it runs.
  event.waitUntil(self.clients.claim());
});

self.addEventListener('message', function (event) {
  if (event.data !== 'cleanup') return;
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (key) {
            return key.indexOf('mneme-') === 0 && key !== CACHE;
          })
          .map(function (key) {
            return caches.delete(key);
          }),
      );
    }),
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  // Cover pictures: kept once seen, so they also show with no network.
  // Their cache has no version; it survives app updates.
  if (request.destination === 'image' && request.url.indexOf(self.location.origin + '/') !== 0) {
    event.respondWith(
      caches.open(COVERS).then(function (cache) {
        return cache.match(request).then(function (hit) {
          if (hit) return hit;
          return fetch(request).then(function (response) {
            // Cross-origin pictures come back opaque (status 0); errors are not kept.
            if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
            return response;
          });
        });
      }),
    );
    return;
  }
  // Otherwise only the app's own files. Sync requests go straight to the network.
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
          if (hit) return hit;
          // Not in this version: a file of the previous one, still wanted by a page that began with it.
          return caches.match(request, { ignoreSearch: true }).then(function (old) {
            return old || fetch(request);
          });
        });
    }),
  );
});
