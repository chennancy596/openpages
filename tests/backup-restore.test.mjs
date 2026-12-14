import { loadJournal } from "./helpers/journal.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

const storageKey = "openpages.state.v1";
const day = "2025-04-03";
const backup = { version: 1, selectedDate: day, entries: { [day]: { text: "归档" } } };

function book() {
  const store = new Map(), prompts = [], messages = [];
  const ctx = vm.createContext({
    document: {
      querySelector: () => null, querySelectorAll: () => [],
      createElement: () => ({ content: { textContent: "" } }),
    },
    localStorage: {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
    },
    crypto: webcrypto, setTimeout: () => 0, clearTimeout: () => {},
    confirm: text => { prompts.push(text); return true; },
    report: text => messages.push(text),
  });
  const run = command => vm.runInContext(command, ctx);
  loadJournal(ctx);
  run(`
    syncEntryFromForm = renderRestoredBook = setSaveState = () => {};
    notify = report;
    state.selectedDate = state.calendarFocusDate = "2026-11-18";
    currentEntry().text = "原稿";
    state.unlockedPacks = ["ticket"];
    flushState();
  `);
  const restore = async data => {
    ctx.file = { text: async () => typeof data === "string" ? data : JSON.stringify(data) };
    await run("importData(file)");
  };
  const raw = () => store.get(storageKey);
  return { run, raw, restore, prompts, messages };
}

test("bad files never reach the replace prompt or poison the following save", async () => {
  const { raw, run, restore, prompts } = book();
  const before = raw();
  for (const file of [
    "{", { version: 1, entries: [] }, { version: 1, entries: { "2026-02-30": {} } },
    { version: 1, entries: { [day]: { pageGroups: [null] } } },
    { date: day, entry: { mode: "daily", tasks: [null] } },
  ]) {
    await restore(file);
    assert.equal(raw(), before);
    assert.equal(run("currentEntry().text"), "原稿");
  }
  assert.equal(prompts.length, 0);
  run('currentEntry().text = "仍可书写"; flushState()');
  assert.match(raw(), /仍可书写/);
});

test("text quota, media transaction and rendering failures keep the open and persisted book", async () => {
  for (const failure of ["quota", "media", "render"]) {
    const { raw, run, restore, messages } = book();
    const before = raw();
    if (failure === "quota") run('localStorage.setItem = () => { throw Error("quota"); }');
    if (failure === "media") run('mediaStoreAvailable = true; mediaTransaction = async () => { throw Error("media"); }');
    if (failure === "render") run('renderRestoredBook = () => { if (state.selectedDate === "2025-04-03") throw Error("render"); }');
    await restore({ ...backup, entries: { [day]: { photos: [{ src: "data:image/png;base64," + "A".repeat(3000) }] } } });
    assert.equal(raw(), before, failure);
    assert.equal(run("currentEntry().text"), "原稿");
    assert.equal(run("hasPendingChanges"), false);
    assert.match(messages.at(-1), /原手帐已保留/);
  }
});

test("old single-day files move both calendars and cannot overwrite an existing day", async () => {
  const { raw, run, restore, prompts } = book();
  const page = { date: day, entry: { mode: "daily", text: "旧日页" } };
  await restore(page);
  assert.equal(run("calendarFocusKey()"), day);
  assert.equal(run("currentEntry().text"), "旧日页");
  assert.match(raw(), /原稿/);
  await restore(page);
  assert.equal(prompts.length, 1);
});

test("restoring a version 1 journal keeps existing purchases and only replaces the chosen book", async () => {
  const { raw, run, restore, prompts } = book();
  await restore(backup);
  assert.equal(run("currentEntry().text"), "归档");
  assert.doesNotMatch(raw(), /原稿/);
  assert.deepEqual(JSON.parse(raw()).unlockedPacks, ["ticket"]);
  assert.match(prompts[0], /旧备份，未标注本名/);
});

test("export uses the local export time and book number, keeping the private name out of the filename", () => {
  const { run } = book();
  const file = run(`
    backupBook = () => ({ number: "02", name: "私密手帐" });
    renderBackupStatus = persistState = () => {};
    downloadJson = (data, filename) => { globalThis.file = { data, filename }; };
    exportData();
    file;
  `);
  const exported = new Date(file.data.lastExportedAt);
  const pad = value => String(value).padStart(2, "0");
  const date = [exported.getFullYear(), pad(exported.getMonth() + 1), pad(exported.getDate())].join("-");
  const time = [exported.getHours(), exported.getMinutes(), exported.getSeconds()].map(pad).join("");
  assert.equal(file.filename, `openpages-第02册-${date}-${time}.json`);
  assert.equal(file.data.backupSource.name, "私密手帐");
  assert.equal(run("state.backupSource"), undefined);
});

test("import prompt names the source and destination, cancellation preserves the current book", async () => {
  const { run, raw, restore, prompts } = book();
  const before = raw();
  run("const logPrompt = confirm; confirm = text => { logPrompt(text); return false; };");
  await restore({ ...backup, backupSource: { number: "02", name: "工作记录" } });
  assert.match(prompts[0], /第 02 册「工作记录」/);
  assert.match(prompts[0], /第 01 册「我的手帐」/);
  assert.match(prompts[0], /2025-04-03/);
  assert.match(prompts[0], /2026-11-18/);
  assert.equal(raw(), before);
});

test("a missing photo offers a partial copy, never a false complete-backup date", () => {
  const { run, prompts, messages } = book();
  const file = run(`
    currentEntry().photos = [{ src: "opmedia:v1:missing" }];
    downloadJson = (data, filename) => { globalThis.file = { data, filename }; };
    exportData();
    file;
  `);
  assert.match(prompts[0], /部分备份/);
  assert.match(file.filename, /部分备份\.json$/);
  assert.doesNotMatch(JSON.stringify(file.data), /opmedia:v1:/);
  assert.match(JSON.stringify(file.data), /原稿/);
  assert.match(messages.at(-1), /部分备份/);
  assert.equal(run("state.lastExportedAt"), undefined);
  assert.equal(run("currentEntry().photos[0].src"), "opmedia:v1:missing");
});

test("a backup cannot replace the notebook with another device's media pointers", async () => {
  const { restore, raw, prompts } = book();
  const before = raw();
  await restore({ ...backup, entries: { [day]: { stickers: [{ photo: "opmedia:v1:lost" }] } } });
  assert.equal(raw(), before);
  assert.equal(prompts.length, 0);
});

test("a download error does not advance the backup timestamp", () => {
  const { run, messages } = book();
  run('downloadJson = () => { throw Error("download blocked"); }; exportData()');
  assert.equal(run("state.lastExportedAt"), undefined);
  assert.match(messages.at(-1), /失败/);
});

test("a renamed partial backup explains the missing media before replacing a journal", async () => {
  const { run, restore, prompts, messages } = book();
  const file = run(`
    currentEntry().photos = [{src: "opmedia:v1:missing"}];
    state.lastExportedAt = "2025-07-12T09:00:00.000Z";
    downloadJson = data => { globalThis.copy = data; };
    exportData();
    copy;
  `);
  assert.ok(file.backupSource.partialAt);
  assert.equal(file.lastExportedAt, "2025-07-12T09:00:00.000Z");
  await restore(file);
  assert.match(prompts.at(-1), /部分备份.*缺少/);
  assert.match(messages.at(-1), /部分备份/);
  assert.equal(run("state.lastExportedAt"), file.lastExportedAt);
  assert.equal(run("state.backupSource"), undefined);
});

test("a blank-looking date with a saved version cannot be replaced by a day import", async () => {
  const { run, raw, restore, prompts } = book();
  run(`
    currentEntry().html = currentEntry().text = "";
    currentEntry().versions = [{ id: "kept", savedAt: "2026-10-01", data: { text:"仍要保留" } }];
    flushState();
  `);
  const before = raw();
  await restore({date:"2026-11-18", entry:{mode:"daily",text:"另一份"}});
  assert.equal(raw(), before);
  assert.equal(prompts.length, 0);
});

test("a concurrent edit during media import aborts replacement even with identical save timestamps", async () => {
  const { run, raw, restore, messages } = book();
  run(`
    mediaStoreAvailable = true;
    let resume;
    mediaTransaction = () => new Promise(resolve => { resume = resolve; });
  `);
  const restoring = restore({ ...backup, entries: { [day]: { photos: [{ src: "data:image/png;base64," + "A".repeat(3000) }] } } });
  await new Promise(resolve => setImmediate(resolve));
  run(`
    const other = JSON.parse(localStorage.getItem(STORAGE_KEY));
    other.entries["2026-11-18"].text = "其他窗口正在写";
    localStorage.setItem(STORAGE_KEY, JSON.stringify(other));
    resume();
  `);
  const latest = raw();
  await restoring;
  assert.equal(raw(), latest);
  assert.equal(run("currentEntry().text"), "原稿");
  assert.match(messages.at(-1), /暂停导入/);
});

test("an import that loses its original during rendering never writes the candidate into another tab", async () => {
  const { run, raw, restore } = book();
  run(`
    const other = JSON.parse(localStorage.getItem(STORAGE_KEY));
    other.entries["2026-11-18"].text = "更晚的记录";
    other.lastSavedAt = new Date(Date.now() + 1000).toISOString();
    renderRestoredBook = () => {
      if (state.selectedDate === "2025-04-03") localStorage.setItem(STORAGE_KEY, JSON.stringify(other));
    };
  `);
  await restore(backup);
  assert.equal(raw(), run("JSON.stringify(other)"));
  assert.equal(run("currentEntry().text"), "原稿");
  assert.equal(run("hasPendingChanges"), false);
});

test("duplicate spread IDs are rejected before a backup can conflate unrelated drafts", async () => {
  const { restore, raw, prompts } = book();
  const before = raw();
  await restore({ ...backup, entries: { [day]: {pageGroups: [{id:"dup",text:"第一份"},{id:"dup",text:"第二份"}]} } });
  assert.equal(prompts.length, 0);
  assert.equal(raw(), before);
});

test("missing media only permits a full-book recovery and successful recovery enables saving again", async () => {
  const { run, restore, prompts, raw } = book();
  run("missingBookMedia = true; mediaHydrated = false; mediaStoreAvailable = true;");
  const before = raw();
  await restore({date:day,entry:{mode:"daily",text:"外部日页"}});
  assert.equal(raw(), before);
  assert.equal(prompts.length, 0);
  await restore(backup);
  assert.equal(run("missingBookMedia"), false);
  assert.equal(run('currentEntry().text="恢复后补记"; flushState()'), true);
  assert.match(raw(), /恢复后补记/);
});
