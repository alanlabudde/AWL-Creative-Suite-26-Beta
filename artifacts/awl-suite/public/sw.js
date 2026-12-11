/**
 * AWL Creative Suite — Offline-capable Service Worker
 *
 * Strategy:
 *   Hashed assets (/assets/name-HASH.ext)  → cache-first  (immutable in prod)
 *   HTML / navigation                       → network-first, cache fallback
 *   /api/*                                  → network-only (App 17 Shoutbox)
 *   Cross-origin / Vite dev internals       → pass-through (no intercept)
 *
 * On the first full page load every response is stored in the cache.
 * After that the app runs completely offline — no URL required.
 *
 * Bump CACHE_VERSION to force all clients to re-fetch everything
 * (e.g. after a major content update).
 */

const CACHE_VERSION = 'v14';
const CACHE_NAME    = `awl-creative-suite-${CACHE_VERSION}`;

// Lightweight shell pre-cached synchronously on install.
// Everything else is cached on first fetch (cache-as-you-go).
const PRECACHE_URLS = [
  '/',
  '/manifest.json',
  '/favicon.png',
];

// ─── Install ──────────────────────────────────────────────────────────────────
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache =>
        // cache:'reload' ensures we always fetch fresh at install time,
        // never pull from the browser's HTTP cache into the SW cache.
        Promise.allSettled(
          PRECACHE_URLS.map(url =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

// ─── Activate ─────────────────────────────────────────────────────────────────
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names =>
        Promise.all(
          names
            .filter(n => n !== CACHE_NAME)
            .map(n => caches.delete(n))
        )
      )
      .then(() => self.clients.claim())
  );
});

// ─── Fetch ────────────────────────────────────────────────────────────────────
self.addEventListener('fetch', event => {
  const { request } = event;

  // Only handle GET requests.
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // ── Skip: cross-origin (YouTube embeds, external fonts, ipwho.org, etc.) ──
  if (url.origin !== self.location.origin) return;

  // ── Skip: Vite dev-server internals (safe no-op in production) ──
  if (
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/')
  ) return;

  // ── API routes: network-only ──────────────────────────────────────────────
  // App 17 Shoutbox needs live data. If offline, the component's own
  // error/loading state handles the failure gracefully.
  if (url.pathname.startsWith('/api/')) return;

  // ── Hashed production assets: cache-first (immutable) ────────────────────
  // Vite names these /assets/ModuleName-ABCD1234.js / main-ABCD1234.css etc.
  // The hash changes whenever the content changes, so a cached copy is always
  // still valid — no need to revalidate.
  const isHashedAsset =
    /^\/assets\/[^/]+-[a-f0-9]{8,}\.(js|css|woff2?|ttf|otf|png|jpg|jpeg|webp|svg|ico)$/
      .test(url.pathname);

  if (isHashedAsset) {
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached;
        return fetch(request).then(response => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then(c => c.put(request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // ── Everything else: network-first, cache fallback ────────────────────────
  // Tries the network first so the user gets fresh content when online.
  // Falls back to cached copy when offline. Navigation requests that have
  // no cached match fall back to the cached root '/' HTML so React Router
  // can still render the correct page client-side.
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then(c => c.put(request, clone));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;

        // Navigation fallback — serve the cached app shell.
        if (request.mode === 'navigate') {
          const shell = await caches.match('/');
          if (shell) return shell;
        }

        // Last resort offline page.
        return new Response(
          '<!doctype html><html>' +
          '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
          '<title>AWL Creative Suite — Offline</title>' +
          '<style>body{background:#000;color:#ccc;font-family:sans-serif;display:flex;align-items:center;' +
          'justify-content:center;min-height:100vh;margin:0;text-align:center;padding:2rem}' +
          'h2{color:#fff;margin-bottom:1rem}p{color:#aaa;max-width:360px;line-height:1.6}</style></head>' +
          '<body><div><h2>AWL Creative Suite</h2>' +
          '<p>You\'re offline. Open the app once while connected to the internet and it will cache itself ' +
          'for full offline use automatically.</p></div></body></html>',
          { status: 503, headers: { 'Content-Type': 'text/html' } }
        );
      })
  );
});

// ─── Message handler ──────────────────────────────────────────────────────────
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
