import { loadJournal } from "./helpers/journal.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

function app() {
  const context = vm.createContext({
    document: {
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: () => ({ content: { textContent: "" } }),
    },
    localStorage: { getItem: () => null },
    crypto: webcrypto, setTimeout, clearTimeout, console,
  });
  loadJournal(context);
  vm.runInContext('const key = "2026-12-13", group = createEntry(key);', context);
  return code => vm.runInContext(code, context);
}

test("a right-page search opens that disclosure after navigating to the requested spread", () => {
  const run = app();
  run(`
    group.text = "山茶花开了";
    group.fragments = [{ text: "另一条" }, { text: "胶片送去冲洗" }];
    const hit = reviewTarget(group, "冲洗");
    const details = { open: false };
    const paper = { classList: { contains: name => name === "paper-page--right" } };
    const item = { closest: selector => selector === "details" ? details : paper };
    let side = "", opened = false;
    elements.journalSpread = { querySelectorAll: selector => opened && selector === "#fragmentList li" ? [null, item] : [] };
    openPageGroupForDate = (day, index) => {
      opened = true;
      state.selectedDate = day;
      group.activePageGroup = index;
    };
    currentEntry = () => group;
    setMobilePage = page => { side = page; };
    globalThis.requestAnimationFrame = () => {};
    openReviewPage(key, 1, hit);
  `);
  assert.equal(run("side"), "ink");
  assert.equal(run("details.open"), true);
  assert.equal(run("group.activePageGroup"), 1);
  assert.equal(run('reviewTarget(group, "山茶").selector'), "#journalEditor");
  assert.equal(run('reviewExcerpt(group, key, "冲洗")'), "胶片送去<mark>冲洗</mark>");
});

test("bookmarked notes and tasks have useful excerpts, while draft text stays private", () => {
  const run = app();
  run('group.bookmarked = true; group.drafts = { fragment: "尚未贴上的私密文字" };');
  assert.equal(run("pageGroupExcerpt(group)"), "有未提交的草稿");
  assert.equal(run('searchablePageText(group, key).includes("私密文字")'), false);
  run('group.tasks = [{ text: "取包裹" }];');
  assert.equal(run("pageGroupExcerpt(group)"), "取包裹");
  run('group.fragments = [{ text: "<地址>" }];');
  assert.equal(run('reviewExcerpt(group, key, "")'), "&lt;地址&gt;");
  assert.equal(run('reviewTarget(group, "包裹").selector'), "#taskList li");
});

test("dates and labels direct users to the exact plan cell or tag", () => {
  const run = app();
  run('group.mode = "weekly"; group.week[key] = "发邀请";');
  assert.equal(run('reviewTarget(group, "邀请").index'), 6);
  run('group.mode = "monthly"; group.modules.monthly = { days: { [key]: "赶火车" } };');
  assert.match(run('reviewTarget(group, "火车").selector'), /data-day-note="2026-12-13"/);
  run('group.mode = "daily"; group.text = "一起旅行"; group.tags = ["美食", "旅行"];');
  assert.equal(run('reviewTarget(group, "", "旅行").index'), 1);
});

test("a month renders only its own editable dates, four to six weeks, and safe saved text", () => {
  const run = app();
  run(`const root = { querySelector: () => ({ addEventListener() {} }) };`);
  for (const [key, weeks, days] of [["2027-02-01", 4, 28], ["2026-12-01", 5, 31], ["2026-03-01", 6, 31]]) {
    const html = run(`
      state.selectedDate = "${key}";
      journalLayouts.renderMonthlyCollection(root, { days: { "${key}": "花环制作 <备注>" } });
      root.innerHTML;
    `);
    assert.equal((html.match(/data-collection-date=/g) || []).length, weeks * 7);
    assert.equal((html.match(/data-day-note=/g) || []).length, days);
    assert.match(html, /花环制作 &lt;备注&gt;/);
    assert.match(html, /aria-label="\d+年\d+月1日 星期.的备注"/);
  }
});

test("a draft on an otherwise full page opens the input without leaking the draft in results", () => {
  const run = app();
  run(`
    group.text = "去看展";
    group.drafts = { tag: "  ", task: "我的取票号码" };
    const pages = [{ group, key, index: 0 }];
    const target = reviewTarget(group, "", "", "drafts");
  `);
  assert.equal(run('filterJournalPages(pages, {progress:"drafts"}).length'), 1);
  assert.equal(run('filterJournalPages(pages, {progress:"drafts", query:"取票号码"}).length'), 0);
  assert.equal(run('target.selector'), "#taskInput");
  assert.equal(run('reviewExcerpt(group, key, "看展", target)'), "有未提交的草稿");
  assert.equal(run('group.drafts.task = ""; filterJournalPages(pages, {progress:"drafts"}).length'), 0);
});

test("pending tasks target a rendered control, ignoring templates, events and completed items", () => {
  const run = app();
  run(`
    group.tasks = [{text:DEFAULT_TASK_TEXTS[0]}, {text:"已办", done:true}];
    const pending = () => filterJournalPages([{group,key}], {progress:"pending"}).length;
    const target = () => reviewTarget(group, "", "", "pending");
  `);
  assert.equal(run("pending()"), 0);
  assert.equal(run("group.tasks.push({text:DEFAULT_TASK_TEXTS[0], userCreated:true}); pending()"), 1);
  assert.equal(run("target().index"), 1);
  assert.equal(run('group.mode = "bullet"; group.bullets = [{type:"event", text:"生日"}]; pending()'), 0);
  assert.equal(run('group.bullets.push({type:"task",text:"寄信"}); target().selector'), "#bulletList li");
  assert.equal(run("target().index"), 1);
  assert.equal(run("group.bullets[1].done = true; pending()"), 0);
});
