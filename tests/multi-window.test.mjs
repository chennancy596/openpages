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

test("an undo or a stale move confirmation cannot remove another window's new content", () => {
  const store = new Map();
  const day = "2026-12-16";
  const owner = windowOn(store);
  write(owner, day, "原来的 1–2 页");
  owner.run(`
    let undo;
    notify = (_, action) => { if (action) undo = action.run; };
    closeMobilePanel = setView = () => {};
    state.calendarFocusDate = state.selectedDate;
    journalLayouts.applyModeTemplate("bullet");
    const target = pageMoveTarget(state.selectedDate, currentEntry().pageGroups[1].id);
  `);
  const other = windowOn(store);
  write(other, day, "另一窗口填写的 3–4 页");
  const before = store.get(STORAGE_KEY);
  owner.run("undo(); movePageToTrash(target);");
  assert.equal(store.get(STORAGE_KEY), before);
  assert.equal(owner.run("currentEntry().pageGroups.length"), 2);
  assert.equal(owner.run("currentEntry().text"), "另一窗口填写的 3–4 页");
  assert.equal(owner.run("state.trash.length"), 0);
});

test("undo never discards a bookmark, plan, or newly selected blank layout", () => {
  const store = new Map();
  const owner = windowOn(store);
  const day = "2026-06-01";
  write(owner, day, "日记");
  owner.run(`
    const day = state.selectedDate;
    const diary = currentEntry();
    diary.bookmarked = true;
    const week = createCalendarPage(day, "weekly");
    week.week[day] = "保留周计划";
    const month = createCalendarPage(day, "monthly");
    month.text = month.html = "保留月计划";
    diary.pageGroups.push(capturePageGroup(week), capturePageGroup(month));
    const spare = createCalendarPage(day, "bullet");
    diary.pageGroups.push(capturePageGroup(spare));
    syncCurrentPageGroup();
    flushState();
  `);
  const before = JSON.parse(store.get(STORAGE_KEY)).entries[day].pageGroups;
  owner.run(`
    const choice = pageMoveTarget(day, diary.pageGroups[3].id);
    movePageToTrash(choice);
    movePageToTrash(choice);
  `);
  assert.equal(owner.run("state.trash[0].range"), "日记第 3–4 页");
  assert.deepEqual(JSON.parse(store.get(STORAGE_KEY)).entries[day].pageGroups, before.slice(0, 3));
  const restored = windowOn(store);
  restored.run("restoreTrashItem(state.trash[0].id)");
  assert.deepEqual(JSON.parse(store.get(STORAGE_KEY)).entries[day].pageGroups, before);

  write(restored, "2026-06-02", "仅此一份");
  restored.run(`
    const key = state.selectedDate;
    movePageToTrash(pageMoveTarget(key, currentEntry().pageGroups[0].id));
    currentEntry().mode = "reading";
    persistState();
    flushState();
    restoreTrashItem(state.trash[0].id);
  `);
  const pages = JSON.parse(store.get(STORAGE_KEY)).entries["2026-06-02"].pageGroups;
  assert.deepEqual(pages.map(group => [group.mode, group.text]), [["daily", "仅此一份"], ["reading", ""]]);
});

test("automatic history waits for actual content, follows each spread, and tolerates a backward clock", () => {
  const store = new Map();
  const owner = windowOn(store);
  const day = "2026-12-16";
  write(owner, day, "A");
  owner.run("persistState(); flushState()");
  assert.equal(owner.run("currentEntry().versions.length"), 0);
  write(owner, day, "B");
  assert.equal(owner.run("currentEntry().versions[0].data.text"), "A");
  owner.run(`
    currentEntry().pageGroups.push(capturePageGroup(createEntry(state.selectedDate)));
    commitPageGroup(1);
  `);
  write(owner, day, "同日另一稿");
  write(owner, day, "修订稿");
  assert.equal(owner.run("currentEntry().versions[0].data.text"), "同日另一稿");
  const reloaded = windowOn(store);
  write(reloaded, day, "重开后的稿件");
  assert.equal(reloaded.run("currentEntry().versions.length"), 1);
  reloaded.run("const prev = Date.now(); Date.now = () => prev - 3600000");
  write(reloaded, day, "时钟回拨");
  assert.equal(reloaded.run("currentEntry().versions.at(-1).data.text"), "重开后的稿件");
});

test("typing a new page character by character keeps the first saved draft, not its first character", () => {
  const store = new Map();
  const owner = windowOn(store);
  owner.run(`
    const page = currentEntry();
    page.bookmarked = true;
    page.drafts.task = "待办草稿";
    persistState();
    flushState();
    for (const text of ["原", "原稿", "原稿完整"]) {
      page.text = page.html = text;
      persistState();
    }
    flushState();
  `);
  assert.equal(owner.run("page.versions.length"), 0);
  owner.run('page.text = page.html = "替换"; persistState(); flushState();');
  assert.equal(owner.run("page.versions[0].data.text"), "原稿完整");
});

test("a stale writer retains all newly added spreads, including title-only plans and blank continuations", () => {
  const day = "2026-06-01", store = new Map();
  write(windowOn(store), day, "原稿");
  const owner = windowOn(store), stale = windowOn(store);
  owner.run(`
    const key = state.selectedDate;
    const groups = currentEntry().pageGroups;
    for (const mode of ["weekly", "monthly", "bullet", "daily"]) {
      const page = createCalendarPage(key, mode);
      if (mode === "weekly" || mode === "monthly") page.title = "行程" + mode;
      if (mode === "daily") page.html = "<hr>";
      groups.push(capturePageGroup(page));
    }
    flushState();
  `);
  const incoming = JSON.parse(store.get(STORAGE_KEY)).entries[day].pageGroups.slice(1);
  write(stale, day, "新增正文");
  const saved = JSON.parse(store.get(STORAGE_KEY)).entries[day];
  assert.equal(saved.text, "新增正文");
  assert.deepEqual(saved.pageGroups.slice(1), incoming);
  assert.equal(windowOn(store).run("currentEntry().pageGroups.length"), 5);
});

test("a legacy group-only journal fills missing fields before its first save, even on another date", () => {
  const day = "2026-06-01", other = "2026-06-02";
  const page = {id:"active",mode:"weekly",title:"行程",text:"仅此一份",marks:{left:[],right:[{p:[[1,2]]}]},
    drafts:{task:"车票"},versions:[{id:"prior",data:{text:"原计划"}}]};
  const entries = {
    [day]:{activePageGroup:1,pageGroups:[{id:"first",text:"最初"},page]},
    [other]:{title:"较新的标题",pageGroups:[page]},
  };
  const store = new Map([[STORAGE_KEY,JSON.stringify({version:1,selectedDate:day,entries})]]);
  const owner = windowOn(store);
  assert.equal(owner.run("currentEntry().text"), page.text);
  owner.run("syncAllPageGroups(); flushState()");
  const saved = JSON.parse(store.get(STORAGE_KEY)).entries;
  assert.equal(saved[day].pageGroups[0].text, "最初");
  for (const key of [day, other]) {
    const group = saved[key].pageGroups[saved[key].activePageGroup];
    for (const [field, value] of Object.entries(page)) {
      assert.deepEqual(group[field], key === other && field === "title" ? "较新的标题" : value);
    }
  }
  assert.equal(windowOn(store).run("currentEntry().title"), "行程");
});

test("title-only plans appear in review and the next edit preserves the previous heading", () => {
  for (const mode of ["weekly", "monthly"]) {
    const owner = windowOn(new Map());
    owner.run(`
      const key = state.selectedDate = "2026-06-01";
      state.entries[key] = createCalendarPage(key,"${mode}");
      currentEntry(); flushState();
    `);
    assert.equal(owner.run("journalPageIndex().length"), 0);
    owner.run('currentEntry().title = "原计划"; persistState(); flushState()');
    assert.equal(owner.run("journalPageIndex().length"), 1);
    owner.run('currentEntry().title = "新计划"; persistState(); flushState()');
    assert.equal(owner.run("currentEntry().versions[0].data.title"), "原计划");
  }
});

test("changing layout keeps a heading resembling a preset or another date, and non-text markup", () => {
  for (const edit of ['title = "一日一页"', 'title = "6月2日 星期二"', 'html = "<table><tr><td><input checked></td></tr></table>"']) {
    const owner = windowOn(new Map());
    owner.run(`
      state.selectedDate = state.calendarFocusDate = "2026-06-01";
      currentEntry().${edit}; persistState(); flushState();
      const original = clonePageValue(currentEntry().pageGroups[0]);
      closeMobilePanel = setView = () => {};
      journalLayouts.applyModeTemplate("bullet");
    `);
    assert.equal(owner.run("currentEntry().pageGroups.length"), 2, edit);
    assert.equal(owner.run("samePageValue(original,currentEntry().pageGroups[0])"), true);
  }
});

test("two windows can save different templates without losing either or reviving a removed one", () => {
  const store = new Map();
  const seed = windowOn(store);
  seed.run('state.customTemplates = [{id:"base",name:"原模板"}]; currentEntry();flushState()');
  const first = windowOn(store), stale = windowOn(store);
  first.run('state.customTemplates = [{id:"first",name:"甲"}];persistState();flushState()');
  stale.run('state.customTemplates.unshift({id:"second",name:"乙"});persistState();flushState()');
  assert.deepEqual(JSON.parse(store.get(STORAGE_KEY)).customTemplates.map(t => t.name), ["乙","甲"]);
});
