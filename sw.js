const CACHE_VERSION = "v104";
const SHELL_CACHE = `sheetkeep-shell-${CACHE_VERSION}`;
const STATIC_CACHE = `sheetkeep-static-${CACHE_VERSION}`;
const RUNTIME_CACHE = `sheetkeep-runtime-${CACHE_VERSION}`;
const ACTIVE_CACHES = [SHELL_CACHE, STATIC_CACHE, RUNTIME_CACHE];

const RELATIVE_SHELL_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/tailwind.css?v=104",
  "./css/style.css?v=104",
  "./js/auth-session.js?v=104",
  "./js/pwa.js?v=104",
  "./js/workspace-utils.js?v=104",
  "./js/note-backgrounds.js?v=104",
  "./js/drive-upload.js?v=104",
  "./js/script.js?v=104",
  "./apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png"
];

const STATIC_ASSET_RE =
  /\.(?:css|js|mjs|png|jpg|jpeg|gif|webp|svg|ico|woff|woff2|ttf|eot|json)$/i;

const EXTERNAL_STATIC_HOSTS = new Set([
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "cdn.jsdelivr.net"
]);

// Let the browser handle Google Apps Script, Firebase Auth, Google Drive, and OneSignal natively without SW interference
const BYPASS_HOSTS = new Set([
  "script.google.com",
  "script.googleusercontent.com",
  "www.googleapis.com",
  "www.gstatic.com",
  "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com",
  "apis.google.com",
  "cdn.onesignal.com",
  "onesignal.com",
  "api.onesignal.com"
]);

function getScopeUrl() {
  if (self.registration && self.registration.scope) {
    return self.registration.scope;
  }
  return new URL("./", self.location.href).href;
}

function resolveScopeAsset(relativePath) {
  return new URL(relativePath, getScopeUrl()).href;
}

function getScopePathPrefix() {
  try {
    return new URL(getScopeUrl()).pathname;
  } catch (_) {
    return "/";
  }
}

function isHtmlRequest(request, url) {
  if (request.mode === "navigate") return true;
  const accept = request.headers.get("accept") || "";
  if (accept.includes("text/html")) return true;
  const scopePrefix = getScopePathPrefix();
  return (
    url.origin === self.location.origin &&
    (url.pathname === scopePrefix ||
      url.pathname === scopePrefix.replace(/\/$/, "") ||
      url.pathname.endsWith(".html"))
  );
}

function isLocalApiRequest(url) {
  if (url.origin !== self.location.origin) return false;
  const scopePrefix = getScopePathPrefix();
  return (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith(scopePrefix + "api/")
  );
}

function isStaticAssetRequest(request, url) {
  if (url.origin === self.location.origin) {
    if (
      url.pathname.endsWith("/sw.js") ||
      url.pathname.endsWith("/service-worker.js") ||
      url.pathname.endsWith("/OneSignalSDKWorker.js") ||
      url.pathname.endsWith("/OneSignalSDKUpdaterWorker.js")
    ) {
      return false;
    }
    return STATIC_ASSET_RE.test(url.pathname);
  }
  return EXTERNAL_STATIC_HOSTS.has(url.hostname);
}

function isNoStoreResponse(response) {
  const cc = (response && response.headers && response.headers.get("cache-control")) || "";
  return cc.toLowerCase().includes("no-store");
}

async function networkFirst(request, cacheName, fallbackUrl, allowCache) {
  try {
    const fetchOpts =
      new URL(request.url).origin === self.location.origin
        ? { cache: "no-cache" }
        : undefined;
    const networkResponse = await fetch(request, fetchOpts);
    if (
      allowCache &&
      networkResponse &&
      networkResponse.ok &&
      !isNoStoreResponse(networkResponse)
    ) {
      const copy = networkResponse.clone();
      caches.open(cacheName).then((cache) => cache.put(request, copy)).catch(() => {});
    }
    return networkResponse;
  } catch (_err) {
    if (allowCache) {
      const cached = await caches.match(request);
      if (cached) return cached;
    }
    if (fallbackUrl) {
      const fallback = await caches.match(fallbackUrl);
      if (fallback) return fallback;
    }
    if (isLocalApiRequest(new URL(request.url))) {
      return new Response(
        JSON.stringify({ success: false, authenticated: false, offline: true, message: "Offline" }),
        {
          status: 503,
          statusText: "Service Unavailable",
          headers: { "Content-Type": "application/json; charset=utf-8" }
        }
      );
    }
    return new Response("Offline", {
      status: 503,
      statusText: "Offline",
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

async function staleWhileRevalidate(request, cacheName, event) {
  const cache = await caches.open(cacheName);
  const cachedResponse = (await cache.match(request)) || (await caches.match(request));

  const networkPromise = fetch(request)
    .then((networkResponse) => {
      if (
        networkResponse &&
        (networkResponse.ok || networkResponse.type === "opaque") &&
        !isNoStoreResponse(networkResponse)
      ) {
        cache.put(request, networkResponse.clone()).catch(() => {});
      }
      return networkResponse;
    })
    .catch(() => null);

  if (cachedResponse) {
    event.waitUntil(networkPromise);
    return cachedResponse;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) return networkResponse;

  return new Response("Offline", {
    status: 503,
    statusText: "Offline",
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.allSettled(
        RELATIVE_SHELL_ASSETS.map((relPath) => {
          const assetUrl = resolveScopeAsset(relPath);
          return fetch(assetUrl, { cache: "no-cache" })
            .then((res) => {
              if (res && res.ok) return cache.put(assetUrl, res);
            })
            .catch(() => {});
        })
      )
    )
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !ACTIVE_CACHES.includes(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.protocol !== "http:" && url.protocol !== "https:") return;

  // Never intercept Google Apps Script requests — avoids SW CORS/302 redirect issues across devices
  if (BYPASS_HOSTS.has(url.hostname)) return;

  // 1. Network-First for HTML documents
  if (isHtmlRequest(request, url)) {
    event.respondWith(
      networkFirst(request, SHELL_CACHE, resolveScopeAsset("./index.html"), true)
    );
    return;
  }

  // 2. Network-First for local /api/* calls (never cache sensitive no-store payloads)
  if (isLocalApiRequest(url)) {
    event.respondWith(networkFirst(request, RUNTIME_CACHE, null, false));
    return;
  }

  // 3. Stale-While-Revalidate for static assets
  if (isStaticAssetRequest(request, url)) {
    event.respondWith(staleWhileRevalidate(request, STATIC_CACHE, event));
  }
});
