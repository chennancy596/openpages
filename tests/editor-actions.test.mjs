import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import vm from "node:vm";
import { loadJournal } from "./helpers/journal.mjs";

function editor() {
  function node() {
    return {
      children: [], content: { textContent: "" }, dataset: {}, classList: { toggle() {} },
      set innerHTML(html) { this.children = []; },
      append(...items) { this.children.push(...items); },
      setAttribute(key, value) { this[key] = value; },
      removeAttribute(key) { delete this[key]; },
      addEventListener(event, fn) { this[event] = fn; },
      focus() { this.focused = true; },
    };
  }
  const context = vm.createContext({
    document: { querySelector: () => null, querySelectorAll: () => [], createElement: node },
    crypto: webcrypto, localStorage: { getItem: () => null }, node,
  });
  loadJournal(context);
  const run = script => vm.runInContext(script, context);
  run(`
    for (const key of ["taskList", "taskCount", "tagList", "fragmentList", "bulletList", "photoGrid", "taskInput"]) {
      elements[key] = node();
    }
    const undoButton = node();
    elements.actionToast = { querySelector: () => undoButton };
    let toast, saves = 0;
    notify = (message, action) => { toast = {message, action}; };
    reviewPanel.renderSearch = scheduleStats = () => {};
    persistState = () => { saves++; syncCurrentPageGroup(); };
    state.selectedDate = "2026-12-14";
    const page = currentEntry();
    const remove = (parent, index = 0, detail = 1) => parent.children[index].children.at(-1).click({detail});
  `);
  return run;
}

test("all five editor lists undo one removal without rolling back later edits", () => {
  const run = editor();
  for (const [field, list, render] of [
    ["tags", "tagList", "renderTags"], ["tasks", "taskList", "renderTasks"],
    ["fragments", "fragmentList", "renderFragments"], ["bullets", "bulletList", "renderBullets"],
    ["photos", "photoGrid", "renderPhotos"],
  ]) {
    const order = run(`(() => {
      const rows = page.${field};
      const make = id => "${field}" === "tags" ? id : { id, text: id, caption: id, done: false };
      rows.push(make("A"), make("B"), make("C"));
      ${render}();
      remove(elements.${list}, 1);
      if (rows.length !== 2 || toast.action.label !== "撤销") return false;
      rows.unshift(make("D"));
      page.text = "later edit";
      toast.action.run();
      return rows.map(row => row.id || row).join("") + page.text;
    })()`);
    assert.equal(order, "DABClater edit", field);
  }
  assert.equal(run("saves"), 10);
});

test("undo neither crosses dates or spreads nor overwrites an item re-added with the same ID", () => {
  for (const change of [
    'state.selectedDate = "2026-12-15"',
    'page.pageGroups.push(capturePageGroup(createEntry(state.selectedDate))); page.activePageGroup = 1; applyPageGroup(page, page.pageGroups[1], state.selectedDate)',
    'state.entries[state.selectedDate] = clonePageValue(page)',
    'page.tasks.push({id:"A", text:"新内容"})',
  ]) {
    const run = editor();
    run(`page.tasks.push({id:"A", text:"旧内容"}); renderTasks(); remove(elements.taskList); ${change}; toast.action.run()`);
    assert.equal(run('currentEntry().tasks.some(item => item.text === "旧内容")'), false);
    assert.equal(run('saves'), 1);
  }
});

test("keyboard removal focuses Undo and the task field after restoration, toggling keeps the checkbox", () => {
  const run = editor();
  run(`
    page.tasks.push({ id:"A", text:"还书" });
    renderTasks();
    const box = elements.taskList.children[0].children[0];
    box.checked = true; box.change();
  `);
  assert.equal(run('box["aria-label"]'), "还书");
  assert.equal(run("elements.taskList.children[0].children[0] === box"), true);
  assert.equal(run("elements.taskCount.textContent"), "1/1");
  run("remove(elements.taskList, 0, 0)");
  assert.equal(run("undoButton.focused"), true);
  run("toast.action.run()");
  assert.equal(run("elements.taskInput.focused"), true);
  assert.equal(run("page.tasks[0].done"), true);
});

test("an outstanding image read stops on date, spread or restored-list changes, even if decoding failed", async () => {
  for (const change of [
    'state.selectedDate = "2026-12-15"; throw Error("bad")',
    'page.pageGroups.push(capturePageGroup(createEntry(state.selectedDate))); page.activePageGroup = 1; applyPageGroup(page, page.pageGroups[1], state.selectedDate)',
    'page.photos = []',
  ]) {
    const run = editor();
    await run(`
      let count = 0;
      compressPhoto = async () => {
        if (++count === 2) { ${change}; }
        return "data:image/png;base64,AA";
      };
      addPhotos([{ name:"1" }, { name:"2" }, { name:"3" }])
    `);
    assert.equal(run("count"), 2);
    assert.equal(run("saves"), 1);
    assert.equal(run("currentEntry().photos.length"), 0);
    assert.match(run("toast.message"), /原页已加入 1 张/);
  }
});

test("mixed photo batches report unreadable files once and keep picker order", async () => {
  const run = editor();
  await run(`
    compressPhoto = async file => { if (file.bad) throw Error(); return "data:image/png;base64,AA"; };
    addPhotos([{name:"a"}, {bad:true}, {type:"text/plain"}, {name:"b"}])
  `);
  assert.equal(run("page.photos.map(item => item.name).join()"), "a,b");
  assert.match(run("toast.message"), /另有 2 张未能读取/);
  await run("addPhotos([{bad:true}])");
  assert.match(run("toast.message"), /无法读取/);
  assert.equal(run("saves"), 2);
});

test("photo re-encoding keeps an alpha-capable format and releases object URLs even on decode failure", async () => {
  const run = editor();
  run(`
    let released = 0;
    const URL = { createObjectURL: file => file.name, revokeObjectURL() { released++; } };
    class Image {
      naturalWidth = 3200;
      naturalHeight = 1800;
      async decode() { if (this.src === "bad") throw Error("decode"); }
    }
    document.createElement = () => ({
      getContext: () => ({ drawImage() {} }),
      toDataURL(format) { return "data:" + format + ";" + this.width + "x" + this.height; }
    });
  `);
  assert.equal(await run('compressPhoto({type:"image/png"}, true)'), "data:image/webp;1600x900");
  assert.equal(await run('compressPhoto({type:"image/jpeg"})'), "data:image/jpeg;1600x900");
  await assert.rejects(run('compressPhoto({name:"bad"})'), /decode/);
  assert.equal(run("released"), 3);
});

test("inline editing ignores composing Enter and restores the original on Escape", () => {
  const run = editor();
  run(`
    page.tasks.push({id:"A", text:"还书"});
    renderTasks();
    const [box, label] = elements.taskList.children[0].children;
    label.isConnected = true;
    label.focus();
    label.textContent = "  借书  ";
    label.input();
    label.keydown({ key:"Enter", isComposing:true });
  `);
  assert.equal(run("page.tasks[0].text"), "借书");
  assert.equal(run('box["aria-label"]'), "借书");
  run('label.keydown({ key:"Escape", preventDefault() {} })');
  assert.equal(run("label.textContent"), "还书");
  assert.equal(run("page.tasks[0].text"), "还书");
});

test("empty and detached inline edits do not replace the record or start saves", () => {
  const run = editor();
  run(`
    const note = {text:"茶"};
    const label = listText(note, "便签");
    label.isConnected = true;
    label.focus();
    label.textContent = " ";
    label.input();
    label.blur();
  `);
  assert.equal(run("label.textContent"), "茶");
  run('label.isConnected = false; label.textContent = "咖啡"; label.input()');
  assert.equal(run("note.text"), "茶");
  assert.equal(run("saves"), 0);
});
