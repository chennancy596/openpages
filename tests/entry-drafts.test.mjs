import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const STORAGE = "openpages.state.v1";
const date = "2026-12-13";

function journal(store = new Map(), book = "") {
  const nodes = new Map();
  for (const name of ["taskInput", "tagInput", "fragmentInput", "bulletInput", "bulletType", "saveState"]) {
    nodes.set("#" + name, {
      value: "", dataset: {}, setAttribute() {},
      addEventListener(event, callback) { this[event] = callback; },
    });
  }
  const context = vm.createContext({
    crypto: webcrypto, URLSearchParams, location: { search: "?book=" + book },
    document: {
      querySelector: selector => nodes.get(selector) || null,
      querySelectorAll: () => [],
      createElement: () => ({ content: { textContent: "" } }),
    },
    localStorage: {
      getItem: key => store.get(key) || null,
      setItem: (key, value) => store.set(key, value),
    },
    setTimeout() {}, clearTimeout() {},
  });
  const run = script => vm.runInContext(script, context);
  run(source.slice(0, source.lastIndexOf("\nstartApp();")));
  run(`
    for (const name of ["renderTags", "renderTasks", "renderFragments", "renderBullets", "renderSearch",
      "renderCalendar", "scheduleStats", "renderPageHistory", "renderTrash", "syncEntryFromForm"]) {
      globalThis[name] = () => {};
    }
    let lastMessage = "";
    notify = message => lastMessage = message;
    loadEntryIntoForm = () => restoreEntryDrafts(currentEntry());
    state.selectedDate = "${date}";
    bindEntryDrafts();
    loadEntryIntoForm();
  `);
  const input = field => nodes.get("#" + field + "Input");
  const type = (field, value) => { input(field).value = value; input(field).input(); };
  return { run, type, input, store };
}

test("save and reload keep four drafts and the chosen bullet type without submitting or indexing text", () => {
  const { run, type, store } = journal();
  for (const field of ["task", "tag", "fragment", "bullet"]) type(field, "私有-" + field);
  run('elements.bulletType.value = "event"; elements.bulletType.change()');
  assert.equal(run("saveNow()"), true);
  assert.match(run("lastMessage"), /草稿/);
  assert.deepEqual([...store.keys()], [STORAGE]);
  const restored = journal(store);
  for (const field of ["task", "tag", "fragment", "bullet"]) {
    assert.equal(restored.input(field).value, "私有-" + field);
    assert.equal(restored.run("currentEntry()." + field + "s.length"), 0);
  }
  assert.equal(restored.run("elements.bulletType.value"), "event");
  assert.equal(restored.run("hasUserContent(currentEntry())"), true);
  assert.equal(restored.run("currentEntry().versions.length"), 0);
  assert.doesNotMatch(restored.run("searchablePageText(currentEntry(), state.selectedDate)"), /私有/);
  assert.doesNotMatch(restored.run("JSON.stringify(versionData(currentEntry()))"), /私有/);
});

test("IME Enter and blur leave drafts unfinished, deliberate submission clears exactly that input", () => {
  const { run, type, input, store } = journal();
  for (const field of ["task", "fragment", "bullet", "tag"]) {
    type(field, "候选");
    input(field).keydown({ key: "Enter", isComposing: true });
    input(field).keydown({ key: "Enter", keyCode: 229 });
    input(field).blur?.();
    assert.equal(input(field).value, "候选");
    input(field).keydown({ key: field === "tag" ? "," : "Enter", preventDefault() {} });
    assert.equal(input(field).value, "");
    assert.equal(run("currentEntry()." + field + "s.length"), 1);
  }
  run("flushState()");
  assert.equal(journal(store).run("hasEntryDrafts(currentEntry())"), false);
});

test("draft stays with its page through date and spread changes, trash, restore and a new notebook", () => {
  const { run, type, input, store } = journal();
  type("task", "原页");
  run('commitSelectedDate("2026-12-14")');
  assert.equal(input("task").value, "");
  run('commitSelectedDate("2026-12-13"); currentEntry().pageGroups.push(capturePageGroup(createEntry(state.selectedDate))); commitPageGroup(1)');
  assert.equal(input("task").value, "");
  type("task", "续页");
  run("deleteCurrentPage()");
  assert.equal(input("task").value, "原页");
  run("undoDelete(state.trash[0].id, 1)");
  assert.equal(input("task").value, "续页");
  const id = webcrypto.randomUUID();
  store.set("openpages.books.v1", JSON.stringify([{ id, name: "第二本" }]));
  assert.equal(journal(store, id).input("task").value, "");
  assert.equal(journal(store).input("task").value, "续页");
});

test("an unsaved draft does not overwrite a second window's text or its other input", () => {
  const { run, store } = journal();
  run("flushState()");
  const first = journal(store);
  const second = journal(store);
  first.type("task", "甲");
  second.type("fragment", "乙");
  second.run('currentEntry().text = "新的正文"; persistState(); flushState()');
  assert.equal(first.run("flushState()"), true);
  const page = JSON.parse(store.get(STORAGE)).entries[date];
  assert.equal(page.text, "新的正文");
  assert.deepEqual(page.drafts, { task: "甲", fragment: "乙" });
  assert.equal(first.input("fragment").value, "乙");
});

test("simultaneous drafts in the same input are retained as separate unfinished pages", () => {
  const { run, store } = journal();
  run("flushState()");
  const first = journal(store);
  const second = journal(store);
  first.type("task", "甲");
  second.type("task", "乙");
  second.run("flushState()");
  first.run("flushState()");
  const groups = JSON.parse(store.get(STORAGE)).entries[date].pageGroups;
  assert.deepEqual(groups.map(page => page.drafts.task), ["甲", "乙"]);
  assert.equal(groups.every(page => page.tasks.length === 0), true);
});
