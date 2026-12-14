import { loadJournal } from "./helpers/journal.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

const STORAGE_KEY = "openpages.state.v1";

// One browser origin: windows share `store`, each window gets its own app instance.
function windowOn(store) {
  const nodes = new Map();
  for (const id of ["saveState", "saveNowButton", "lastSavedTime", "saveDetailsNote"]) {
    nodes.set(`#${id}`, { dataset: {}, textContent: "", setAttribute() {} });
  }
  const timers = new Map();
  let timerId = 0;
  const context = vm.createContext({
    document: {
      querySelector: (selector) => nodes.get(selector) || null,
      querySelectorAll: () => [],
      createElement: () => ({ content: { textContent: "" } }),
    },
    localStorage: {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, value) => store.set(key, String(value)),
      removeItem: (key) => store.delete(key),
    },
    crypto: webcrypto,
    setTimeout: (callback) => { timers.set(++timerId, callback); return timerId; },
    clearTimeout: (id) => timers.delete(id),
  });
  const run = (code) => vm.runInContext(code, context);
  loadJournal(context);
  // Rendering needs the full page; these tests only look at the journal data.
  run(`
    journalAppearance.applyGlobalSettings = syncEntryFromForm = () => {};
    for (const name of ["loadEntryIntoForm", "renderPageGroupNavigation", "renderCalendar",
      "renderStats", "renderPageHistory", "renderTrash", "renderBackupStatus"]) {
      globalThis[name] = () => {};
    }
    notify = () => {};
  `);
  return { run, flushTimers: () => { const pending = [...timers.values()]; timers.clear(); pending.forEach((fn) => fn()); } };
}

const textOf = (store, key) => JSON.parse(store.get(STORAGE_KEY)).entries[key]?.text;

function write(window, key, text) {
  window.run(`
    state.selectedDate = ${JSON.stringify(key)};
    currentEntry().text = ${JSON.stringify(text)};
    currentEntry().html = ${JSON.stringify(text)};
    persistState();
    flushState();
  `);
}

test("a save from a stale window keeps the pages another window wrote", () => {
  const store = new Map();
  const first = windowOn(store);
  const second = windowOn(store);
  write(first, "2026-10-16", "第一个窗口的今天");
  // The second window never saw that save (no storage event) and writes another day.
  write(second, "2026-10-15", "第二个窗口的昨天");
  assert.equal(textOf(store, "2026-10-16"), "第一个窗口的今天");
  assert.equal(textOf(store, "2026-10-15"), "第二个窗口的昨天");
});

test("an idle window adopts another window's save but stays on its own date", () => {
  const store = new Map();
  const first = windowOn(store);
  const second = windowOn(store);
  second.run('state.selectedDate = "2026-10-01"; state.calendarFocusDate = "2026-10-01";');
  write(first, "2026-10-16", "来自另一个窗口");
  second.run(`handleExternalStorageChange({ key: ${JSON.stringify(STORAGE_KEY)}, newValue: localStorage.getItem(${JSON.stringify(STORAGE_KEY)}) })`);
  assert.equal(second.run('state.entries["2026-10-16"].text'), "来自另一个窗口");
  assert.equal(second.run("state.selectedDate"), "2026-10-01");
  assert.equal(second.run("hasPendingChanges"), false);
});

test("a window with unsaved edits keeps them and writes them on top of the other window's save", () => {
  const store = new Map();
  const first = windowOn(store);
  const second = windowOn(store);
  second.run('state.selectedDate = "2026-10-15"; currentEntry().text = "还没保存的补记"; persistState();');
  write(first, "2026-10-16", "另一个窗口的今天");
  second.run(`handleExternalStorageChange({ key: ${JSON.stringify(STORAGE_KEY)}, newValue: localStorage.getItem(${JSON.stringify(STORAGE_KEY)}) })`);
  assert.equal(second.run('state.entries["2026-10-15"].text'), "还没保存的补记");
  second.flushTimers();
  assert.equal(textOf(store, "2026-10-15"), "还没保存的补记");
  assert.equal(textOf(store, "2026-10-16"), "另一个窗口的今天");
});

test("importing a backup still replaces the journal instead of merging old pages back", () => {
  const store = new Map();
  const window = windowOn(store);
  write(window, "2026-10-16", "旧记录");
  window.run(`
    state = normalizeState({ version: 1, entries: { "2026-01-01": { text: "备份里的一页" } } });
    flushState();
  `);
  const entries = JSON.parse(store.get(STORAGE_KEY)).entries;
  assert.equal(entries["2026-01-01"].text, "备份里的一页");
  assert.equal(entries["2026-10-16"]?.text ?? "", "");
});

test("the first edit of a written page keeps the earlier content, at most every 30 minutes", () => {
  const store = new Map();
  const window = windowOn(store);
  write(window, "2026-10-16", "原来的内容");
  window.run("autoVersionTimes.clear();");
  window.run('currentEntry().text = "改坏了"; persistState(); currentEntry().text = "又改了一次"; persistState();');
  const versions = window.run("currentEntry().versions.map((version) => [version.kind, version.data.text])");
  assert.deepEqual(JSON.parse(JSON.stringify(versions)), [["auto", "原来的内容"]]);
});

test("restoring a version first keeps the current content, so it can be undone", () => {
  const store = new Map();
  const window = windowOn(store);
  write(window, "2026-10-16", "原来的内容");
  window.run('autoVersionTimes.clear(); currentEntry().text = "改坏了"; persistState();');
  window.run("restoreEntryVersion(currentEntry().versions[0].id);");
  assert.equal(window.run("currentEntry().text"), "原来的内容");
  const kinds = window.run("currentEntry().versions.map((version) => version.kind + ':' + version.data.text).join('|')");
  assert.equal(kinds, "auto:原来的内容|restore:改坏了");
});

test("automatic versions are capped and expire; hand-saved ones are kept", () => {
  const window = windowOn(new Map());
  const result = window.run(`
    const old = new Date(Date.now() - 40 * 86_400_000).toISOString();
    const now = new Date().toISOString();
    const versions = [
      { id: "expired", kind: "auto", savedAt: old, data: {} },
      { id: "manual-old", savedAt: old, data: {} },
      ...Array.from({ length: 8 }, (_, index) => ({ id: "auto-" + index, kind: "auto", savedAt: now, data: {} })),
    ];
    pruneVersions(versions).map((version) => version.id).join(",");
  `);
  assert.equal(result, "manual-old,auto-2,auto-3,auto-4,auto-5,auto-6,auto-7");
});

test("the cover shows on every launch by default and follows the setting", () => {
  const store = new Map();
  const window = windowOn(store);
  assert.equal(window.run("shouldShowCover()"), true);
  window.run("rememberCoverOpened();");
  assert.equal(window.run("shouldShowCover()"), true);
  window.run('state.coverDisplay = "daily";');
  window.run("rememberCoverOpened();");
  assert.equal(window.run("shouldShowCover()"), false);
  store.set("openpages.cover.openedOn", "2020-01-01");
  assert.equal(window.run("shouldShowCover()"), true);
  window.run('state.coverDisplay = "never";');
  assert.equal(window.run("shouldShowCover()"), false);
  window.run('state.coverDisplay = "always"; rememberCoverOpened();');
  assert.equal(window.run("shouldShowCover()"), true);
});

test("two tabs editing different spreads on one date keep both changes", () => {
  const store = new Map();
  const seed = windowOn(store);
  const day = "2026-12-12";
  write(seed, day, "原第一页");
  seed.run(`
    const secondPage = createEntry(state.selectedDate);
    secondPage.text = "原续页";
    currentEntry().pageGroups.push(capturePageGroup(secondPage));
    flushState();
  `);
  const first = windowOn(store);
  const second = windowOn(store);
  second.run("commitPageGroup(1)");
  write(first, day, "窗口甲的第一组");
  write(second, day, "窗口乙的第二组");
  const saved = JSON.parse(store.get(STORAGE_KEY)).entries[day];
  assert.deepEqual(saved.pageGroups.map(group => group.text), ["窗口甲的第一组", "窗口乙的第二组"]);
  assert.equal(saved.activePageGroup, 1);
  assert.equal(saved.text, "窗口乙的第二组");
});

test("a simultaneous change to the same spread becomes a second recoverable page", () => {
  const store = new Map();
  const day = "2026-12-12";
  write(windowOn(store), day, "两边的原稿");
  const first = windowOn(store);
  const second = windowOn(store);
  write(first, day, "窗边的雨");
  write(second, day, "山下的花");
  const pages = JSON.parse(store.get(STORAGE_KEY)).entries[day].pageGroups;
  assert.deepEqual(pages.map(group => group.text), ["山下的花", "窗边的雨"]);
  assert.notEqual(pages[0].id, pages[1].id);
  assert.equal(second.run("flushState()"), true);
  assert.equal(JSON.parse(store.get(STORAGE_KEY)).entries[day].pageGroups.length, 2);
});

test("a stale window retains a new continuation with text but no unfinished inputs", () => {
  const store = new Map();
  const day = "2026-12-12";
  write(windowOn(store), day, "第一页");
  const first = windowOn(store);
  const stale = windowOn(store);
  first.run(`
    const fresh = createEntry(state.selectedDate);
    fresh.text = "新增续页";
    currentEntry().pageGroups.push(capturePageGroup(fresh));
    flushState();
  `);
  write(stale, day, "补写的正文");
  const pages = JSON.parse(store.get(STORAGE_KEY)).entries[day].pageGroups;
  assert.deepEqual(pages.map(page => page.text), ["补写的正文", "新增续页"]);
});

test("a stale tab waits for remote handwriting before merging and saving", async () => {
  const store = new Map();
  const first = windowOn(store);
  const second = windowOn(store);
  write(first, "2026-10-16", "远端手写");
  const remote = JSON.parse(store.get(STORAGE_KEY));
  const page = remote.entries["2026-10-16"];
  page.marks.right = page.pageGroups[0].marks.right = "opmedia:v1:ink";
  store.set(STORAGE_KEY, JSON.stringify(remote));
  second.run(`
    let finish;
    let inflight;
    const sync = syncExternalState;
    syncExternalState = raw => (inflight = sync(raw));
    resolveMediaInto = target => new Promise(resolve => {
      finish = () => {
        const strokes = [{p:[[1,2]]}];
        replaceMediaRefs(target, new Map([["ink", strokes]]), new Set());
        resolve(new Set());
      };
    });
    state.selectedDate = "2026-10-15";
    currentEntry().text = "本地追加";
    persistState();
  `);
  const original = store.get(STORAGE_KEY);
  assert.equal(second.run("flushState()"), false);
  assert.equal(store.get(STORAGE_KEY), original);
  await second.run("finish(); inflight");
  second.flushTimers();
  const entries = JSON.parse(store.get(STORAGE_KEY)).entries;
  assert.deepEqual(entries["2026-10-16"].marks.right, [{p:[[1,2]]}]);
  assert.equal(entries["2026-10-15"].text, "本地追加");
});

test("a storage event with a matching timestamp still adopts a different journal", async () => {
  const store = new Map();
  write(windowOn(store), "2026-11-09", "原稿");
  const tab = windowOn(store);
  store.set(STORAGE_KEY, store.get(STORAGE_KEY).replaceAll("原稿","新文本"));
  await tab.run("handleExternalStorageChange({key:STORAGE_KEY,newValue:localStorage.getItem(STORAGE_KEY)})");
  assert.equal(tab.run("currentEntry().text"), "新文本");
});

test("editing elsewhere cannot resurrect something removed from recently deleted", () => {
  const store = new Map();
  const owner = windowOn(store);
  owner.run('state.trash = [{id:"original",date:"2026-09-07",deletedAt:new Date().toISOString()}];');
  write(owner, "2026-10-16", "当天");
  const stale = windowOn(store);
  owner.run('state.trash = []; flushState();');
  stale.run('state.trash.push({id:"new",date:"2026-09-08",deletedAt:new Date().toISOString()});');
  write(stale, "2026-10-17", "新日记");
  assert.deepEqual(JSON.parse(store.get(STORAGE_KEY)).trash.map(item => item.id), ["new"]);
});

test("a stale window keeps independent appearance choices without resetting a newer binding", () => {
  const store = new Map();
  const day = "2026-10-16";
  write(windowOn(store), day, "正文");
  const one = windowOn(store), two = windowOn(store);
  one.run('state.binding = {kind:"rings",finish:"silver"}; flushState()');
  two.run('state.paperTone = "ivory"; persistState(); flushState()');
  const saved = JSON.parse(store.get(STORAGE_KEY));
  assert.equal(saved.binding.kind, "rings");
  assert.equal(saved.paperTone, "ivory");
});

test("a whole-book replacement elsewhere cannot resurrect the untouched date in a stale tab", () => {
  const store = new Map();
  const day = "2026-10-16";
  write(windowOn(store), day, "换册前的正文");
  const one = windowOn(store), two = windowOn(store);
  one.run('state = normalizeState({version:1,entries:{"2026-09-24":{text:"导入稿"}}}); flushState();');
  two.run('state.paperTone = "ivory"; flushState();');
  const saved = JSON.parse(store.get(STORAGE_KEY));
  assert.equal(saved.entries["2026-09-24"].text, "导入稿");
  assert.equal(saved.entries[day]?.text ?? "", "");
});
