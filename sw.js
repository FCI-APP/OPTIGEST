/* ==========================================================================
   OPTIGEST v3.0 — Service Worker Network-First & Auto-Update (Mobile / PWA)
   - skipWaiting() + clients.claim() pour activer immédiatement chaque nouvelle version
   - Stratégie Network-First sans cache obsolète pour HTML / JS / CSS
   - Repli cache uniquement en mode hors-ligne complet
   - Laisse passer directement Firebase/Firestore, API Gemini, version.json et assets/
   ========================================================================== */

const APP_VERSION = '20261230-46';
const CACHE_NAME = 'optigest-shell-' + APP_VERSION;

self.addEventListener('install', function (event) {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (keys) {
        return Promise.all(
          keys
            .filter(function (key) {
              return key !== CACHE_NAME;
            })
            .map(function (oldKey) {
              return caches.delete(oldKey);
            })
        );
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

self.addEventListener('message', function (event) {
  if (!event || !event.data) {
    return;
  }
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data.type === 'CLEAR_CACHES') {
    event.waitUntil(
      caches.keys().then(function (keys) {
        return Promise.all(
          keys.map(function (k) {
            return caches.delete(k);
          })
        );
      })
    );
  }
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (!req || req.method !== 'GET') {
    return;
  }

  var url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Ne jamais intercepter les domaines externes (Firebase, Firestore, Gemini, CDN)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Laisser version.json et les images statiques (déjà versionnées via ?v=...) passer directement au réseau
  if (
    url.pathname.endsWith('/version.json') ||
    url.pathname === '/version.json' ||
    url.pathname.indexOf('/assets/') !== -1 ||
    req.destination === 'image'
  ) {
    return;
  }

  // Stratégie Network-First pour les documents HTML, scripts JS et feuilles CSS
  var isAppShellAsset =
    req.mode === 'navigate' ||
    req.destination === 'document' ||
    req.destination === 'script' ||
    req.destination === 'style';

  if (!isAppShellAsset) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then(function (networkResponse) {
        if (networkResponse && networkResponse.ok && networkResponse.type === 'basic') {
          var copy = networkResponse.clone();
          caches
            .open(CACHE_NAME)
            .then(function (cache) {
              cache.put(req, copy).catch(function () {});
            })
            .catch(function () {});
        }
        return networkResponse;
      })
      .catch(function () {
        return caches.match(req).then(function (cached) {
          if (cached) {
            return cached;
          }
          if (req.mode === 'navigate') {
            return caches.match('./index.html') || caches.match('./');
          }
          return new Response('', { status: 503, statusText: 'Offline' });
        });
      })
  );
});
