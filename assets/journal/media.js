// Large media (photos, legacy ink images, handwriting strokes) lives in IndexedDB.
// localStorage keeps the journal text plus "opmedia:" references, so it stays far below its quota.
// The in-memory state always holds the full values, so rendering, export and snapshots are unchanged.
const MEDIA_DB_NAME = "openpages-media" + (bookId ? "-" + bookId : "");
const MEDIA_STORE = "media";
const MEDIA_REF_PREFIX = "opmedia:v1:";
const MEDIA_INLINE_LIMIT = 2048;
let mediaDbPromise = null;
let mediaStoreAvailable = false;
const persistedMediaIds = new Set();
const mediaWritesInFlight = new Set();
let storedMediaRefs = new Set();
let mediaHydrated = false;
// Missing strokes become empty arrays so the canvas can render. Retain the
// warning independently, so a later export never calls that a complete backup.
let missingBookMedia = false;
const strokeRefCache = new WeakMap();
const dataUrlRefCache = new Map();

function hashMediaValue(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}-${text.length.toString(36)}`;
}

const IMAGE_FIELDS = new Set(["src", "photo", "ink"]);
const STROKE_FIELDS = new Set(["strokes", "left", "right"]);

function isMediaRef(value, key) {
  return typeof value === "string" && value.startsWith(MEDIA_REF_PREFIX)
    && (key === undefined || IMAGE_FIELDS.has(key) || STROKE_FIELDS.has(key));
}

function openMediaDb() {
  if (mediaDbPromise) return mediaDbPromise;
  mediaDbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const request = indexedDB.open(MEDIA_DB_NAME, 1);
      request.addEventListener("upgradeneeded", () => request.result.createObjectStore(MEDIA_STORE));
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => resolve(null));
      request.addEventListener("blocked", () => resolve(null));
    } catch {
      resolve(null);
    }
  });
  return mediaDbPromise;
}

function mediaTransaction(mode, work) {
  return openMediaDb().then((db) => new Promise((resolve, reject) => {
    if (!db) return reject(new Error("IndexedDB unavailable"));
    const transaction = db.transaction(MEDIA_STORE, mode);
    const result = work(transaction.objectStore(MEDIA_STORE));
    transaction.addEventListener("complete", () => resolve(result));
    transaction.addEventListener("error", () => reject(transaction.error));
    transaction.addEventListener("abort", () => reject(transaction.error || new Error("aborted")));
  }));
}

// Serializes state for localStorage, moving large values out into references.
function serializeStateForStorage(snapshot) {
  if (!mediaStoreAvailable) return { json: JSON.stringify(snapshot), refs: new Set(), pending: new Map() };
  const refs = new Set();
  const pending = new Map();
  const reference = (value, id) => {
    refs.add(id);
    if (!persistedMediaIds.has(id)) pending.set(id, value);
    return `${MEDIA_REF_PREFIX}${id}`;
  };
  const json = JSON.stringify(snapshot, (key, value) => {
    if (isMediaRef(value, key)) {
      refs.add(value.slice(MEDIA_REF_PREFIX.length));
      return value;
    }
    if (IMAGE_FIELDS.has(key) && typeof value === "string" && value.length > MEDIA_INLINE_LIMIT && value.startsWith("data:")) {
      if (!dataUrlRefCache.has(value)) dataUrlRefCache.set(value, hashMediaValue(value));
      return reference(value, dataUrlRefCache.get(value));
    }
    if (STROKE_FIELDS.has(key) && Array.isArray(value) && value.length) {
      // Finished strokes never change, so length plus the last stroke identifies an unchanged array.
      const cached = strokeRefCache.get(value);
      if (cached && cached.length === value.length && cached.last === value[value.length - 1]) {
        return cached.id ? reference(value, cached.id) : value;
      }
      const text = JSON.stringify(value);
      const id = text.length > MEDIA_INLINE_LIMIT ? hashMediaValue(text) : "";
      strokeRefCache.set(value, { length: value.length, last: value[value.length - 1], id });
      if (id) return reference(value, id);
    }
    return value;
  });
  return { json, refs, pending };
}

function writePendingMedia(pending) {
  const fresh = [...pending].filter(([id]) => !mediaWritesInFlight.has(id));
  if (!fresh.length) return;
  fresh.forEach(([id]) => mediaWritesInFlight.add(id));
  mediaTransaction("readwrite", (store) => fresh.forEach(([id, value]) => store.put(value, id)))
    .then(() => {
      fresh.forEach(([id]) => persistedMediaIds.add(id));
      fresh.forEach(([id]) => mediaWritesInFlight.delete(id));
      if (hasPendingChanges) flushState();
    })
    .catch((error) => {
      fresh.forEach(([id]) => mediaWritesInFlight.delete(id));
      hasPendingChanges = true;
      setSaveState("error");
      notify(error?.name === "QuotaExceededError" ? "设备空间不足，图片和手写未能保存，请先导出备份" : "图片和手写保存失败，请先导出备份");
    });
}

// Deletes stored media that the last successful save no longer references.
function scheduleMediaCleanup() {
  if (!mediaStoreAvailable || !mediaHydrated) return;
  journalJobs.delay("media-cleanup", 8000, () => {
    const keep = new Set([...storedMediaRefs, ...mediaWritesInFlight]);
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || "";
      for (const match of raw.matchAll(/opmedia:v1:([0-9a-z-]+)/g)) keep.add(match[1]);
    } catch {
      return;
    }
    mediaTransaction("readwrite", (store) => {
      const request = store.openKeyCursor();
      request.addEventListener("success", () => {
        const cursor = request.result;
        if (!cursor) return;
        if (!keep.has(cursor.key)) {
          store.delete(cursor.key);
          persistedMediaIds.delete(cursor.key);
          dataUrlRefCache.forEach((id, value) => { if (id === cursor.key) dataUrlRefCache.delete(value); });
        }
        cursor.continue();
      });
    }).catch(() => {});
  });
}

function visitMediaRefs(target, visit) {
  if (!target || typeof target !== "object") return;
  for (const [key, value] of Object.entries(target)) {
    if (isMediaRef(value, key)) visit(target, key, value);
    // Stroke points never contain nested photo or handwriting references.
    else if (value && typeof value === "object" && !STROKE_FIELDS.has(key)) visitMediaRefs(value, visit);
  }
}

function collectMediaRefs(value) {
  const ids = new Set();
  visitMediaRefs(value, (_, key, ref) => ids.add(ref.slice(MEDIA_REF_PREFIX.length)));
  return ids;
}

function replaceMediaRefs(value, media, missing) {
  visitMediaRefs(value, (parent, key, ref) => {
    parent[key] = resolveMediaRef(ref, media, missing, key);
  });
}

function resolveMediaRef(ref, media, missing, key) {
  const id = ref.slice(MEDIA_REF_PREFIX.length);
  if (media.has(id)) return clonePageValue(media.get(id));
  missing.add(id);
  // Strokes must stay an array for the canvas code; images keep the reference so nothing else is overwritten.
  return STROKE_FIELDS.has(key) ? [] : ref;
}

// Loads referenced media back into the in-memory state before the first render.
async function hydrateStoredMedia() {
  const db = await openMediaDb();
  mediaStoreAvailable = Boolean(db);
  storedMediaRefs = collectMediaRefs(state);
  if (db) navigator.storage?.persist?.().catch(() => {});
  const missing = db ? await resolveMediaInto(state, storedMediaRefs) : null;
  if (!missing) {
    // Never let a temporary read failure turn an unhydrated stroke reference
    // into a permanently empty drawing during the next automatic save.
    mediaStoreAvailable = false;
    if (storedMediaRefs.size) {
      missingBookMedia = true;
      // Rendering may read array methods on the hand-drawn page. Only adjust
      // the in-memory view. flushState protects the original stored references.
      replaceMediaRefs(state, new Map(), new Set());
      window.setTimeout(() => notify("图片和手写暂时读取失败，已暂停自动保存。请先导出可用内容，再刷新页面"), 600);
    }
    return;
  }
  mediaHydrated = true;
  missingBookMedia = missing.size > 0;
  if (missing.size) window.setTimeout(() => notify(`有 ${missing.size} 份图片或手写没有找到，可从备份导入恢复`), 600);
}

// Replaces media references in `target` with the stored values.
// Resolves to the set of ids that were not found, or null when IndexedDB could not be read.
async function resolveMediaInto(target, refs = collectMediaRefs(target)) {
  if (!refs.size) return new Set();
  const media = new Map();
  try {
    await mediaTransaction("readonly", (store) => {
      refs.forEach((id) => {
        const request = store.get(id);
        request.addEventListener("success", () => {
          if (request.result !== undefined) media.set(id, request.result);
        });
      });
    });
  } catch {
    return null;
  }
  media.forEach((_, id) => persistedMediaIds.add(id));
  const missing = new Set();
  replaceMediaRefs(target, media, missing);
  return missing;
}

// Moves media still stored inline in localStorage into IndexedDB on first launch after the upgrade.
function migrateInlineMedia() {
  if (!mediaStoreAvailable) return;
  const raw = localStorage.getItem(STORAGE_KEY) || "";
  if (raw.includes('"data:') || raw.includes('"strokes":[{')) flushState();
}
