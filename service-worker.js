const CACHE_NAME = "openpages-v173-stamps";
const ASSETS = [
  "./",
  "./index.html",
  "./privacypolicy.html",
  "./app.css",
  "./generated/runtime-bridge-v2.js",
  "./packs.js",
  "./app.js",
  "./assets/pack-codes.json",
  "./manifest.webmanifest",
  "./service-worker.js",
  "./assets/icon.png",
  "./assets/weekend/",
  "./assets/weekend/journey.svg",
  "./assets/stamps/",
  "./assets/stamps/book.jpg",
  "./assets/stamps/market.jpg",
  "./assets/stamps/inn.jpg",
  "./assets/icon-192.png",
  "./assets/apple-touch-icon.png",
  "./assets/icon.svg",
  "./assets/page-illustration-kissa.svg",
  "./assets/card-stickers.webp",
  "./assets/openpages-mark.svg",
  "./assets/paper-fiber.png",
  "./assets/linen-weave.png",
  "./assets/cover-grain.png",
  "./assets/washi-paper-fine.png",
  "./assets/desk-cloth-fine.png",
  "./assets/cover-grain-cloth.png",
  "./assets/leather-pebble.png",
];

const CORE_DESTINATIONS = new Set(["document", "script", "style"]);
const CORE_EXTENSIONS = [".html", ".css", ".js"];

function isCoreRequest(request) {
  const url = new URL(request.url);
  return (
    request.mode === "navigate" ||
    CORE_DESTINATIONS.has(request.destination) ||
    CORE_EXTENSIONS.some((extension) => url.pathname.endsWith(extension))
  );
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request, { cache: "no-store" });
    if (response.ok) await cache.put(request, response.clone()).catch(() => {});
    return response;
  } catch {
    const cached = (await cache.match(request)) || (await cache.match(request, { ignoreSearch: true }));
    if (cached) return cached;
    if (request.mode === "navigate") return (await cache.match("./index.html")) || Response.error();
    return Response.error();
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch {
    return Response.error();
  }
}

// Retry a missed code against the current file. Never report a stale offline copy as fresh.
async function refreshPackCodes(request) {
  const response = await fetch(request, { cache: "no-store" });
  if (response.ok) {
    const data = await response.clone().json();
    if (["washi", "ribbon", "ticket", "flora", "all"].every(id => Array.isArray(data?.packs?.[id]))) {
      try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      } catch {
        // The current redemption can proceed even with no space for a cache update.
      }
    }
  }
  return response;
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("openpages-") && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  if (event.request.cache === "no-store" && new URL(event.request.url).pathname.endsWith("/assets/pack-codes.json")) {
    event.respondWith(refreshPackCodes(event.request).catch(() => Response.error()));
    return;
  }
  event.respondWith(isCoreRequest(event.request) ? networkFirst(event.request) : cacheFirst(event.request));
});
