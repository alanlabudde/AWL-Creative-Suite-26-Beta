const CACHE_NAME = 'awl-gifs-v1';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/js/app.js',
  '/js/grid-factory.js',
  '/js/catalog-manager.js',
  '/js/canvas-renderer.js',
  '/js/storage-manager.js',
  '/js/gpu-manager.js',
  '/workers/search-worker.js',
  '/shaders/search.wgsl',
  '/css/styles.css'
];

// Install Event - Pre-cache all strategic assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_TO_CACHE);
    }).then(() => {
      return self.skipWaiting();
    })
  );
});

// Activate Event - Clean historical storage layers safely
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            return caches.delete(cache);
          }
        })
      );
    }).then(() => {
      return self.clients.claim();
    })
  );
});

// Fetch Event - Handle intercept structures via Cache-First execution flow
self.addEventListener('fetch', (event) => {
  // Guard clause restricting intercepts to GET request methods
  if (event.request.method !== 'GET') { return; }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      // If missing from cache memory context, fetch over live networking paths
      return fetch(event.request).then((networkResponse) => {
        // Confirm response validation before caching
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }

        // Clone response stream before caching
        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache);
        });

        return networkResponse;
      }).catch(() => {
        // Graceful error fallback for offline missing file indices
        return new Response('Network connectivity unavailable and asset asset missing from local PWA cache layers.', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: new Headers({ 'Content-Type': 'text/plain' })
        });
      });
    })
  );
});
