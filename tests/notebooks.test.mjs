import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadJournal } from "./helpers/journal.mjs";

const key = "openpages.books.v1";
const trip = { id: "d831ecdb-0d91-4316-a973-1358b5af98ac", name: "旅行" };

function shelf(book = "") {
  const store = new Map([[key, JSON.stringify([trip])]]);
  const nodes = new Map(), listeners = new Map(), visits = [];
  const element = () => ({
    dataset: {}, value: "", children: [],
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    setAttribute(key, value) { this[key] = value; },
    showModal() { this.open = true; },
    select() {}, focus() {},
  });
  for (const name of ["bookshelf","bookDialog","bookChoices","createBook","newBookName","renameBook",
    "bookHint","bookNameLabel","saveBookName","settingsBooks","settingsBookName","returnToNotebook span","saveState"]) {
    nodes.set("#" + name, element());
  }
  const node = id => nodes.get("#" + id);
  const context = vm.createContext({
    document: {
      querySelector: selector => nodes.get(selector) || null,
      querySelectorAll: () => [],
      createElement: element,
    },
    window: { addEventListener: (event, fn) => listeners.set(event, fn) },
    localStorage: { getItem: k => store.get(k) ?? null, removeItem: k => store.delete(k), setItem: (k,v) => store.set(k,v) },
    location: { pathname:"/openpages/", search: "?book=" + book, assign: url => visits.push(url) },
    crypto: webcrypto, URLSearchParams,
  });
  loadJournal(context);
  const run = source => vm.runInContext(source, context);
  run("settlePageTurn = syncEntryFromForm = () => {}; journalNotebooks.bind()");
  node("bookshelf").onclick();
  const submit = name => {
    node("newBookName").value = name;
    node("createBook").onsubmit({preventDefault() {}});
  };
  return { run, store, node, visits, submit, listeners, books: () => JSON.parse(store.get(key)) };
}

test("book names reject whitespace, full-width duplicates and the default name", () => {
  const { node, submit, visits, books } = shelf();
  for (const name of ["   ", "\u200b", " 我的手帐 ", " 旅行 "]) {
    submit(name);
    assert.equal(node("newBookName")["aria-invalid"], "true");
  }
  assert.deepEqual(books(), [trip]);
  assert.equal(visits.length, 0);
  submit("  周末  ");
  assert.equal(books()[1].name, "周末");
  assert.equal(visits[0], "/openpages/?book=" + books()[1].id);
});

test("switch and create capture pending form edits before navigation, even on a failed write", () => {
  const { node, run, submit, visits, books } = shelf();
  run('syncEntryFromForm = () => { hasPendingChanges = true; }; flushState = () => false;');
  submit("写生");
  assert.deepEqual(books(), [trip]);
  assert.equal(node("bookDialog").open, true);
  assert.equal(node("newBookName").value, "写生");
  assert.match(node("bookHint").textContent, /还没保存/);
  node("saveState").dataset.state = "saving";
  node("bookChoices").children[1].onclick();
  assert.match(node("bookHint").textContent, /正在保存/);
  assert.equal(visits.length, 0);
  run("flushState = () => true");
  submit("写生");
  assert.equal(books().length, 2);
  assert.equal(visits.length, 1);
});

test("renaming updates both current-book labels and keeps the original ID, position and storage key", () => {
  const { node, run, submit, visits, books } = shelf(trip.id);
  assert.equal(node("bookChoices").children[1]["aria-current"], "true");
  assert.equal(node("bookChoices").children[1].disabled, true);
  node("renameBook").onclick();
  submit("我的手帐");
  assert.deepEqual(books(), [trip]);
  submit(" ＡＢＣ ");
  assert.equal(node("settingsBookName").textContent, "ＡＢＣ");
  assert.equal(node("returnToNotebook span").textContent, "ＡＢＣ");
  assert.equal(run("STORAGE_KEY"), "openpages.state.v1." + trip.id);
  assert.equal(books()[0].id, trip.id);
  submit("abc");
  assert.equal(books().length, 1);
  assert.equal(visits.length, 0);
  node("bookChoices").children[0].onclick();
  assert.equal(visits[0], "/openpages/");
});

test("a rename made while this window was editing keeps the newer book name", () => {
  const { node, submit, store, listeners, books } = shelf(trip.id);
  node("renameBook").onclick();
  store.set(key, JSON.stringify([{ ...trip, name: "另一处修改" }]));
  listeners.get("storage")({key});
  submit("旧窗的名字");
  assert.equal(books()[0].name, "另一处修改");
  assert.equal(node("returnToNotebook span").textContent, "另一处修改");
  assert.match(node("bookHint").textContent, /另一个窗口/);
});

test("settings keep page history outside the Plus message and make backup scope explicit", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const settings = html.split('data-panel="open">')[1].split("</aside>")[0];
  assert.match(settings, /id="backupScope"/);
  assert.match(settings, /恢复整本备份会替换当前手帐/);
  assert.match(settings, /id="pageSettings"[\s\S]*id="saveVersionButton"[\s\S]*id="restoreLastVersionButton"/);
  assert.doesNotMatch(settings, /id="migrateTasksButton"/);
  assert.equal(html.match(/id="migrateTasksButton"/g).length, 1);
});

test("recovering a copy reserves a new ID, preserves names and rolls back a failed shelf write", () => {
  const { run, store, books, visits } = shelf();
  const before = store.size;
  const raw = JSON.stringify({ version: 1, entries: {} });
  const copy = run('journalNotebooks.restoreCopy("旅行", ' + JSON.stringify(raw) + ')');
  assert.equal(copy.name, "旅行 2");
  assert.notEqual(copy.id, trip.id);
  assert.equal(store.get("openpages.state.v1." + copy.id), raw);
  assert.deepEqual(visits, []);
  assert.equal(books()[0].name, "旅行");
  assert.throws(() => run('journalNotebooks.restoreCopy("旅行", JSON.stringify({ ink: "opmedia:v1:foreign" }))'));
  run(`
    const write = localStorage.setItem;
    localStorage.setItem = (key,value) => {
      if (key === BOOK_LIST_KEY) throw new Error("quota");
      write(key,value);
    };
  `);
  assert.throws(() => run('journalNotebooks.restoreCopy("旧册", "{}")'), /quota/);
  assert.equal(store.size, before + 1);
  assert.equal(books().length, 2);
});
