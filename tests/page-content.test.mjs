import { loadJournal } from "./helpers/journal.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

function app() {
  // Data tests do not render HTML. Real rendering is checked in a browser.
  const store = new Map();
  const context = vm.createContext({
    document: {
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ content: { textContent: "" } }),
    },
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
    crypto: webcrypto,
    performance,
    setTimeout, clearTimeout, console,
  });
  loadJournal(context);
  vm.runInContext("showSavedState = setSaveState = () => {}", context);
  return (code) => vm.runInContext(code, context);
}

test("new day pages are titled with the date and weekday", () => {
  const run = app();
  assert.equal(run('createEntry("2026-10-16").title'), "10月16日 星期五");
  assert.equal(run('createEntry("2026-10-18").title'), "10月18日 星期日");
});

test("old generated titles gain the weekday; titles the writer chose are kept", () => {
  const run = app();
  assert.equal(run('const legacy = { ...createEntry("2026-10-16"), title: "10月16日手帐" }; normalizeEntry(legacy, "2026-10-16"); legacy.title'), "10月16日 星期五");
  assert.equal(run('legacy.pageGroups[0].title'), "10月16日 星期五");
  assert.equal(run('const mine = { ...createEntry("2026-10-16"), title: "雨天的图书馆" }; normalizeEntry(mine, "2026-10-16"); mine.title'), "雨天的图书馆");
});

test("a new page records no mood until one is chosen", () => {
  const run = app();
  assert.equal(run('createEntry("2026-10-16").mood'), "");
});

test("word count treats each Chinese character and each other word as one", () => {
  const run = app();
  assert.equal(run('countWords("今天去了图书馆")'), 7);
  assert.equal(run('countWords("Market day! 菜市场")'), 5);
  assert.equal(run('countWords("  ")'), 0);
});

test("the daily prompt is fixed for a date and changes on request", () => {
  const run = app();
  const first = run('dailyPromptFor("2026-10-16")');
  assert.equal(run('dailyPromptFor("2026-10-16")'), first);
  assert.notEqual(run('dailyPromptFor("2026-10-17")'), first);
  run('dailyPromptOffsets.set("2026-10-16", 1)');
  assert.notEqual(run('dailyPromptFor("2026-10-16")'), first);
});

test("moving open tasks to tomorrow skips the placeholder tasks every page starts with", () => {
  const run = app();
  const moved = run(`
    elements.workflowNote = { textContent: "设备备份提示" };
    renderCalendar = scheduleStateWrite = notify = () => {};
    state.selectedDate = "2026-10-16";
    state.entries["2026-10-16"] = createEntry("2026-10-16");
    currentEntry().tasks.push({ id: "real", text: "还书", done: false });
    migrateOpenTasks();
    state.entries["2026-10-17"].tasks.filter((task) => task.migratedFrom).map((task) => task.text).join(",");
  `);
  assert.equal(moved, "还书");
});

test("a week plan stored on Monday is not counted or paged as part of Monday's diary", () => {
  const run = app();
  const result = run(`
    const monday = createEntry("2026-10-12");
    normalizeEntry(monday, "2026-10-12");
    monday.pageGroups.push(capturePageGroup(createCalendarPage("2026-10-12", "weekly")));
    monday.pageGroups.push(capturePageGroup({ ...createEntry("2026-10-12"), title: "续页" }));
    [scopedGroupIndexes(monday, "day").join(","), scopedGroupIndexes(monday, "week").join(",")].join(" | ");
  `);
  assert.equal(result, "0,2 | 1");
  assert.equal(run("pageRangeLabel(0)"), "1–2");
  assert.equal(run("pageRangeLabel(1)"), "3–4");
});

test("a week is written the same way everywhere, including across months", () => {
  const run = app();
  assert.equal(run('weekRangeText("2026-10-12")'), "10月12日–18日");
  assert.equal(run('weekRangeText("2026-10-26")'), "10月26日–11月1日");
  assert.equal(run('createCalendarPage("2026-10-12", "weekly").title'), "10月12日–18日 · 周计划");
  assert.equal(run('const oldWeek = { ...createCalendarPage("2026-10-12", "weekly"), title: "10/12 - 10/18 · 周计划" }; normalizeEntry(oldWeek, "2026-10-12"); oldWeek.title'), "10月12日–18日 · 周计划");
});

test("a new page starts without example tasks; continuation titles count as generated", () => {
  const run = app();
  assert.equal(run('createEntry("2026-10-16").tasks.length'), 0);
  assert.equal(run('isDefaultDayTitle("10月16日 · 续页 2")'), true);
  assert.equal(run('isDefaultDayTitle("雨天的图书馆")'), false);
});

test("a confirmed move is bound to a single spread and undo restores its position", () => {
  const run = app();
  const result = run(`
    let lastAction = null;
    syncEntryFromForm = loadEntryIntoForm = renderTrash = flushState = () => {};
    notify = (message, action) => { if (action) lastAction = action; };
    state.selectedDate = "2026-10-16";
    const day = createEntry("2026-10-16");
    state.entries["2026-10-16"] = day;
    normalizeEntry(day, "2026-10-16");
    day.pageGroups = ["第一页", "第二页", "第三页"].map((text) => capturePageGroup({ ...createEntry("2026-10-16"), text, html: text }));
    day.activePageGroup = 1;
    applyPageGroup(day, day.pageGroups[1], "2026-10-16");
    const target = pageMoveTarget(state.selectedDate, day.pageGroups[1].id);
    movePageToTrash(target);
    movePageToTrash(target);
    const afterDelete = day.pageGroups.map((group) => group.text).join(",");
    lastAction.run();
    [afterDelete, day.pageGroups.map((group) => group.text).join(","), day.activePageGroup, state.trash.length].join(" | ");
  `);
  assert.equal(result, "第一页,第三页 | 第一页,第二页,第三页 | 1 | 0");
});

test("built-in templates give structure only, so an unused page stays empty", () => {
  const run = app();
  const filled = run(`
    Object.entries(modePresets()).filter(([, preset]) =>
      preset.text || preset.focus || preset.tags.length || preset.tasks.length || preset.fragments.length || (preset.bullets || []).length
    ).map(([mode]) => mode).join(",");
  `);
  assert.equal(filled, "");
  assert.equal(run(`
    const page = createEntry("2026-10-25");
    journalLayouts.fillEntryFromTemplate(page, modePresets().reading);
    page.mode = "reading";
    hasUserContent(page, "2026-10-25");
  `), false);
});

function appendLayout() {
  const run = app();
  run(`
    let undo;
    syncEntryFromForm = loadEntryIntoForm = setView = closeMobilePanel = flushState = () => {};
    persistState = syncCurrentPageGroup;
    notify = (message, action) => { if (action) undo = action.run; };
    const old = currentEntry();
    old.text = "摘句：\\n\\n联想：\\n\\n读完后想带走：";
    old.focus = "读慢一点，留下真正有回声的部分";
    old.tags = ["阅读", "我的页签"];
    journalLayouts.applyModeTemplate("travel");
  `);
  return run;
}

test("applying and undoing a layout keeps legacy notes, focus and custom tags intact", () => {
  const run = appendLayout();
  assert.equal(run("currentEntry().pageGroups.length"), 2);
  run("undo()");
  assert.equal(run("currentEntry().pageGroups.length"), 1);
  assert.equal(run("currentEntry().text"), "摘句：\n\n联想：\n\n读完后想带走：");
  assert.equal(run("currentEntry().focus"), "读慢一点，留下真正有回声的部分");
  assert.equal(run("currentEntry().tags.join()"), "阅读,我的页签");
});

test("layout undo cannot remove edits made while the toast is still visible", () => {
  for (const edit of ['text = "刚写的正文"', 'drafts.task = "还书"', 'photos.push({name:"旅行"})',
    'marks.left.push({p:[[0.1,0.2]]})', 'bookmarked = true', 'versions.push({id:"version"})']) {
    const run = appendLayout();
    run("currentEntry()." + edit + "; syncCurrentPageGroup(); undo()");
    assert.equal(run("currentEntry().pageGroups.length"), 2, edit);
  }
});

test("repeating migration adds tasks once and never writes into tomorrow's weekly plan", () => {
  const run = app();
  assert.equal(run(`
    elements.workflowNote = { textContent: "设备备份提示" };
    renderCalendar = scheduleStateWrite = notify = () => {};
    state.selectedDate = "2026-10-11";
    const monday = "2026-10-12";
    const plan = state.entries[monday] = createCalendarPage(monday, "weekly");
    currentEntry().tasks.push({text:"还书"}, {text:"还书"}, {text:"吃饭", done:true});
    migrateOpenTasks();
    migrateOpenTasks();
    const diary = plan.pageGroups.find(group => group.mode === "daily");
    [plan.mode, plan.tasks.length, diary.tasks.length, diary.tasks[0].text,
      currentEntry().fragments.length, dirtyEntryKeys.has(monday), elements.workflowNote.textContent].join();
  `), "weekly,0,1,还书,0,true,设备备份提示");
});

test("a tap during a page turn settles it with its final content instead of being ignored", () => {
  const run = app();
  const result = run(`
    finishPageTurn = () => { pageTurnInProgress = false; };
    let committed = "";
    pageTurnInProgress = true;
    pendingTurnCommit = () => { committed = "目标页"; };
    const settled = settlePageTurn();
    [settled, committed, pageTurnInProgress, pendingTurnCommit === null, isRushing()].join(",");
  `);
  assert.equal(result, "true,目标页,false,true,true");
  assert.equal(run("lastRushAt = -Infinity; isRushing()"), false);
});

test("handwriting alone, titles, mood and checked habits protect pages from reuse", () => {
  const run = app();
  for (const fields of ['marks:{left:[{p:[[0,0]]}],right:[]}', 'marks:{right:[{}]}',
    'title:"游记"', 'mood:"happy"', 'habits:{move:true}']) {
    assert.equal(run('hasUserContent({...createEntry("2026-12-12"),' + fields + '})'), true);
  }
});

test("month notes are searchable and an empty nested calendar stays empty", () => {
  const run = app();
  assert.equal(run('hasModuleContent({modules:{calendar:{days:{}}}})'), false);
  assert.match(run('searchablePageText({...createEntry("2026-12-01"),modules:{calendar:{days:{"2026-12-12":"车票"}}}},"2026-12-01")'), /2026-12-12 车票/);
});

test("mark undo and redo stay with the same page group on the same date", () => {
  const run = app();
  assert.equal(run(`
    const entry = currentEntry();
    const first = pageHistoryKey();
    setMarksFor(entry, "left", [{p:[[0,0]]}]);
    entry.pageGroups.push({...capturePageGroup(entry), id:"other"});
    entry.activePageGroup = 1;
    const other = pageHistoryKey();
    const isolated = lastPageStep(markHistory) === -1;
    markFuture.push({key:first},{key:other});
    forgetPageSteps(markFuture);
    isolated && markFuture.length === 1 && markFuture[0].key === first;
  `), true);
});

test("a large mark on either side survives media storage and version snapshots", () => {
  const run = app();
  assert.equal(run(`
    mediaStoreAvailable = true;
    const page = createEntry("2026-12-12");
    page.marks.right = [{p:Array(900).fill([0.2,0.3])}];
    const snapshot = versionData(page);
    const data = serializeStateForStorage(snapshot);
    const restored = JSON.parse(data.json);
    replaceMediaRefs(restored, data.pending, new Set());
    data.pending.size === 1 && restored.marks.right[0].p.length === 900;
  `), true);
});

test("a copied task remains reachable when tomorrow was left on a reading layout", () => {
  const run = app();
  assert.equal(run(`
    elements.workflowNote = { textContent: "设备备份提示" };
    notify = renderCalendar = scheduleStateWrite = () => {};
    state.selectedDate = "2026-12-14";
    const tomorrow = state.entries["2026-12-15"] = {...createEntry("2026-12-15"), mode:"reading", text:"书摘"};
    currentEntry().tasks.push({text:"还书"});
    migrateOpenTasks();
    migrateOpenTasks();
    const visible = filterJournalPages(journalPageIndex(), {progress:"pending", start:"2026-12-15"});
    [tomorrow.mode, tomorrow.text, tomorrow.tasks.length, visible.length,
      visible[0].group.mode, visible[0].group.tasks.length, visible[0].group.tasks[0].text].join();
  `), "reading,书摘,0,1,daily,1,还书");
});

test("the tomorrow shortcut follows the copied spread even if its position changed", () => {
  const run = app();
  assert.equal(run(`
    elements.workflowNote = { textContent: "设备备份提示" };
    renderCalendar = scheduleStateWrite = () => {};
    let action, result;
    notify = (_, next) => { action = next; };
    openReviewPage = (day, index, target) => { result = [day,index,target.text].join(); };
    state.selectedDate = "2026-12-31";
    currentEntry().tasks.push({text:"寄新年明信片"});
    migrateOpenTasks();
    const next = "2027-01-01";
    state.entries[next].pageGroups.unshift(capturePageGroup(createCalendarPage(next, "monthly")));
    action.run();
    result;
  `), "2027-01-01,1,寄新年明信片");
});
