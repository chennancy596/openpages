// Bump with the journal entry points in index.html. Each deployment owns its cache,
// even when several copies of OpenPages share a GitHub Pages origin.
const RELEASE = "20261215-guard1";
const SCOPE = self.registration.scope;
const CACHE_PREFIX = `openpages:${SCOPE}:`;
const CACHE_NAME = CACHE_PREFIX + RELEASE + (self.JOURNAL_BUNDLE ? "-web" : "");
const PACK_CODES = "./assets/pack-codes.json";
const JOURNAL_MODULES = [
  "scheduler", "catalog", "pages", "media", "backup-validation", "recovery", "storage", "book", "calendar", "editor", "collections",
  "review", "history", "health", "stickers", "stationery", "marks", "ink", "sharing",
  "backup", "appearance", "notebooks", "workspace", "session",
];
const ASSETS = [
  "./",
  "./privacypolicy.html",
  `./app.css?v=${RELEASE}`,
  `./assets/journal/settings.css?v=${RELEASE}`,
  `./assets/journal/controls.css?v=${RELEASE}`,
  `./assets/journal/ink-controls.css?v=${RELEASE}`,
  `./assets/journal/page-actions.css?v=${RELEASE}`,
  `./assets/journal/backup-actions.css?v=${RELEASE}`,
  `./assets/journal/refinements.css?v=${RELEASE}`,
  "./generated/runtime-bridge-v2.js?v=20260715-studio23-final",
  "./packs.js?v=20261212-journal3",
  ...(self.JOURNAL_BUNDLE
    ? [`./generated/journal.js?v=${RELEASE}`]
    : [...JOURNAL_MODULES.map(name => `./assets/journal/${name}.js?v=${RELEASE}`), `./app.js?v=${RELEASE}`]),
  PACK_CODES,
  "./manifest.webmanifest",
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
  "./assets/page-illustration-atelier.svg",
  "./assets/page-illustration-botanical.svg",
  "./assets/page-illustration-kissa.svg",
  "./assets/page-illustration-night.svg",
  "./assets/page-illustration-seasonal.svg",
  "./assets/page-illustration-travel.svg",
  "./assets/card-stickers.webp",
  "./assets/openpages-mark.svg",
  "./assets/paper-fiber.png",
  "./assets/cover-grain.png",
  "./assets/washi-paper-fine.png",
  "./assets/desk-cloth-fine.png",
  "./assets/cover-grain-cloth.png",
  "./assets/leather-pebble.png",
];
const assetURLs = new Set(ASSETS.map(path => new URL(path, SCOPE).href));

async function installRelease() {
  const cache = await caches.open(CACHE_NAME);
  // addAll is atomic. Keep the previous worker active if any dependency fails.
  await cache.addAll([...assetURLs].map(url => new Request(url, { cache: "reload" })));
  const index = await cache.match(SCOPE);
  const html = await index.text();
  const entries = ASSETS.filter(path => path.includes("?v="));
  if (!entries.every(path => html.includes(`"${path}"`))) {
    throw new Error("OpenPages index and worker releases differ");
  }
  // Some static hosts send the HTML fallback with status 200 for missing scripts.
  await Promise.all(entries.map(async path => {
    const entry = await cache.match(new URL(path, SCOPE).href);
    if (!entry || /text\/html/i.test(entry.headers.get("Content-Type"))) {
      throw new Error(`Missing OpenPages asset: ${path}`);
    }
  }));
  await self.skipWaiting();
}

async function activateRelease() {
  try {
    const keys = await caches.keys();
    const obsolete = keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME);
    const legacy = "openpages-v173-stamps";
    if (keys.includes(legacy) && await caches.match(SCOPE, { cacheName: legacy })) obsolete.push(legacy);
    await Promise.all(obsolete.map(key => caches.delete(key)));
  } catch {
    // Cleanup is optional if browser storage becomes unavailable.
  }
  await self.clients.claim();
}

async function releaseAsset(request, url) {
  // Read only this release. Updating individual scripts could mix incompatible versions.
  try {
    const cached = await caches.match(url, { cacheName: CACHE_NAME });
    if (cached) return cached;
  } catch {
    // A browser may disable Cache Storage after installation.
  }
  return fetch(request, { cache: "no-store" });
}

// A fresh redemption check must never fall back to old codes.
async function refreshPackCodes(request) {
  const response = await fetch(request, { cache: "no-store" });
  if (!response.ok) return response;
  const data = await response.clone().json();
  if (["washi", "ribbon", "ticket", "flora", "all"].every(id => Array.isArray(data?.packs?.[id]))) {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone());
    } catch {
      // The current redemption can proceed even with no space for a cache update.
    }
  }
  return response;
}

self.addEventListener("install", event => event.waitUntil(installRelease()));
self.addEventListener("activate", event => event.waitUntil(activateRelease()));
self.addEventListener("fetch", event => {
  const { request } = event;
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  url.hash = "";
  if (request.mode === "navigate") {
    url.search = "";
    url.pathname = url.pathname.replace(/\/index\.html$/, "/");
  }
  if (!assetURLs.has(url.href)) return;
  const refresh = request.cache === "no-store" && url.href === new URL(PACK_CODES, SCOPE).href;
  const task = refresh ? refreshPackCodes(request) : releaseAsset(request, url.href);
  event.respondWith(task.catch(() => Response.error()));
});
