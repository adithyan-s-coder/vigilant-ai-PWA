/* sw.js — VIGILANT AI Progressive Web App Service Worker
 * Versioned caches:
 *   - vigilant-ai-v4-shell   (precached HTML, CSS, JS, vendor Chart.js, icons, offline.html)
 *   - vigilant-ai-v4-runtime (cache-first external CDN assets e.g. Font Awesome)
 *   - vigilant-ai-v4-api     (network-first GET /api/* fallback; NEVER /api/auth/* or mutations)
 *
 * Caching strategies:
 *   - Static assets: Cache-first (falls back to network and stores response)
 *   - GET /api/* (non-auth): Network-first with timeout -> cached fallback
 *   - HTML navigations: Network-first -> cached page -> /offline.html
 *   - POST/PUT/PATCH/DELETE and /api/auth/*: Network-only (never cached)
 */

const CACHE_VERSION = "vigilant-ai-v4";
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const API_CACHE = `${CACHE_VERSION}-api`;

const OFFLINE_URL = "/offline.html";

const PRECACHE_URLS = [
  "/",
  "/login.html",
  "/dashboard.html",
  "/assets.html",
  "/asset-detail.html",
  "/data.html",
  "/predictions.html",
  "/intervention-windows.html",
  "/maintenance.html",
  "/alerts.html",
  "/analytics.html",
  "/simulation.html",
  "/settings.html",
  "/offline.html",
  "/manifest.json",
  "/favicon.svg",
  "/css/style.css",
  "/css/responsive.css",
  "/css/pwa.css",
  "/js/pwa.js",
  "/js/offline-queue.js",
  "/js/api.js",
  "/js/auth.js",
  "/js/vendor/chart.umd.min.js",
  "/js/dashboard.js",
  "/js/assets.js",
  "/js/asset-detail.js",
  "/js/data.js",
  "/js/predictions.js",
  "/js/intervention.js",
  "/js/maintenance.js",
  "/js/alerts.js",
  "/js/analytics.js",
  "/js/simulation.js",
  "/js/settings.js",
  "/icons/vigilant-logo-96.png",
  "/icons/vigilant-logo-180.png",
  "/icons/vigilant-logo-192.png",
  "/icons/vigilant-logo-512.png",
  "/icons/vigilant-logo-maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: "reload" })).catch(() => null)
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  const validCaches = new Set([SHELL_CACHE, RUNTIME_CACHE, API_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !validCaches.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") {
    self.skipWaiting();
  } else if (data.type === "CLEAR_API_CACHE") {
    event.waitUntil(caches.delete(API_CACHE));
  }
});

function isStaticAsset(url) {
  return /\.(?:css|js|svg|png|jpg|jpeg|webp|gif|ico|woff2?|ttf|eot)$/i.test(url.pathname);
}

/* ---------------- Strategy 1: Cache-First (Static Assets) ---------------- */
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached =
    (await cache.match(request)) ||
    (await caches.match(request, { ignoreSearch: true }));
  if (cached) {
    return cached;
  }
  try {
    const response = await fetch(request);
    if (response && (response.ok || response.type === "opaque")) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

/* ---------------- Strategy 2: Network-First w/ Cache Fallback (GET /api/*) ---------------- */
async function networkFirstApi(request, timeoutMs = 5000) {
  const cache = await caches.open(API_CACHE);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(request, { signal: controller.signal });
    clearTimeout(timer);
    if (response && response.ok && response.type === "basic") {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    clearTimeout(timer);
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
    return new Response(
      JSON.stringify({
        detail: "Offline - no saved data available for this request yet.",
        offline: true,
      }),
      {
        status: 503,
        headers: {
          "Content-Type": "application/json",
          "X-PWA-Offline": "1",
        },
      }
    );
  }
}

/* ---------------- Strategy 3: Network-First Navigation w/ offline.html ---------------- */
async function handleNavigation(request) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(SHELL_CACHE);
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (err) {
    const cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    const offline = await caches.match(OFFLINE_URL, { ignoreSearch: true });
    if (offline) return offline;
    return new Response("Offline - please check your connection and try again.", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  // Never cache POST, PUT, PATCH, DELETE or other non-GET requests
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (!url.protocol.startsWith("http")) return;

  // Never intercept or cache the Service Worker script or manifest itself
  if (url.origin === self.location.origin && (url.pathname === "/sw.js" || url.pathname === "/manifest.json")) {
    return;
  }

  // Same-origin API calls: strictly skip /api/auth/* and /api/health
  if (url.origin === self.location.origin && url.pathname.startsWith("/api/")) {
    if (
      url.pathname.startsWith("/api/auth/") ||
      url.pathname === "/api/health"
    ) {
      return;
    }
    event.respondWith(networkFirstApi(request));
    return;
  }

  // HTML page navigations
  if (
    request.mode === "navigate" ||
    (request.headers.get("accept") || "").includes("text/html")
  ) {
    if (url.origin === self.location.origin) {
      event.respondWith(handleNavigation(request));
    }
    return;
  }

  // Same-origin static assets & manifest: cache-first
  if (
    url.origin === self.location.origin &&
    (isStaticAsset(url) || url.pathname === "/manifest.json")
  ) {
    event.respondWith(cacheFirst(request, SHELL_CACHE));
    return;
  }

  // External CDN assets (Font Awesome CSS/fonts): cache-first
  if (
    url.hostname === "cdnjs.cloudflare.com" ||
    url.hostname === "fonts.googleapis.com" ||
    url.hostname === "fonts.gstatic.com"
  ) {
    event.respondWith(cacheFirst(request, RUNTIME_CACHE));
  }
});

/* ---------------- Web Push support ---------------- */
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    payload = { body: event.data ? event.data.text() : "New alert from VIGILANT AI" };
  }
  const title = payload.title || "VIGILANT AI Alert";
  const options = {
    body: payload.body || "A monitored machine requires attention.",
    icon: payload.icon || "/icons/vigilant-logo-192.png",
    badge: payload.badge || "/icons/vigilant-logo-192.png",
    tag: payload.tag || "vigilant-alert",
    renotify: true,
    vibrate: [180, 90, 180],
    data: { url: payload.url || "/alerts.html" },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

/* ---------------- Notification Click Handler (preserved) ---------------- */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification.data && event.notification.data.url) || "/alerts.html";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            if ("navigate" in client) {
              client.navigate(targetUrl).catch(() => {});
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});
