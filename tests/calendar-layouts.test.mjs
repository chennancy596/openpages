import { loadJournal } from "./helpers/journal.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

function calendar() {
  const store = new Map();
  const context = vm.createContext({
    document: {
      querySelector: () => null, querySelectorAll: () => [],
      createElement: () => ({ content: { textContent: "" } }), addEventListener() {},
    },
    crypto: webcrypto, setTimeout, clearTimeout,
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
  });
  loadJournal(context);
  const run = code => vm.runInContext(code, context);
  run('state.selectedDate = state.calendarFocusDate = "2026-12-16"');
  run('const key = state.selectedDate, entry = currentEntry(); let renders = 0, note, undo;');
  run('syncEntryFromForm = closeMobilePanel = setView = showSavedState = setSaveState = renderCalendar = () => {};');
  run('persistState = syncCurrentPageGroup; loadEntryIntoForm = () => { renders++; };');
  run('notify = (message, action) => { note = message; undo = action?.run; };');
  run('selectDate = commitSelectedDate; selectPageGroup = commitPageGroup;');
  return run;
}

test("changing the selected continuation never replaces a different blank spread", () => {
  const run = calendar();
  run('entry.pageGroups.push(capturePageGroup(createEntry(key))); commitPageGroup(1);');
  run('const before = JSON.stringify(entry.pageGroups[0]); journalLayouts.applyModeTemplate("reading");');
  assert.equal(run("entry.activePageGroup"), 1);
  assert.equal(run("entry.mode"), "reading");
  assert.equal(run("JSON.stringify(entry.pageGroups[0]) === before"), true);
  assert.equal(run("entry.title === defaultDayTitle(key)"), true);
  run('journalLayouts.applyModeTemplate("reading");');
  assert.equal(run("entry.pageGroups.length"), 2);
});

test("a cleared page with versions, or a page containing only a divider, survives a layout change", () => {
  for (const change of ['entry.versions.push({id:"v1"})', 'entry.html = "<hr>"']) {
    const run = calendar();
    run(change + '; syncCurrentPageGroup(); const before = JSON.stringify(entry.pageGroups[0]);');
    run('journalLayouts.applyModeTemplate("reading")');
    assert.equal(run("entry.pageGroups.length"), 2);
    assert.equal(run("JSON.stringify(entry.pageGroups[0]) === before"), true);
  }
});

test("choosing the current scope again leaves a blank continuation and editor in place", () => {
  const run = calendar();
  run('entry.text = "第一页"; syncCurrentPageGroup(); entry.pageGroups.push(capturePageGroup(createEntry(key))); commitPageGroup(1);');
  run('renders = 0; openCalendarScale("day"); openPageGroupForDate(key, 1);');
  assert.equal(run("entry.activePageGroup"), 1);
  assert.equal(run("renders"), 0);
});

test("custom week and month templates use the plan anchor and keep the original day", () => {
  for (const [mode, anchor] of [["weekly", "2026-12-14"], ["monthly", "2026-12-01"]]) {
    const run = calendar();
    run('entry.text = "保留日记"; syncCurrentPageGroup();');
    run('const template = {...modePreset("' + mode + '"), name:"复盘", text:"主题", title:defaultDayTitle("2023-10-24")};');
    run('journalLayouts.applyModeTemplate("' + mode + '", template)');
    assert.equal(run("state.selectedDate"), anchor);
    assert.equal(run("calendarFocusKey()"), "2026-12-16");
    assert.equal(run("currentEntry().mode"), mode);
    assert.equal(run("currentEntry().text"), "主题");
    assert.doesNotMatch(run("currentEntry().title"), /10月24日/);
    run('journalLayouts.applyModeTemplate("' + mode + '", {...template,text:"另一个安排"})');
    assert.equal(run("currentEntry().text"), "主题");
    assert.equal(run("currentEntry().pageGroups.length"), 1);
    run('openCalendarScale("day")');
    assert.equal(run("state.selectedDate"), "2026-12-16");
    assert.equal(run("entry.text"), "保留日记");
    assert.equal(run("entry.pageGroups.length"), 1);
  }
});

test("a plan alone does not create a linked diary or a dot on its anchor day", () => {
  const run = calendar();
  run('const day = "2026-12-14", plan = state.entries[day] = createCalendarPage(day, "weekly");');
  run('plan.week[key] = "上课"; const root = {querySelector: () => ({addEventListener(){}})};');
  run('journalLayouts.renderMonthlyCollection(root, {})');
  assert.equal(run("writtenDayPage(day)"), null);
  assert.doesNotMatch(run("root.innerHTML"), /has-entry/);
  run('plan.pageGroups.push(capturePageGroup({...createEntry(day),text:"一天的内容"}));');
  run('journalLayouts.renderMonthlyCollection(root, {})');
  assert.equal(run("writtenDayPage(day).index"), 1);
  assert.equal(run('root.innerHTML.match(/has-entry/g).length'), 1);
});

test("cross-year week headings show the correct start and end years", () => {
  const run = calendar();
  assert.equal(run('weekHeading("2026-12-28")'), "2026年12月28日–2027年1月3日");
});

test("a 29 February journal never borrows notes from 1 March, even in a five-year view", () => {
  const run = calendar();
  run('state.selectedDate = "2028-02-29"; state.entries["2027-03-01"] = {...createEntry("2027-03-01"),text:"三月份的内容"};');
  run('state.entries["2024-02-29"] = {...createEntry("2024-02-29"),mode:"fiveyear", modules:{fiveyear:{line:"四年前"}}};');
  run('const root = {}; journalLayouts.renderFiveYearCollection(root, {});');
  assert.doesNotMatch(run("root.innerHTML"), /三月份的内容|2027-03-01/);
  assert.match(run("root.innerHTML"), /四年前/);
  assert.equal(run('root.innerHTML.match(/disabled/g).length'), 3);
  assert.equal(run('onThisDayPages(state.selectedDate)[0].excerpt'), "四年前");
});

test("reading rating changes retain their buttons and support removing the rating", () => {
  const run = calendar();
  run('entry.mode="reading"; elements.saveTemplateButton = {addEventListener(){}};');
  run('const rows = [1,2,3,4,5].map(n=>({dataset:{readingRating:String(n)},classList:{toggle(){}},setAttribute(k,v){this[k]=v},closest(selector){return selector==="[data-reading-rating]" ? this : null;}}))');
  run('const root = elements.collectionView = {addEventListener(name, handler){this[name]=handler;},querySelectorAll:()=>rows,set innerHTML(v){throw Error("focus lost")}};journalLayouts.bindCollectionControls();');
  run('root.click({target:rows[2]})');
  assert.equal(run("entry.modules.reading.rating"), 3);
  assert.equal(run('rows[2]["aria-pressed"]'), "true");
  run('root.click({target:rows[2]})');
  assert.equal(run("entry.modules.reading.rating"), 0);
  assert.equal(run('rows[2]["aria-pressed"]'), "false");
  run('root.input({target:{dataset:{moduleField:"progress"},type:"range",value:"0",closest:()=>null}})');
  assert.equal(run("hasModuleContent(entry)"), false);
});

test("copying to the next day leaves all source content intact, including the author's notes", () => {
  const run = calendar();
  run('entry.tasks = [{text:" 取票 "}, {text:"取票"}, {text:"寄信",done:true}]; entry.fragments = [{text:"我的便签"}];');
  run('syncCurrentPageGroup(); const before = JSON.stringify(entry); let saves=0; scheduleStateWrite=()=>{saves++};');
  run('migrateOpenTasks(); migrateOpenTasks()');
  assert.equal(run("JSON.stringify(entry)===before"), true);
  assert.equal(run("dirtyEntryKeys.has(key)"), false);
  assert.equal(run('state.entries["2026-12-17"].tasks.length'), 1);
  assert.equal(run("saves"), 1);
});

test("applying a plan template protects a custom title even before filling in the plan", () => {
  const run = calendar();
  run('openCalendarScale("week"); currentEntry().title = "毕业旅行"; syncCurrentPageGroup();');
  run('journalLayouts.applyModeTemplate("weekly", {...modePreset("weekly"), name:"复盘", text:"主题"})');
  assert.equal(run("currentEntry().title"), "毕业旅行");
  assert.equal(run("currentEntry().text"), "");
  assert.equal(run("currentEntry().pageGroups.length"), 1);
});

test("the diary tab returns from an alternate layout without replacing either page", () => {
  const run = calendar();
  run('entry.text = "原文"; syncCurrentPageGroup(); journalLayouts.applyModeTemplate("reading");');
  run('entry.text = "读书笔记"; syncCurrentPageGroup(); openCalendarScale("day")');
  assert.equal(run("entry.mode"), "daily");
  assert.equal(run("entry.text"), "原文");
  assert.equal(run("entry.pageGroups[1].text"), "读书笔记");
  run('openCalendarScale("day")');
  assert.equal(run("entry.pageGroups.length"), 2);
});
