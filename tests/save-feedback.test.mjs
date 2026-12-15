import { loadJournal } from "./helpers/journal.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

function app() {
  const storage = { value: null, fail: false };
  const nodes = new Map();
  const timers = new Map();
  let timerId = 0;
  for (const id of ["saveState", "saveNowButton", "lastSavedTime", "saveDetailsNote"]) {
    nodes.set(`#${id}`, { dataset: {}, textContent: "", setAttribute() {} });
  }
  const context = vm.createContext({
    document: {
      querySelector: (selector) => nodes.get(selector) || null,
      querySelectorAll: () => [],
      createElement: () => ({ content: { textContent: "" } }),
    },
    localStorage: {
      getItem: () => storage.value,
      setItem(key, value) {
        if (storage.fail) throw Object.assign(new Error("Full"), { name: "QuotaExceededError" });
        storage.value = value;
      },
    },
    crypto: webcrypto,
    setTimeout: (callback) => { timers.set(++timerId, callback); return timerId; },
    clearTimeout: (id) => timers.delete(id),
  });
  const run = (code) => vm.runInContext(code, context);
  loadJournal(context);
  run('state.selectedDate = "2026-09-05"; state.entries[state.selectedDate] = createEntry(state.selectedDate);');
  return { run, nodes, storage, timers };
}

test("a legacy array of days cannot silently swallow new writing or replace a healthy tab", () => {
  const { storage, run } = app();
  storage.value = JSON.stringify({ version: 1, selectedDate: "2026-09-05", entries: [], coverTheme: "olive" });
  assert.equal(run("parseStoredJournal(localStorage.getItem(STORAGE_KEY))"), null);
  run('state = loadState(); currentEntry().text = "新写的日记"; persistState();');
  assert.equal(run("flushState()"), true);
  const restored = JSON.parse(storage.value);
  assert.equal(restored.entries["2026-09-05"].text, "新写的日记");
  assert.equal(restored.coverTheme, "olive");
});

test("pending changes are not reported as saved before the write", () => {
  const { run, nodes, storage, timers } = app();
  run('currentEntry().text = "一页记录"; persistState();');
  assert.equal(nodes.get("#saveState").dataset.state, "saving");
  assert.equal(nodes.get("#saveState").dataset.short, "存入中");
  assert.equal(storage.value, null);
  assert.equal(run("hasPendingChanges"), true);
  [...timers.values()][0]();
  assert.equal(nodes.get("#saveState").textContent, "已保存到本机");
  assert.equal(nodes.get("#saveState").dataset.short, "已存");
  assert.equal(run("hasPendingChanges"), false);
  assert.equal(JSON.parse(storage.value).entries["2026-09-05"].text, "一页记录");
});

test("successful writes persist the timestamp alongside the entry", () => {
  const { run, storage, nodes } = app();
  assert.equal(run("flushState()"), true);
  assert.equal(JSON.parse(storage.value).lastSavedAt, run("state.lastSavedAt"));
  assert.notEqual(nodes.get("#lastSavedTime").textContent, "暂无时间记录");
});

test("a failed write keeps the last successful data and time, and exposes retry", () => {
  const { run, nodes, storage } = app();
  run('currentEntry().text = "已存内容"; flushState();');
  const previous = storage.value;
  const time = run("state.lastSavedAt");
  storage.fail = true;
  assert.equal(run('currentEntry().text = "新内容"; flushState();'), false);
  assert.equal(storage.value, previous);
  assert.equal(run("state.lastSavedAt"), time);
  assert.equal(run("hasPendingChanges"), true);
  assert.equal(nodes.get("#saveState").dataset.state, "error");
  assert.equal(nodes.get("#saveState").dataset.short, "未存");
  assert.equal(nodes.get("#saveNowButton").textContent, "重试保存");
  assert.match(nodes.get("#saveDetailsNote").textContent, /不要关闭/);
});

test("retry writes pending edits and clears the failure state", () => {
  const { run, nodes, storage } = app();
  storage.fail = true;
  run('currentEntry().text = "待恢复的记录"; flushState();');
  storage.fail = false;
  assert.equal(run("flushState()"), true);
  assert.equal(nodes.get("#saveNowButton").textContent, "保存");
  assert.equal(nodes.get("#saveState").dataset.state, "saved");
  assert.equal(JSON.parse(storage.value).entries["2026-09-05"].text, "待恢复的记录");
});

test("manual save captures the editor then writes without waiting for debounce", () => {
  const { run, storage, timers } = app();
  run('syncEntryFromForm = () => { currentEntry().text = "手动保存"; persistState(); };');
  assert.equal(run("saveNow()"), true);
  assert.equal(JSON.parse(storage.value).entries["2026-09-05"].text, "手动保存");
  assert.equal(timers.size, 0);
});

test("save shortcut intercepts Ctrl/Cmd S but leaves typing and IME alone", () => {
  const { run } = app();
  assert.equal(run(`
    let saves = 0, prevented = 0;
    saveNow = () => { saves++; };
    const event = {key:"s", ctrlKey:true, preventDefault(){prevented++;}};
    handleSaveShortcut(event);
    handleSaveShortcut({...event, ctrlKey:false, metaKey:true, key:"S"});
    handleSaveShortcut({...event, isComposing:true});
    handleSaveShortcut({...event, ctrlKey:false});
    saves === 2 && prevented === 2;
  `), true);
});

test("leaving warns only when pending changes could not be written", () => {
  const { run, storage } = app();
  storage.fail = true;
  assert.equal(run(`
    let warned = false;
    const event = {preventDefault(){warned = true;}};
    hasPendingChanges = true;
    handleBeforeUnload(event);
    warned && event.returnValue === "";
  `), true);
  storage.fail = false;
  assert.equal(run("warned = false; handleBeforeUnload(event); warned"), false);
});

test("unchanged editor blur does not restart autosave or refresh its timestamp", () => {
  const { run, timers } = app();
  run(`
    sanitizeEditorHtml = value => value;
    editorPlainText = () => "已写好的内容";
    Object.assign(currentEntry(), {title:"标题", mood:"calm", html:"<p>已写好的内容</p>", text:"已写好的内容", focus:""});
    elements.entryTitle = {value:"标题"};
    elements.moodSelect = {value:"calm"};
    elements.journalEditor = {innerHTML:"<p>已写好的内容</p>"};
    elements.modeFocus = {hidden:true};
    elements.focusInput = {value:""};
    syncEntryFromForm();
  `);
  assert.equal(timers.size, 0);
});

test("large media is stored first and the text save then keeps only references", () => {
  const { run, storage } = app();
  run(`
    mediaStoreAvailable = true;
    var queued = null;
    writePendingMedia = (pending) => { queued = pending; };
    currentEntry().photos = [{ id: "p1", name: "a.jpg", src: "data:image/jpeg;base64," + "A".repeat(5000) }];
    currentEntry().strokes = Array.from({ length: 40 }, (_, s) => ({ brush: "pencil", points: [{ x: s, y: 1 }, { x: s, y: 2 }] }));
  `);
  assert.equal(run("flushState()"), false);
  assert.equal(storage.value, null);
  assert.equal(run("hasPendingChanges"), true);
  assert.equal(run("queued.size"), 2);
  run("queued.forEach((_, id) => persistedMediaIds.add(id));");
  assert.equal(run("flushState()"), true);
  assert.doesNotMatch(storage.value, /data:image/);
  const entry = JSON.parse(storage.value).entries["2026-09-05"];
  assert.match(entry.photos[0].src, /^opmedia:v1:/);
  assert.match(entry.strokes, /^opmedia:v1:/);
  assert.match(run("currentEntry().photos[0].src"), /^data:image/);
});

test("stored references are restored into the state and missing strokes stay an array", () => {
  const { run } = app();
  assert.equal(run(`
    const target = { photos: [{ src: "opmedia:v1:img" }], strokes: "opmedia:v1:ink", other: { strokes: "opmedia:v1:gone" } };
    const missing = new Set();
    replaceMediaRefs(target, new Map([["img", "data:image/png;base64,x"], ["ink", [{ points: [] }]]]), missing);
    JSON.stringify([target, [...missing]]);
  `), JSON.stringify([{ photos: [{ src: "data:image/png;base64,x" }], strokes: [{ points: [] }], other: { strokes: [] } }, ["gone"]]));
});

test("deleted pages older than 30 days leave the recently deleted list", () => {
  const { run } = app();
  assert.equal(run(`
    const day = 86400000;
    state.trash = [
      { id: "new", date: "2026-09-01", kind: "group", deletedAt: new Date(Date.now() - 2 * day).toISOString(), group: {} },
      { id: "old", date: "2026-08-01", kind: "group", deletedAt: new Date(Date.now() - 31 * day).toISOString(), group: {} },
    ];
    pruneTrash();
    state.trash.map((item) => item.id).join(",");
  `), "new");
});

test("typing and saving do not scan every day to render the status", () => {
  const { run } = app();
  assert.equal(run(`
    let scans = 0;
    hasMeaningfulContent = () => { ++scans; return true; };
    setSaveState("saving"); setSaveState("saved"); setSaveState("error");
    scans;
  `), 0);
  assert.equal(run('setSaveState("ready"); scans'), 1);
});

test("a line of prose resembling a media reference survives serialization and rehydration", () => {
  const { run } = app();
  assert.equal(run(`
    mediaStoreAvailable = true;
    const page = { text: "opmedia:v1:sample", title: "data:" + "T".repeat(2500), photos: [{ src: "opmedia:v1:sample" }] };
    const payload = serializeStateForStorage(page);
    replaceMediaRefs(page, new Map([["sample", "data:image/png;base64,abc"]]), new Set());
    page.text === "opmedia:v1:sample" && page.photos[0].src.startsWith("data:") && payload.pending.size === 0;
  `), true);
});

test("an inaccessible media database does not let the next autosave erase old ink", async () => {
  const { run, storage } = app();
  storage.value = JSON.stringify({ version: 1, selectedDate: "2026-09-05", entries: { "2026-09-05": { strokes: "opmedia:v1:ink" } } });
  const original = storage.value;
  await run("globalThis.window = { setTimeout() {} }; state = loadState(); hydrateStoredMedia()");
  assert.equal(run('currentEntry().strokes = []; persistState(); flushState()'), false);
  assert.equal(storage.value, original);
  assert.equal(run("hasPendingChanges"), true);
});

test("continuous typing cannot postpone the save indefinitely or write twice after a forced save", () => {
  const { run, storage, timers } = app();
  run('currentEntry().text = "第一笔"; persistState()');
  const firstDelay = [...timers.values()][0];
  const deadline = [...timers.values()][1];
  run('for (let i=0; i<100; i++) { currentEntry().text = "第" + i + "笔"; persistState(); }');
  assert.equal(timers.size, 2);
  firstDelay();
  assert.equal(storage.value, null);
  deadline();
  assert.equal(JSON.parse(storage.value).entries["2026-09-05"].text, "第99笔");
  assert.equal(run('journalJobs.has("autosave") || journalJobs.has("save-deadline")'), false);
  const saved = storage.value;
  firstDelay();
  assert.equal(storage.value, saved);
});

test("autosave synchronizes changed dates without resnapshotting unrelated media", () => {
  const { run } = app();
  assert.equal(run(`
    const other = state.entries["2026-09-04"] = createEntry("2026-09-04");
    other.photos.push({src:"data:image/png;base64,AAAA"});
    normalizeEntry(other, "2026-09-04");
    const original = other.pageGroups[0];
    currentEntry().text = "今日";
    persistState();
    flushState() && original === other.pageGroups[0];
  `), true);
});

test("missing strokes in a readable database still protect the original reference", async () => {
  const { run, storage, nodes } = app();
  storage.value = JSON.stringify({ version: 1, selectedDate: "2026-09-05", entries: { "2026-09-05": { strokes: "opmedia:v1:ink" } } });
  const before = storage.value;
  await run(`
    globalThis.window = { setTimeout() {} };
    globalThis.navigator = {};
    openMediaDb = async () => ({});
    mediaTransaction = async () => {};
    state = loadState();
    hydrateStoredMedia();
  `);
  assert.equal(run("currentEntry().strokes.length"), 0);
  assert.equal(run('currentEntry().text="书写中"; persistState(); flushState()'), false);
  assert.equal(storage.value, before);
  assert.equal(nodes.get("#saveState").dataset.state, "error");
});

test("a delayed media failure cannot invalidate a later successful save without that photo", async () => {
  const { run, nodes, storage } = app();
  run(`
    mediaStoreAvailable = true;
    let fail;
    mediaTransaction = () => new Promise((resolve,reject) => { fail = reject; });
    currentEntry().photos = [{src:"data:image/png;base64," + "A".repeat(3000)}];
    flushState();
    currentEntry().photos = [];
    currentEntry().text = "已移除图片";
    flushState();
    fail(Error("写入中断"));
  `);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(run("hasPendingChanges"), false);
  assert.equal(nodes.get("#saveState").dataset.state, "saved");
  assert.match(storage.value, /已移除图片/);
});

test("a pending media value stays identical to the strokes that produced its content ID", () => {
  const { run } = app();
  const equal = run(`
    mediaStoreAvailable = true;
    const strokes = [{points:["x".repeat(2600)]}];
    const [[id, snapshot]] = serializeStateForStorage({strokes}).pending;
    strokes.push({points:["another line"]});
    hashMediaValue(JSON.stringify(snapshot)) === id;
  `);
  assert.equal(equal, true);
});

test("the import and autosave queues share a pending image write until the transaction completes", async () => {
  const { run } = app();
  const batch = run(`
    let transactions = 0, finish;
    mediaTransaction = (mode, work) => new Promise(resolve => {
      transactions++;
      work({ put() {} });
      finish = resolve;
    });
    const pending = new Map([["photo-id", "photo-bytes"]]);
    Promise.all([storeMediaBatch(pending), storeMediaBatch(pending)]);
  `);
  assert.equal(run("transactions"), 1);
  assert.equal(run("persistedMediaIds.has('photo-id')"), false);
  run("finish()");
  await batch;
  assert.equal(run("persistedMediaIds.has('photo-id')"), true);
  assert.equal(run("mediaWritesInFlight.size"), 0);
});

test("cleanup retires only dropped media and rechecks the book after queuing", () => {
  const { run, storage, timers } = app();
  run(`
    mediaStoreAvailable = true;
    let removed = [];
    mediaTransaction = async (mode, work) => work({ delete: id => removed.push(id) });
    storedMediaRefs = new Set(["removed","used"]);
    recordMediaCommit(new Set(["used"]));
  `);
  const cleanup = [...timers.values()].at(-1);
  storage.value = "replacement written by another tab";
  cleanup();
  assert.equal(run("removed.length"), 0);
  storage.value = null;
  run("scheduleMediaCleanup()");
  [...timers.values()].at(-1)();
  assert.equal(run('removed.join(",")'), "removed");
});

test("cleared or unreadable storage cannot be silently replaced by a stale window", () => {
  const { run, storage } = app();
  for (const changed of ["{", null]) {
    run('currentEntry().text="原稿"; flushState()');
    const saved = storage.value;
    storage.value = changed;
    assert.equal(run("flushState()"), false);
    assert.equal(storage.value, changed);
    storage.value = saved;
  }
});

test("unreadable books keep their original bytes even after storage becomes writable", () => {
  const { run, storage } = app();
  storage.value = "{unreadable";
  storage.fail = true;
  run('state = loadState(); currentEntry().text="新字"; persistState()');
  storage.fail = false;
  assert.equal(run("flushState()"), false);
  assert.equal(storage.value, "{unreadable");
});

test("text-only fast path matches full serialization and never misses media in trash or versions", () => {
  const { run } = app();
  const count = run(`
    mediaStoreAvailable = true;
    const large = "data:image/png;base64," + "a".repeat(2700);
    const points = Array.from({length: 700}, (_, i) => [i, i*3, .4]);
    const fixtures = [
      { text: "纯文字", marks: { left: [], right: [] }, strokes: [] },
      { text: '文字：data:，opmedia:v1:x，不是图片' },
      { trash: [{ group: { marks: { right: [{p: points}] } } }] },
      { versions: [{ data: { marks: { left: [{p: points}] } } }] },
      { strokes: [{points}] },
      { customTemplates: [{ photos: [{ src: large }] }] },
      { stickers: [{ photo: large }] },
      { ink: "opmedia:v1:123" },
    ];
    let checked = 0;
    for (const fixture of fixtures) {
      storedMediaRefs = new Set();
      const fast = serializeStateForStorage(fixture);
      storedMediaRefs = new Set(["force-full"]);
      const baseline = serializeStateForStorage(fixture);
      const fields = p => JSON.stringify([p.json, [...p.refs], [...p.pending]]);
      if (fields(fast) !== fields(baseline)) throw new Error("serialization mismatch");
      checked++;
    }
    checked;
  `);
  assert.equal(count, 8);
});
