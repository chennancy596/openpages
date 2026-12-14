import { createEmptyEntry } from "../data/schema.js";

const DB_NAME = "techo-openpages";
const DB_VERSION = 1;
const ENTRY_STORE = "entries";
let connection;

function openDb() {
  if (connection) return connection;
  connection = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ENTRY_STORE)) {
        const store = db.createObjectStore(ENTRY_STORE, { keyPath: "date" });
        store.createIndex("updatedAt", "updatedAt");
        store.createIndex("mode", "mode");
        store.createIndex("mood", "mood");
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = db.onclose = () => {
        connection = undefined;
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}

// Enqueue requests synchronously. Only a completed transaction is durable.
async function withStore(mode, enqueue) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(ENTRY_STORE, mode);
    tx.onabort = () => reject(tx.error || new Error("Transaction aborted"));
    try {
      const request = enqueue(tx.objectStore(ENTRY_STORE));
      tx.oncomplete = () => resolve(request?.result);
    } catch (error) {
      // A synchronous put() failure otherwise leaves earlier writes queued.
      tx.abort();
      reject(error);
    }
  });
}

export async function saveEntry(entry) {
  const next = { ...entry, updatedAt: new Date().toISOString() };
  await withStore("readwrite", (store) => store.put(next));
  return next;
}

export async function getEntry(date) {
  const entry = await withStore("readonly", (store) => store.get(date));
  return entry || createEmptyEntry(date);
}

export async function getEntriesByDate(startDate, endDate) {
  if (startDate > endDate) return [];
  const range = IDBKeyRange.bound(startDate, endDate);
  return withStore("readonly", (store) => store.getAll(range));
}

export async function getAllEntries() {
  // The primary key is already ordered by ISO calendar date.
  return withStore("readonly", (store) => store.getAll());
}

export async function deleteEntry(date) {
  return withStore("readwrite", (store) => store.delete(date));
}

export async function exportAllAsJSON() {
  const entries = await getAllEntries();
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), entries }, null, 2);
}

function validEntry(entry) {
  const date = entry?.date;
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = new Date(date);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== date) return false;
  if (typeof entry.title !== "string" && typeof entry.body !== "string") return false;
  const strings = ["title", "body", "focus", "mode", "layout", "stampId", "mood"];
  if (strings.some((key) => entry[key] != null && typeof entry[key] !== "string")) return false;
  if (entry.metrics && Object.values(entry.metrics).some((value) => !Number.isFinite(value))) return false;
  if (entry.week && Object.values(entry.week).some((value) => typeof value !== "string")) return false;
  const lists = { tags: null, tasks: "text", bullets: "text", decorations: "materialId", images: "src" };
  return Object.entries(lists).every(([key, field]) => {
    const list = entry[key];
    if (list === undefined) return true;
    return Array.isArray(list) && list.every((item) => typeof (field ? item?.[field] : item) === "string");
  });
}

export async function importFromJSON(json) {
  const payload = typeof json === "string" ? JSON.parse(json) : json;
  if (!Array.isArray(payload?.entries) || (payload.version !== undefined && payload.version !== 1)) {
    throw new Error("Invalid OpenPages backup");
  }
  const dates = new Set();
  const entries = payload.entries.map((entry) => {
    if (!validEntry(entry) || dates.has(entry.date)) throw new Error("Invalid or duplicate diary entry");
    dates.add(entry.date);
    return { ...createEmptyEntry(entry.date), ...entry };
  });
  await withStore("readwrite", (store) => {
    for (const entry of entries) store.put(entry);
  });
  return entries.length;
}
