import test from "node:test";
import assert from "node:assert/strict";
import { createEmptyEntry } from "../src/data/schema.js";

// Observe the store's transaction boundaries without a browser dependency in CI.
async function setup(t) {
  const stats = { opens: 0, closes: 0, writes: 0, aborts: 0, ranges: [] };
  const records = new Map();
  const db = {
    close() { stats.closes++; },
    transaction(_, mode) {
      if (mode === "readwrite") stats.writes++;
      const staged = [];
      const tx = {
        objectStore() {
          return {
            put(entry) { staged.push(structuredClone(entry)); },
            get(key) { return { result: records.get(key) }; },
            getAll(range) {
              stats.ranges.push(range);
              return { result: Array.from(records.values()) };
            },
          };
        },
        abort() {
          stats.aborts++;
          tx.aborted = true;
        },
      };
      queueMicrotask(() => {
        if (tx.aborted) return tx.onabort();
        for (const record of staged) records.set(record.date, record);
        tx.oncomplete();
      });
      return tx;
    },
  };
  globalThis.IDBKeyRange = { bound: (from, to) => ({ from, to }) };
  globalThis.indexedDB = {
    open() {
      stats.opens++;
      const request = { result: db };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  t.after(() => {
    delete globalThis.indexedDB;
    delete globalThis.IDBKeyRange;
  });
  const store = await import(`../src/store/db.js?test=${encodeURIComponent(t.name)}`);
  return { stats, db, store, records };
}

test("React date reads share a connection, use a bounded key range and recover after version changes", async (t) => {
  const { store, db, stats } = await setup(t);
  const from = "2026-09-28", to = "2026-11-08";
  await Promise.all([store.getEntry(from), store.getEntriesByDate(from, to)]);
  assert.deepEqual(await store.getEntriesByDate(to, from), []);
  assert.deepEqual(stats.ranges, [{ from, to }]);
  assert.equal(stats.opens, 1);
  db.onversionchange();
  assert.equal(stats.closes, 1);
  await store.getEntry(to);
  assert.equal(stats.opens, 2);
});

test("React backup round trips preserve timestamps and use one transaction for every page", async (t) => {
  const { store, stats } = await setup(t);
  const entries = [createEmptyEntry("2024-02-29"), createEmptyEntry("2024-03-01")];
  entries[0].updatedAt = "2024-02-29T11:00:00.000Z";
  entries[1].tasks = [{ id: "t1", text: "订票", done: false }];
  assert.equal(await store.importFromJSON(JSON.stringify({ version: 1, entries })), 2);
  assert.equal(stats.writes, 1);
  const backup = JSON.parse(await store.exportAllAsJSON());
  assert.equal(backup.version, 1);
  assert.deepEqual(backup.entries, entries);
});

test("React invalid dates, duplicate days and malformed lists fail before a write", async (t) => {
  const { store, stats } = await setup(t);
  const first = createEmptyEntry("2026-02-25");
  const second = createEmptyEntry("2026-02-26");
  for (const invalid of [first, null, { ...second, tasks: [null] }, { ...second, date: "2026-02-29" }, { ...second, metrics: { stress: {} } }]) {
    await assert.rejects(store.importFromJSON({ entries: [first, invalid] }));
  }
  await assert.rejects(store.importFromJSON({ version: 2, entries: [first] }));
  assert.equal(stats.writes, 0);
});

test("React aborts queued writes when a later put throws synchronously", async (t) => {
  const { store, stats, records } = await setup(t);
  const first = createEmptyEntry("2026-02-25");
  const second = createEmptyEntry("2026-02-26");
  second.uncloneable = () => {};
  await assert.rejects(store.importFromJSON({ entries: [first, second] }));
  assert.equal(stats.aborts, 1);
  assert.equal(records.size, 0);
});
