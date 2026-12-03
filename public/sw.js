// MR. MOHAMED RADWAN EDUCATION PLATFORM - SERVICE WORKER
// High-Reliability Background Web Push Engine (Windows, Android, macOS, iOS PWA)

const CACHE_NAME = 'mr-radwan-sw-v5';
const PRECACHE_ASSETS = [
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/apple-touch-icon.png',
  '/logo.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Keep live network for all pages, JS bundles & APIs so updates reflect immediately in both browser tabs and installed apps
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_next/')) return;

  if (PRECACHE_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          const networkFetch = fetch(req)
            .then((res) => {
              if (res && res.ok) {
                cache.put(req, res.clone()).catch(() => {});
              }
              return res;
            })
            .catch(() => cached);
          return cached || networkFetch;
        })
      )
    );
  }
});

// Receive real encrypted Web Push payloads even when all tabs/browsers are closed
self.addEventListener('push', (event) => {
  let payload = {
    title: 'منصة مستر محمد رضوان 🌟',
    body: 'لديك تنبيه جديد على المنصة',
    url: '/',
    tag: 'mr_radwan_' + Date.now(),
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    requireInteraction: false,
    data: {},
  };

  try {
    if (event.data) {
      const json = event.data.json();
      payload = { ...payload, ...json };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  const targetUrl = (payload.data && payload.data.url) || payload.url || '/';

  const options = {
    body: payload.body,
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    image: payload.image || undefined,
    dir: 'rtl',
    lang: 'ar',
    tag: payload.tag || 'mr_radwan_' + Date.now(),
    renotify: true,
    requireInteraction: Boolean(payload.requireInteraction),
    vibrate: [160, 80, 160, 80, 220],
    data: {
      ...(payload.data || {}),
      url: targetUrl,
      timestamp: Date.now(),
    },
  };

  const pushWork = (async () => {
    try {
      if (self.navigator && typeof self.navigator.setAppBadge === 'function') {
        await self.navigator.setAppBadge().catch(() => {});
      }
    } catch {}
    await self.registration.showNotification(payload.title, options);
  })();

  event.waitUntil(pushWork);
});

// Handle notification click across Mobile & Desktop (works from cold closed state)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawUrl = (event.notification.data && event.notification.data.url) || '/';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    (async () => {
      try {
        if (self.navigator && typeof self.navigator.clearAppBadge === 'function') {
          await self.navigator.clearAppBadge().catch(() => {});
        }
      } catch {}

      const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of clientList) {
        if ('focus' in client) {
          await client.focus().catch(() => {});
          if ('navigate' in client && targetUrl) {
            return client.navigate(targetUrl).catch(() => {});
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })()
  );
});

// Automatically re-sync subscription if browser rotates keys
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const res = await fetch('/api/notifications/push', { cache: 'no-store' });
        if (!res.ok) return;
        const { publicKey } = await res.json();
        if (!publicKey) return;

        const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
        const base64 = (publicKey + padding).replace(/-/g, '+').replace(/_/g, '/');
        const raw = atob(base64);
        const appKey = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) appKey[i] = raw.charCodeAt(i);

        const newSub = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appKey,
        });

        await fetch('/api/notifications/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'subscribe',
            subscription: newSub.toJSON(),
            platform: 'sw-refresh',
          }),
        });
      } catch {}
    })()
  );
});
