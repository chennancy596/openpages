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
const mediaWritesInFlight = new Map();
const retiredMediaIds = new Set();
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
    let result;
    transaction.addEventListener("complete", () => resolve(result));
    transaction.addEventListener("abort", () => reject(transaction.error || new Error("aborted")));
    try {
      result = work(transaction.objectStore(MEDIA_STORE));
    } catch (error) {
      // A synchronous put failure must also roll back earlier requests in this batch.
      transaction.abort();
      reject(error);
    }
  }));
}

// Plain books can use the native encoder without a callback per field. Walk
// the JSON data, including versions and trash, without building a second JSON
// string for the first large photo. Ambiguous content takes the full codec.
function mayContainMedia(record) {
  for (const key in record) {
    const value = record[key];
    if (typeof value === "string") {
      if (value.startsWith(MEDIA_REF_PREFIX) || value.startsWith("data:")) return true;
    } else if (value && typeof value === "object") {
      if (Array.isArray(value) && !value.length) continue;
      if (STROKE_FIELDS.has(key) || mayContainMedia(value)) return true;
    }
  }
  return false;
}

// Serializes state for localStorage, moving large values out into references.
function serializeStateForStorage(snapshot) {
  const refs = new Set();
  const pending = new Map();
  if (!mediaStoreAvailable || (!storedMediaRefs.size && !mediaWritesInFlight.size && !mayContainMedia(snapshot))) {
    return { json: JSON.stringify(snapshot), refs, pending };
  }
  const reference = (value, id) => {
    refs.add(id);
    // The transaction may start after the next pen stroke. Freeze the array
    // for this hash, once per new value, without copying stored handwriting.
    if (!persistedMediaIds.has(id) && !pending.has(id)) {
      pending.set(id, Array.isArray(value) ? clonePageValue(value) : value);
    }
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

// Imports and autosaves can share an outstanding transaction for the same bytes.
async function storeMediaBatch(pending) {
  const fresh = new Map();
  const waiting = new Set();
  for (const [id, value] of pending) {
    const write = mediaWritesInFlight.get(id);
    if (write) waiting.add(write);
    else if (!persistedMediaIds.has(id)) fresh.set(id, value);
  }
  if (fresh.size) {
    const write = mediaTransaction("readwrite", store => {
      for (const [id, value] of fresh) store.put(value, id);
    }).then(() => {
      for (const id of fresh.keys()) {
        persistedMediaIds.add(id);
        // An abandoned import must not strand its uncommitted bytes forever.
        retiredMediaIds.add(id);
      }
    }).finally(() => {
      for (const id of fresh.keys()) mediaWritesInFlight.delete(id);
    });
    for (const id of fresh.keys()) mediaWritesInFlight.set(id, write);
    waiting.add(write);
  }
  await Promise.all(waiting);
}

async function writePendingMedia(pending) {
  try {
    await storeMediaBatch(pending);
  } catch (error) {
    // The photo may already have been removed and that change saved.
    if (!hasPendingChanges) return;
    setSaveState("error");
    notify(error?.name === "QuotaExceededError" ? "设备空间不足，图片和手写未能保存，请先导出备份" : "图片和手写保存失败，请先导出备份");
    return;
  }
  commitPendingState();
}

// Only retire IDs this book actually dropped. An unreferenced key in the
// database can belong to an import another window is still preparing.
function recordMediaCommit(refs, { external = false } = {}) {
  for (const id of storedMediaRefs) {
    if (refs.has(id)) continue;
    if (external) persistedMediaIds.delete(id);
    else retiredMediaIds.add(id);
  }
  for (const id of refs) retiredMediaIds.delete(id);
  storedMediaRefs = refs;
  missingBookMedia = false;
  mediaHydrated = mediaStoreAvailable;
  scheduleMediaCleanup();
}

function scheduleMediaCleanup() {
  if (!mediaStoreAvailable || !mediaHydrated || !retiredMediaIds.size) return;
  journalJobs.delay("media-cleanup", 8000, () => {
    mediaTransaction("readwrite", store => {
      // Recheck the durable book inside the transaction, not when queuing it.
      if (hasPendingChanges || localStorage.getItem(STORAGE_KEY) !== lastStoredJournal) return;
      for (const id of retiredMediaIds) {
        if (mediaWritesInFlight.has(id)) continue;
        retiredMediaIds.delete(id);
        if (storedMediaRefs.has(id)) continue;
        store.delete(id);
        // A later retry can safely rewrite the bytes if this transaction aborts.
        persistedMediaIds.delete(id);
      }
      for (const [value, id] of dataUrlRefCache) {
        if (!persistedMediaIds.has(id)) dataUrlRefCache.delete(value);
      }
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
  missingBookMedia = missing.size > 0;
  mediaHydrated = !missingBookMedia;
  if (missingBookMedia) window.setTimeout(() => notify(`有 ${missing.size} 份图片或手写没有找到，已暂停保存。请刷新重试或从完整备份恢复`), 600);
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
  if (!mediaStoreAvailable || !mediaHydrated) return;
  const raw = lastStoredJournal || "";
  if (raw.includes('"data:') || raw.includes('"strokes":[{')) flushState();
}
