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
      querySelector: selector => selector === "#backupTarget" ? { value: ctx.target } : null, querySelectorAll: () => [],
      createElement: () => ({ content: { textContent: "" } }),
    },
    localStorage: {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
    },
    location: { pathname: "/", assign() {} },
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
  const restore = async (data, target = "current") => {
    ctx.target = target;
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
  await restore(file, "copy");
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

test("missing media blocks destructive replacements and still allows a new independent notebook", async () => {
  const { run, restore, prompts, raw } = book();
  run("missingBookMedia = true; mediaHydrated = false; mediaStoreAvailable = true;");
  const before = raw();
  await restore({date:day,entry:{mode:"daily",text:"外部日页"}});
  assert.equal(raw(), before);
  assert.equal(prompts.length, 0);
  await restore(backup);
  assert.equal(raw(), before);
  const books = run("localBooks().length");
  await restore(backup, "copy");
  assert.equal(run("localBooks().length"), books + 1);
  assert.equal(raw(), before);
});

test("invalid fields on other dates, in history, templates and trash are diagnosed before any write", async () => {
  const { restore, raw, messages, prompts, run } = book();
  const before = raw();
  const other = "2026-12-11";
  const onOtherDate = entry => ({ entries: { ...backup.entries, [other]: entry } });
  for (const [fields, path] of [
    [{ health: { summaries: { [other]: { sleepHours: "7" } } } }, /2026-12-11.sleepHours/],
    [{ health: { summaries: { [other]: { steps: -5 } } } }, /2026-12-11.steps/],
    [onOtherDate({ versions: [{ data: { metrics: { energy: "bad" } } }] }), /versions.*energy/],
    [onOtherDate({ pageGroups: [{ tasks: [{ text: 1 }] }] }), /pageGroups.*tasks.*text/],
    [onOtherDate({ strokes: [{ points: [{ x: 1e200, y: 10 }] }] }), /strokes.points/],
    [onOtherDate({ marks: [{ p: [null] }] }), /marks.right.p/],
    [{ customTemplates: [{ name: "损坏", metrics: { stress: "bad" } }] }, /模板.*stress/],
    [{ trash: [{ date: other, deletedAt: "2026-12-13", kind: "group", group: { week: [] } }] }, /最近删除.*week/],
  ]) {
    await restore({ ...backup, ...fields });
    assert.equal(raw(), before);
    assert.match(messages.at(-1), path);
  }
  assert.equal(prompts.length, 0);
  assert.equal(run("localBooks().length"), 0);
});

test("a legacy group-only backup retains its text, history and drawing; partial templates get empty lists", async () => {
  const { restore, run, raw } = book();
  const group = { text: "可读的旧内容", marks: [{ p: [[0.1, 0.4]] }], versions: [{ data: { text: "上一版" } }] };
  await restore({ ...backup, entries: { [day]: { pageGroups: [group] } }, customTemplates: [{ title: "旧模板" }] });
  const saved = JSON.parse(raw());
  assert.equal(saved.entries[day].text, group.text);
  assert.deepEqual(saved.entries[day].marks.right, group.marks);
  assert.equal(saved.entries[day].versions[0].data.text, "上一版");
  assert.deepEqual(saved.customTemplates[0].tasks, []);
  assert.deepEqual(saved.customTemplates[0].tags, []);
  assert.match(run('localStorage.getItem("openpages.state.v1." + localBooks()[0].id)'), /原稿/);
});

test("new-book restore is the default even if the target selector is unavailable", async () => {
  const { run, raw, prompts } = book();
  const before = raw();
  await run(`restoreBackup(${JSON.stringify(backup)})`);
  assert.equal(raw(), before);
  assert.match(prompts[0], /恢复到新手帐/);
  assert.match(run('localStorage.getItem("openpages.state.v1." + localBooks()[0].id)'), /归档/);
});

test("a round trip through a restored partial backup cannot silently promote it to a full backup", async () => {
  const { run, restore, prompts, messages } = book();
  const partialAt = "2026-12-10T12:00:00Z";
  await restore({ ...backup, backupSource: { partialAt } });
  const file = run(`
    downloadJson = data => { globalThis.copy = data; };
    exportData();
    copy;
  `);
  assert.match(prompts.at(-1), /恢复自部分备份/);
  assert.equal(file.partialBackupAt, partialAt);
  assert.ok(file.backupSource.partialAt);
  await run("verifyBackup({text: async () => JSON.stringify(copy)})");
  assert.match(messages.at(-1), /部分备份可读/);
  assert.equal(run("readBackupReceipt()"), null);
  await restore(backup);
  assert.equal(run("state.partialBackupAt"), undefined);
});

test("default template JSON has a public mode label only, with no private name or metrics", () => {
  const { run } = book();
  const result = run(`
    const privatePage = {
      name: "暗号甲", mode: "travel", tasks: ["任务甲"], text: "甲", html: "<b>私有</b>",
      metrics: { energy: 4, sleep: 9, stress: 2 }, photos: [{ src: "私人照片" }]
    };
    JSON.stringify([sharedTemplate(privatePage, false), sharedTemplate(privatePage, true)]);
  `);
  const [layout, explicit] = JSON.parse(result);
  assert.deepEqual(layout, { source: "builtin", name: "旅行手帐", mode: "travel" });
  assert.equal(explicit.text, "甲");
  assert.deepEqual(explicit.tasks, ["任务甲"]);
  assert.ok(!("photos" in explicit) && !("html" in explicit));
});

test("a day import requires a pristine diary, including when invoked from the template picker", async () => {
  const key = "2026-06-01"; // Monday and the start of the month
  for (const [mode, edit = ""] of [
    ["weekly", 'page.title = "周会"'], ["monthly", 'page.title = "旅行"'],
    ["weekly"], ["monthly"], ["reading"],
    ["daily", 'page.title = "6月2日 星期二"'], ["daily", 'page.title = "一日一页"'],
    ["daily", 'page.html = "<hr>"'], ["daily", 'page.pagePalette = "moss"'],
    ["daily", 'state.pageStyle = page.pageStyle = "grid"'],
    ["daily", 'state.pageIllustration = page.pageIllustration = "travel"'],
    ["daily", 'page.drafts.task = "周末回家"'], ["daily", 'page.bookmarked = true'],
    ["daily", 'page.modules.calendar = { days: { "2026-06-04": "取票" } }'],
    ["daily", 'page.marks.left.push({p:[[0.4,0.2]]})'], ["daily", 'page.photos.push({id:"photo",name:"车票"})'],
    ["daily", 'page.pageGroups.push(capturePageGroup(createEntry(key)))'],
    ["daily", 'page.pageGroups.push(capturePageGroup({...createCalendarPage(key, "monthly"),title:"仅有标题"}))'],
  ]) {
    const { run, raw, restore, prompts, messages } = book();
    run(`
      const key = state.selectedDate = "${key}";
      state.entries[key] = createCalendarPage(key, "${mode}");
      const page = currentEntry();
      flushState();
      ${edit};
      persistState(); flushState();
    `);
    const before = raw();
    const incoming = { date: key, entry: {mode:"daily",text:"旧日页内容"} };
    await restore(incoming);
    await run(`importTemplatePack({text:async () => '${JSON.stringify(incoming)}'})`);
    assert.equal(prompts.length, 0, mode + edit);
    assert.match(messages.at(-1), /已.*新建/);
    assert.equal(raw(), before, mode + edit);
    assert.equal(run("JSON.stringify(loadState().entries[key])"), JSON.stringify(JSON.parse(before).entries[key]));
  }
});

test("an untouched default day still accepts an old page, preserving other dates and health", async () => {
  const { run, raw, restore, prompts } = book();
  run(`
    state.selectedDate = "${day}";
    currentEntry();
    state.health.summaries["2026-11-18"] = {steps:42};
    flushState();
  `);
  const before = JSON.parse(raw());
  await restore({date:day,entry:{mode:"daily",text:"旧日页内容"}});
  const after = JSON.parse(raw());
  assert.equal(prompts.length, 1);
  assert.equal(after.entries[day].text, "旧日页内容");
  assert.deepEqual(after.entries["2026-11-18"], before.entries["2026-11-18"]);
  assert.deepEqual(after.health, before.health);
});

test("health, a different stored spread and an unknown future field all block same-date replacement", async () => {
  for (const change of [
    'state.health.summaries[key] = {steps:43}',
    'page.pageGroups[0].text = "保留旧副本"',
    'page.futureField = "新版内容"',
  ]) {
    const { run, raw, restore, prompts } = book();
    run(`
      const key = "${day}";
      const page = state.entries[key] = createEntry(key);
      normalizeEntry(page, key);
      ${change};
      flushState();
    `);
    const before = raw();
    await restore({date:day,entry:{mode:"daily",text:"另一册"}});
    assert.equal(prompts.length, 0, change);
    assert.equal(raw(), before);
  }
});

test("switching books while reading an import cannot transfer a replace choice", async () => {
  const {run,raw,prompts,messages} = book();
  const before = raw();
  await run(`importData({text: async () => {
    state = loadState();
    return JSON.stringify(${JSON.stringify(backup)});
  }})`);
  assert.equal(prompts.length, 0);
  assert.equal(raw(), before);
  assert.match(messages.at(-1), /重新选择/);
});

test("missing or repeated item IDs cannot target the wrong trash row or sticker after import", async () => {
  const { run, raw, restore } = book();
  const trash = ["第一份", "第二份", "第三份", "第四份"].map((text, index) => ({
    date: day, kind:"group", group:{text}, id:index < 2 ? "dup" : undefined, deletedAt:new Date().toISOString(),
  }));
  const stickers = [{id:"dup"},{id:"dup"},{id:"legacy-1"}];
  await restore({...backup,trash,entries:{[day]:{stickers}}});
  const saved = JSON.parse(raw());
  assert.equal(new Set(saved.trash.map(item => item.id)).size, 4);
  assert.equal(new Set(saved.entries[day].stickers.map(item => item.id)).size, 3);
  run('state = loadState(); purgeTrashItem(state.trash[1].id)');
  assert.deepEqual(JSON.parse(raw()).trash.map(item => item.group.text), ["第一份","第三份","第四份"]);
});
