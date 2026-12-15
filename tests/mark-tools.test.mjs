import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../assets/journal/marks.js", import.meta.url), "utf8");

function drawing() {
  const page = { mode: "daily", marks: { left: [], right: [] } };
  const document = {
    querySelector: selector => selector.startsWith(".paper-page") ? { getClientRects: () => [1] } : null,
  };
  const context = vm.createContext({
    page, document, currentEntry: () => page, pageHistoryKey: () => "2026-12-14:spread",
    state: { selectedDate: "2026-12-14" },
    syncEntryFromForm() {}, renderPageHistory() {},
    copyEntryForChange: entry => ({ ...entry }),
    versionData: structuredClone,
    addEntryVersion(_next, data, kind) { context.snapshot = { data, kind }; },
    commitPageChange({ next }) { Object.assign(page, next); return true; },
    persistState() {}, scheduleStateWrite() {}, elements: {}, journalJobs: { cancel() {}, frame() {} },
    clamp: (x, min, max) => Math.max(min, Math.min(max, x)),
    notify(message, action) { if (action) context.toast = action; },
  });
  vm.runInContext(source, context);
  const run = code => vm.runInContext(code, context);
  return { run, page, context, document };
}

test("explicitly clearing both leaves creates one undoable step, and redo covers both", () => {
  const { run, page } = drawing();
  page.marks.left.push({ p: [[1, 2]] });
  page.marks.right.push({ p: [[3, 4]] });
  const saved = JSON.stringify(page.marks);
  run('clearPageMarks(markClearTarget(), "both")');
  assert.equal(run("markHistory.length"), 1);
  assert.equal(page.marks.left.length + page.marks.right.length, 0);
  run("toast.run()");
  assert.equal(JSON.stringify(page.marks), saved);
  run("redoMark()");
  assert.equal(page.marks.left.length + page.marks.right.length, 0);
});

test("a later stroke survives stale toast undo and a hidden page is never cleared", () => {
  const { run, page, document } = drawing();
  document.querySelector = selector => selector.endsWith("left") ? { getClientRects: () => [1] } : null;
  page.marks.left.push({ p: [[1, 2]] });
  page.marks.right.push({ p: [[3, 4]] });
  run('clearPageMarks(markClearTarget(), "left"); setMarksFor(page, "left", [{p:[[5,6]]}]); toast.run();');
  assert.equal(page.marks.right[0].p[0][0], 3);
  assert.equal(page.marks.left[0].p[0][0], 5);
  run("undoMark(); undoMark()");
  assert.equal(page.marks.left[0].p[0][0], 1);
});

test("history cannot overwrite a different layout or changed handwriting from another window", () => {
  const { run, page } = drawing();
  run('setMarksFor(page, "left", [{p:[[1,2]]}])');
  page.mode = "weekly";
  run("undoMark()");
  assert.equal(page.marks.left.length, 1);
  page.mode = "daily";
  page.marks.left = [{ p: [[3, 4]] }];
  run("undoMark()");
  assert.equal(page.marks.left[0].p[0][0], 3);
  assert.equal(run("lastPageStep(markFuture)"), -1);
});

test("cloned page data still permits undo after a round trip", () => {
  const { run, page } = drawing();
  run('setMarksFor(page, "right", [{p:[[1,2]]}])');
  page.marks = structuredClone(page.marks);
  run("undoMark()");
  assert.equal(page.marks.right.length, 0);
  run("redoMark()");
  assert.equal(page.marks.right[0].p[0][0], 1);
});

test("a coalesced pointer event reads one bounding box and repaints just the active leaf", () => {
  const { run, context, page } = drawing();
  const reads = [];
  let rects = 0;
  const canvas = {
    dataset: { side: "left" },
    parentElement: { clientWidth: 100, clientHeight: 180 },
    setPointerCapture() {},
    getBoundingClientRect() { rects++; return { width: 100, height: 180, top: 0, left: 0 }; },
  };
  const samples = Array.from({length: 9}, (_, i) => ({ clientX: i, clientY: i + 1 }));
  context.event = { currentTarget: canvas, pointerId: 4, ...samples[0], preventDefault() {}, getCoalescedEvents: () => samples };
  context.elements.journalSpread = { querySelector(selector) { reads.push(selector); return null; } };
  context.journalJobs.frame = (key, callback) => callback();
  run('activeTool = "pen"; startMark(event); moveMark(event); endMark(event)');
  assert.equal(rects, 2);
  assert.equal(reads.length, 2);
  assert.equal(reads.every(selector => selector.endsWith("left")), true);
  const stroke = page.marks.left[0];
  assert.equal(stroke.p.length, 10);
  assert.equal("pointer" in stroke || "key" in stroke || "mode" in stroke, false);
});

test("a pointer released after a mode change cannot write to the new layout", () => {
  const { run, page } = drawing();
  run('markStroke = {pointer:1, key:pageHistoryKey(), mode:"weekly", side:"left", p:[[0,1]]}; endMark()');
  assert.equal(page.marks.left.length, 0);
  assert.equal(run("markHistory.length"), 0);
});

test("toolbar buttons and colour input stay mounted while users pick inks and use arrow keys", () => {
  const { run, context, document } = drawing();
  const control = (dataset = {}) => ({
    dataset, style: { setProperty() {}, removeProperty() {} },
    getAttribute(name) { return this[name]; },
    setAttribute(name, value) { this[name] = value; },
    addEventListener(name, callback) { this[name] = callback; },
    focus() { document.activeElement = this; },
    blur() { document.activeElement = null; },
    matches: selector => selector === "button",
  });
  const tools = ["type", "pen", "marker", "eraser"].map(tool => control({tool}));
  const group = { querySelectorAll: () => tools };
  for (const button of tools) button.closest = selector => selector === "button" ? button : selector.includes("group") ? group : null;
  const colors = Array.from({length: 6}, () => control());
  const picker = { ...control(), parentElement: control(), matches: selector => selector === "[data-custom-color]" };
  const ink = {
    ...control(),
    querySelectorAll: selector => selector === "[data-tool-color]" ? colors : [],
    querySelector: selector => selector === "[data-custom-color]" ? picker : control(),
    set innerHTML(value) { assert.fail("Replacing the colour picker would lose focus"); },
  };
  let builds = 0;
  const dock = {
    ...control(), querySelector: () => ink, querySelectorAll: () => tools,
    set innerHTML(html) {
      builds++;
      assert.equal((html.match(/class="tool-step"/g) || []).length, 2);
    },
  };
  document.querySelector = selector => selector === ".context-tools" ? { prepend() {} } : null;
  document.createElement = () => dock;
  context.INK_PALETTES = { stationery: { colors: ["#889900", "#0099aa"] } };
  context.state = { inkPalette: "stationery" };
  context.elements = { body: control(), journalSpread: { ...control(), querySelector: () => null } };
  run('setTool("type")');
  tools[1].focus();
  dock.click({ target: tools[1] });
  assert.equal(document.activeElement, tools[1]);
  assert.equal(tools[1]["aria-pressed"], "true");
  let prevented = false;
  dock.keydown({ key: "ArrowRight", target: tools[1], preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(document.activeElement, tools[2]);
  picker.focus();
  for (const value of ["#0022cc", "#1144dd"]) {
    picker.value = value;
    dock.input({ target: picker });
    assert.equal(document.activeElement, picker);
    assert.equal(run("toolColor"), value);
  }
  dock.click({ target: tools[2] });
  assert.equal(tools[1]["aria-pressed"], "false");
  assert.equal(tools[2]["aria-pressed"], "true");
  assert.equal(colors.filter(button => !button.hidden).length, 4);
  dock.click({ target: tools[1] });
  assert.equal(picker.value, "#1144dd");
  assert.equal(builds, 1);
});

test("smoothing applies to new pen marks and leaves previous geometry unchanged", () => {
  const { run } = drawing();
  run("const points = [[0, 0, 1], [1, 1, 1], [2, 0, 1]]");
  assert.equal(run("smoothPoints(points, 0) === points"), true);
  assert.equal(run("smoothPoints(points)[1][1]"), 0.25);
  assert.equal(run("smoothPoints(points, 80)[1][1]"), 0.0625);
  assert.equal(run("points[1][1]"), 1);
  assert.equal(run("new Set(Array.from({length:9}, (_,i) => smoothPoints(points, i * 10)[1][1])).size"), 9);
});

test("all twelve pen widths are distinct and the three shortcuts keep original stroke geometry", () => {
  const { run } = drawing();
  const widths = [...run("Array.from({length:12}, (_, i) => penWidth(i + 1))")];
  assert.ok(widths.every((value, i) => i === 0 || value > widths[i - 1]));
  assert.deepEqual([widths[1], widths[3], widths[5]], [0.0028, 0.0042, 0.0064]);
});

test("book settings restore the extra nib types, fine width and ink color", () => {
  const { run, context } = drawing();
  for (const brush of ["ballpoint", "monoline", "gel"]) {
    context.state = { inkBrush: brush, inkSize: 11, inkColor: "#ABCDEF" };
    run("markTools.syncPalette()");
    assert.equal(run("penKind"), brush);
    assert.equal(run("toolSize"), 11);
    assert.equal(run("toolColor"), "#abcdef");
  }
});

test("clearing a visible legacy canvas participates in undo without touching modern handwriting", () => {
  const { run, page, context } = drawing();
  page.strokes = [{ points: [{ x: 1, y: 2 }] }];
  page.ink = "data:image/png;base64,legacy";
  const original = JSON.stringify(page);
  context.journalInk = { restoreInk() {} };
  context.elements.inkCanvas = { getClientRects: () => [] };
  run("clearLegacyInk()");
  assert.equal(JSON.stringify(page), original);
  assert.equal(run("markHistory.length"), 0);
  context.elements.inkCanvas.getClientRects = () => [1];
  run("clearLegacyInk()");
  assert.equal(page.ink, "");
  assert.equal(page.strokes.length, 0);
  run("toast.run()");
  assert.equal(JSON.stringify(page), original);
  run('redoMark(); setMarksFor(page, "left", [{p:[[0,0]]}]); toast.run()');
  assert.equal(page.marks.left.length, 1);
  assert.equal(page.ink, "");
  run("undoMark(); undoMark()");
  assert.equal(JSON.stringify(page), original);
  page.ink = "changed by another window";
  run("redoMark()");
  assert.equal(page.ink, "changed by another window");
});

test("a pre-clear snapshot and the requested scope are bound to the original page", () => {
  const { run, page, context } = drawing();
  page.marks.left.push({ p: [[0.3, 0.4]] });
  page.marks.right.push({ p: [[0.7, 0.4]] });
  const saved = JSON.stringify(page.marks);
  run("const target = markClearTarget()");
  context.document.querySelector = () => null; // rotating does not change the user's choice
  run('clearPageMarks(target, "right")');
  assert.equal(JSON.stringify(context.snapshot.data.marks), saved);
  assert.equal(context.snapshot.kind, "manual");
  assert.equal(page.marks.left.length, 1);
  assert.equal(page.marks.right.length, 0);
  run('clearPageMarks(target, "right")');
  assert.equal(run("markHistory.length"), 1);
  run("undoMark()");
  assert.equal(JSON.stringify(page.marks), saved);
});

test("a stale scope, a new layout, or a rejected write leaves ink and history alone", () => {
  const { run, page, context } = drawing();
  page.marks.left.push({ p: [[0.3, 0.4]] });
  const saved = JSON.stringify(page.marks);
  run("const target = markClearTarget()");
  context.pageHistoryKey = () => "other:spread";
  run('clearPageMarks(target, "left")');
  context.pageHistoryKey = () => "2026-12-14:spread";
  page.mode = "weekly";
  run('clearPageMarks(target, "left")');
  page.mode = "daily";
  page.marks = structuredClone(page.marks);
  run('clearPageMarks(target, "left")');
  assert.equal(context.snapshot, undefined);
  context.commitPageChange = () => false;
  run('clearPageMarks(markClearTarget(), "left")');
  assert.equal(JSON.stringify(context.snapshot.data.marks), saved);
  assert.equal(JSON.stringify(page.marks), saved);
  assert.equal(run("markHistory.length"), 0);
  assert.equal(context.toast, undefined);
});

test("coalesced samples and the final pointer position form one continuous erase and one undo", () => {
  const { run, context, page } = drawing();
  const canvas = {
    dataset: { side: "left" }, parentElement: { clientWidth: 400, clientHeight: 600 },
    clientHeight: 600, setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 600 }),
  };
  const line = y => ({ t: "pen", p: [[0.2, y], [0.8, y]] });
  page.marks.left = [line(0.25), line(0.6), line(0.9)];
  const saved = JSON.stringify(page.marks);
  const base = { currentTarget: canvas, pointerId: 2, clientX: 200, preventDefault() {} };
  context.down = { ...base, clientY: 150, type: "pointerdown" };
  context.move = { ...base, clientY: 150, type: "pointermove",
    getCoalescedEvents: () => [{ clientX: 200, clientY: 50 }] };
  context.up = { ...base, clientY: 280, type: "pointerup" };
  run('activeTool = "eraser"; startMark(down); moveMark(move)');
  assert.equal(page.marks.left.length, 2);
  run("endMark(up); endMark(up)");
  assert.equal(page.marks.left.length, 1);
  assert.equal(run("markHistory.length"), 1);
  run("undoMark()");
  assert.equal(JSON.stringify(page.marks), saved);
  run("redoMark()");
  assert.equal(page.marks.left.length, 1);
});

test("the eraser follows visible pressure, flat highlighter ends and smoothed outlines", () => {
  const { run, context } = drawing();
  const hit = (stroke, x, y) => {
    context.stroke = stroke;
    context.point = [x, y];
    return run("markTarget(stroke, 1000).swept(point, point)");
  };
  const marker = { t: "marker", p: [[0.2, 0.1], [0.8, 0.1]] };
  assert.equal(hit(marker, 500, 121), true);  // 13px half-width + 9px eraser
  assert.equal(hit(marker, 500, 123), false);
  assert.equal(hit(marker, 810, 100), false); // flat end
  const brush = { t: "pen", b: "brush", w: 12, p: Array.from({length: 21}, (_, i) => [i / 20, 0.1, 1]) };
  assert.equal(hit(brush, 500, 123), true);
  assert.equal(hit(brush, 500, 126), false);
  assert.equal(hit({ ...brush, b: "monoline" }, 500, 123), false);
  const v = { t: "pen", p: [[0.42, 0.2], [0.5, 0.1], [0.58, 0.2]] };
  assert.equal(hit(v, 500, 100), false);
  assert.equal(hit(v, 500, 180), true);
});

test("a swipe outside the leaf never tracks its binding or builds distant stroke geometry", () => {
  const { run, context, page } = drawing();
  const canvas = {
    dataset: { side: "left" }, parentElement: { clientWidth: 400, clientHeight: 600 },
    clientHeight: 600, setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 600 }),
  };
  const edge = { t: "pen", p: [[0.99, 0.3], [0.99, 0.6]] };
  page.marks.left = [edge, ...Array.from({ length: 500 }, () => ({ t: "pen", p: [[0.2, 0.1], [0.4, 0.5]] }))];
  const base = { currentTarget: canvas, pointerId: 2, preventDefault() {} };
  context.down = { ...base, clientX: 350, clientY: 40, type: "pointerdown" };
  context.move = { ...base, clientX: 460, clientY: 40, type: "pointermove" };
  context.up = { ...base, clientX: 460, clientY: 300, type: "pointerup" };
  run('activeTool = "eraser"; startMark(down); moveMark(move); endMark(up)');
  assert.equal(page.marks.left.length, 501);
  assert.equal(run("markHistory.length"), 0);
  assert.equal(run("page.marks.left.some(stroke => markTargets.has(stroke))"), false);
});

test("a tap on a highlighter edge preserves the nearby parallel line and right click is inert", () => {
  const { run, context, page } = drawing();
  const canvas = {
    dataset: { side: "left" }, parentElement: { clientWidth: 600, clientHeight: 820 },
    clientHeight: 820, setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 600, height: 820 }),
  };
  const line = y => ({ t: "marker", p: [[0.2, y], [0.8, y]] });
  const neighbor = line(0.56);
  page.marks.left = [line(0.50), neighbor];
  context.down = { currentTarget: canvas, pointerId: 2, pointerType: "mouse", clientX: 300, clientY: 316, button: 2, preventDefault() {} };
  run('activeTool = "eraser"; startMark(down); endMark()');
  assert.equal(page.marks.left.length, 2);
  context.down.button = 0;
  run("startMark(down); endMark()");
  assert.equal(page.marks.left.length, 1);
  assert.equal(page.marks.left[0], neighbor);
});
