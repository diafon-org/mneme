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
        // Straight from the server: a copy in the browser's own cache may be the previous
        // release (GitHub Pages lets it live for 10 minutes), and this cache is kept for good.
        return cache.addAll(
          FILES.map(function (file) {
            return new Request(file, { cache: 'reload' });
          }),
        );
      })
      .then(function () {
        // Take over on the next start instead of waiting for every old page to close.
        return self.skipWaiting();
      }),
  );
});

self.addEventListener('activate', function (event) {
  // The previous version's cache is kept: a page that started loading from it may
  // still ask for its files (their names change with every build, and the server no
  // longer has them). Only versions older than that are removed. Keys come in the
  // order the caches were made.
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        var ours = keys.filter(function (key) {
          return key.indexOf('mneme-') === 0 && key !== CACHE;
        });
        return Promise.all(
          ours.slice(0, Math.max(0, ours.length - 1)).map(function (key) {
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
  // ignoreVary: the page asks for its script with an Origin header, the install did
  // not; a server that answers "Vary: Origin" would otherwise never match.
  var LOOSE = { ignoreSearch: true, ignoreVary: true };
  event.respondWith(
    caches.open(CACHE).then(function (cache) {
      return cache
        .match(request, LOOSE)
        .then(function (hit) {
          if (hit || request.mode !== 'navigate') return hit;
          return cache.match('./', LOOSE);
        })
        .then(function (hit) {
          if (hit) return hit;
          // Not in this version: a file of the previous one, still wanted by a page that began with it.
          return caches.match(request, LOOSE).then(function (old) {
            if (old) return old;
            return fetch(request).then(function (response) {
              // Something this version should have had (its cache was lost or cut short):
              // keep it, so the app heals itself and starts offline again.
              if (response.ok && response.type === 'basic' && FILES.indexOf(request.url.slice(self.registration.scope.length) || './') >= 0) {
                cache.put(request, response.clone());
              }
              return response;
            });
          });
        });
    }),
  );
});
