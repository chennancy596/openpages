import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { loadJournal } from "./helpers/journal.mjs";

function drawer() {
  const controls = new Map();
  function control(value = "") {
    return {
      value, children: [], dataset: {}, classList: { toggle() {} },
      addEventListener(event, fn) { this[event] = fn; },
      setAttribute(name, value) { this[name] = value; },
      setCustomValidity(message) { this.validity = message; },
      focus() { this.focused = true; },
      querySelector() { return { textContent: "" }; },
      append(item) { this.children.push(...(item.fragment ? item.children : [item])); },
      replaceChildren() { this.children = []; },
      get selectedOptions() { return [{ textContent: this.value }]; },
    };
  }
  for (const name of [
    "searchInput", "searchResults", "reviewSummary", "reviewFilters", "reviewFilterToggle",
    "reviewTagFilter", "reviewStartDate", "reviewEndDate", "reviewDateLabel", "reviewResetButton",
    "reviewMoreButton", "bookmarkPageButton",
  ]) controls.set(name, control());
  for (const name of ["reviewTypeFilter", "reviewMediaFilter", "reviewProgressFilter"]) {
    controls.set(name, control("all"));
  }
  const context = vm.createContext({
    document: {
      querySelector: selector => controls.get(selector.slice(1)) || null,
      querySelectorAll: () => [],
      createElement: () => control(),
      createDocumentFragment: () => ({ ...control(), fragment: true }),
    },
    localStorage: { getItem: () => null }, crypto: webcrypto, setTimeout, clearTimeout,
  });
  loadJournal(context);
  const run = code => vm.runInContext(code, context);
  run('reviewPanel.bindReviewControls()');
  return { ...Object.fromEntries(controls), run };
}

test("media criteria show a useful empty state, clear with the other filters, and restore all pages", () => {
  const ui = drawer();
  ui.run('currentEntry().text = "试写"; reviewPanel.renderSearch({force:true})');
  ui.reviewMediaFilter.value = "photos";
  ui.reviewFilters.change();
  assert.match(ui.searchResults.children[0].textContent, /还没有照片/);
  assert.equal(ui.reviewResetButton.hidden, false);
  ui.reviewMediaFilter.value = "ink";
  ui.reviewFilters.change();
  assert.match(ui.searchResults.children[0].textContent, /还没有手写/);
  ui.reviewStartDate.value = "2026-12-14";
  ui.reviewEndDate.value = "2026-12-13";
  ui.reviewProgressFilter.value = "drafts";
  ui.reviewFilters.change();
  assert.match(ui.reviewEndDate.validity, /结束日期/);
  ui.reviewResetButton.click();
  assert.equal(ui.reviewEndDate.validity, "");
  assert.equal(ui.reviewMediaFilter.value, "all");
  assert.equal(ui.reviewProgressFilter.value, "all");
  assert.equal(ui.reviewResetButton.hidden, true);
  assert.equal(ui.searchResults.children[0].className, "review-page");
  assert.equal(ui.reviewFilterToggle.focused, true);
});

test("load more preserves earlier results, IME duplicates do not rebuild, and a new filter starts at 20", () => {
  const ui = drawer();
  ui.run('for (let n=1; n<=25; n++) { const key="2026-04-"+String(n).padStart(2,"0"); state.entries[key]={...createEntry(key), text:"车票", marks:{left:[{}]}}; }');
  ui.run('reviewPanel.renderSearch({force:true})');
  ui.searchInput.compositionstart();
  ui.searchInput.value = "车";
  ui.searchInput.input({ isComposing: true });
  ui.searchInput.value = "车票";
  ui.searchInput.compositionend();
  const first = ui.searchResults.children[0];
  assert.equal(ui.searchResults.children.length, 20);
  ui.searchInput.input({ isComposing: false });
  assert.equal(ui.searchResults.children[0], first);
  ui.reviewMoreButton.click();
  assert.equal(ui.searchResults.children[0], first);
  assert.equal(ui.searchResults.children.length, 25);
  assert.equal(ui.searchResults.children[20].focused, true);
  assert.equal(ui.reviewMoreButton.hidden, true);
  ui.reviewMediaFilter.value = "ink";
  ui.reviewFilters.change();
  assert.equal(ui.searchResults.children.length, 20);
  assert.equal(ui.reviewMoreButton.hidden, false);
});
