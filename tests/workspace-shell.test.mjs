import { loadJournal } from "./helpers/journal.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import vm from "node:vm";

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

function app() {
  const nodes = new Map();
  let document;
  function node(dataset = {}) {
    const classes = new Set();
    const attributes = {};
    const label = { textContent: "" };
    return {
      dataset, attributes, isConnected: true, hidden: false, inert: false,
      classList: {
        add: (...items) => items.forEach((item) => classes.add(item)),
        remove: (...items) => items.forEach((item) => classes.delete(item)),
        contains: (item) => classes.has(item),
        toggle: (item, on) => on ? classes.add(item) : classes.delete(item),
      },
      setAttribute: (key, value) => { attributes[key] = value; },
      querySelector: () => label,
      focus() { document.activeElement = this; },
    };
  }
  document = {
    body: node(), activeElement: node(),
    querySelector: (selector) => nodes.get(selector) || null,
    querySelectorAll: () => [],
    createElement: () => ({ content: { textContent: "" } }),
  };
  for (const selector of [".workspace", ".sidebar", "#journalSpread", "#penOptions", "#inkOptionsToggle", "#rightDock", "#dockCloseButton", "#dockOverlay"]) nodes.set(selector, node());
  const context = vm.createContext({ document, localStorage: { getItem: () => null }, crypto: webcrypto, setTimeout, clearTimeout, console, node });
  const run = (code) => vm.runInContext(code, context);
  loadJournal(context);
  run('elements.mobilePageButtons = [node({mobilePageTarget:"write"}), node({mobilePageTarget:"ink"})];');
  return { run, nodes, document, context };
}

test("editing side, toolbar state and accessible selection change together", () => {
  const { run } = app();
  assert.equal(run(`
    setMobilePage("ink");
    elements.body.dataset.inputMode === "ink" &&
    elements.journalSpread.dataset.mobilePage === "ink" &&
    elements.mobilePageButtons[1].attributes["aria-pressed"] === "true" &&
    elements.mobilePageButtons[0].attributes["aria-pressed"] === "false";
  `), true);
});

test("brush settings have one visibility state and close when changing input", () => {
  const { run } = app();
  assert.equal(run(`
    elements.penOptions.hidden = true;
    markTools.setOptionsOpen(true);
    !elements.penOptions.hidden && elements.inkOptionsToggle.attributes["aria-expanded"] === "true";
  `), true);
  assert.equal(run(`
    setMobilePage("write");
    elements.penOptions.hidden && elements.inkOptionsToggle.attributes["aria-expanded"] === "false";
  `), true);
});

test("opening the drawer prevents editing the document behind it", () => {
  const { run, nodes } = app();
  run('openMobilePanel("stickers")');
  assert.equal(nodes.get(".workspace").inert, true);
  assert.equal(nodes.get(".sidebar").inert, true);
  assert.equal(nodes.get("#rightDock").inert, false);
});

test("closing the drawer restores the trigger focus and editing", () => {
  const { run, document, nodes } = app();
  const trigger = document.activeElement;
  run('openMobilePanel("stickers"); closeMobilePanel();');
  assert.equal(document.activeElement, trigger);
  assert.equal(nodes.get(".workspace").inert, false);
  assert.equal(nodes.get("#rightDock").inert, true);
});

test("closing a tools drawer over the compact sidebar keeps the paper inactive", () => {
  const { run, nodes } = app();
  run('elements.body.classList.add("is-sidebar-open"); openMobilePanel("stickers"); closeMobilePanel();');
  assert.equal(nodes.get(".workspace").inert, true);
  assert.equal(nodes.get(".sidebar").inert, false);
  run('elements.body.classList.remove("is-sidebar-open"); syncWorkspaceInert();');
  assert.equal(nodes.get(".workspace").inert, false);
});

test("Tab wraps within a panel, skipping hidden and disabled controls in both directions", () => {
  const { run, document, context } = app();
  const controls = ["disabled", "first", "middle", "last", "hidden"].map(name => ({
    tabIndex: 0, matches: () => name === "disabled", closest: () => null,
    getClientRects: () => name === "hidden" ? [] : [{}],
    focus() { document.activeElement = this; },
  }));
  context.panel = { querySelectorAll: () => controls, contains: item => controls.includes(item) };
  context.getComputedStyle = () => ({ visibility: "visible" });
  let prevented = 0;
  context.event = { preventDefault: () => ++prevented, shiftKey: false };
  const tab = () => run("keepPanelFocus(event, panel)");
  tab();
  assert.equal(document.activeElement, controls[1]);
  context.event.shiftKey = true;
  tab();
  assert.equal(document.activeElement, controls[3]);
  context.event.shiftKey = false;
  tab();
  assert.equal(document.activeElement, controls[1]);
  controls[2].focus();
  tab();
  assert.equal(prevented, 3);
});

test("old bitmap handwriting keeps its original aspect ratio", () => {
  const { run, context } = app();
  let drawArguments;
  context.Image = class {
    naturalWidth = 900;
    naturalHeight = 720;
    addEventListener(type, callback) { this.load = callback; }
    set src(value) { this.load(); }
  };
  context.canvas = { width: 900, height: 1260, getContext: () => ({ clearRect() {}, drawImage: (...args) => { drawArguments = args; } }) };
  run(`
    const key = "2026-09-05";
    state.selectedDate = key;
    state.entries[key] = createEntry(key);
    state.entries[key].ink = "data:image/png;base64,legacy";
    elements.inkCanvas = canvas;
    journalInk.restoreInk();
  `);
  assert.deepEqual(drawArguments.slice(1), [0, 0, 900, 720]);
});

test("all responsive canvas ratios match the logical drawing surface", () => {
  const html = read("index.html");
  assert.match(html, /id="inkCanvas" width="900" height="1260"/);
  // The editor shell's canvas rules, which override the older #inkCanvas ratios by specificity;
  // photo frames and swatches have their own ratios.
  const canvasRules = [...read("app.css").matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, selector]) => selector.includes("inkCanvas") && selector.includes("editor-shell"));
  const ratios = canvasRules.flatMap(([, , body]) => [...body.matchAll(/aspect-ratio:\s*(\d+)\s*\/\s*(\d+)/g)]);
  assert.ok(ratios.length > 0);
  for (const [, width, height] of ratios) assert.equal(Number(width) / Number(height), 900 / 1260);
});

test("moving toolbars does not duplicate element IDs", () => {
  const ids = [...read("index.html").matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ["journalEditor", "inkCanvas", "penOptions", "saveState", "inkPaletteSelect", "inkOptionsToggle", "inkFocusButton"]) assert.equal(ids.filter((value) => value === id).length, 1);
});

test("the new shell is included in build and offline assets", () => {
  for (const name of ["index.html", "scripts/collect-site.mjs", "service-worker.js"]) assert.ok(read(name).includes("app.css"), name);
});

test("card export uses only decorative stickers, in order, up to six", () => {
  const { run } = app();
  const cells = run(`
    packItem = type => type === "ticket-private" ? { fields: ["name"] } : null;
    const pictures = [{type:"art-sakura"}, {type:"photo"}, {type:"ticket-private"}, {type:"art-mountain"}];
    const decor = journalSharing.cardDecorations(pictures);
    decor.map(item => Object.keys(STICKERS)[item.cell]).join(",");
  `);
  assert.equal(cells, "art-sakura,art-mountain");
  assert.equal(run("journalSharing.cardDecorations(Array(8).fill(pictures[0])).length"), 6);
  assert.ok(read("service-worker.js").includes("./assets/card-stickers.webp"));
});

test("ink at the bottom of a tall page stays in the card's drawing area", () => {
  const { run } = app();
  const centered = run(`
    const ctx = { save() {}, restore() {}, translate(x,y) { this.x = x; this.y = y; } };
    const points = [];
    drawMark = (brush, stroke, size) => {
      for (const [x,y] of stroke.p) points.push([brush.x + x * size, brush.y + y * size]);
    };
    journalSharing.drawCardInk(ctx, [{aspect: 2.35, p: [[0.19,2.33], [0.57,2.33]]}], 1050);
    points.length === 2 && points.every(([x,y]) => x > 90 && x < 990 && y > 230 && y < 1050)
      && points[1][0] - points[0][0] > 250;
  `);
  assert.equal(centered, true);
});

test("core brand text colors meet 4.5:1 on their intended surfaces", () => {
  const css = read("app.css");
  const color = (token) => css.match(new RegExp(`${token}: (#[0-9a-f]{6})`))[1];
  const luminance = (hex) => hex.slice(1).match(/../g).map((part) => parseInt(part, 16) / 255).map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
  for (const [text, surface] of [["--op-forest", "--op-white"], ["--op-gray", "--op-white"], ["--op-ink", "--op-mist"]]) {
    const values = [luminance(color(text)), luminance(color(surface))].sort((a, b) => b - a);
    assert.ok((values[0] + .05) / (values[1] + .05) >= 4.5, text);
  }
  const { run } = app();
  for (const [tone, [paper]] of Object.entries(run("PAPER_TOKENS"))) {
    for (const token of ["--ink-muted", "--ink-hint"]) {
      const contrast = (luminance(paper) + .05) / (luminance(color(token)) + .05);
      assert.ok(contrast >= 4.5, `${tone} ${token}: ${contrast}`);
    }
  }
});

test("an old bitmap finishing after a page switch cannot repaint the new canvas", () => {
  const { run, context } = app();
  const ready = [];
  const drawn = [];
  context.Image = class {
    addEventListener(type, callback) { ready.push(callback); }
    naturalWidth = 90;
    naturalHeight = 70;
  };
  context.canvas = {width:900, getContext:() => ({clearRect(){}, drawImage:image => drawn.push(image.src)})};
  run(`
    elements.inkCanvas = canvas;
    currentEntry().ink = "first";
    journalInk.restoreInk();
    state.selectedDate = "2025-06-12";
    currentEntry().ink = "next";
    journalInk.restoreInk();
  `);
  ready[1]();
  ready[0]();
  assert.deepEqual(drawn, ["next"]);
});

test("passive hints cannot replace an undo or appear over unsaved writing", () => {
  const { run } = app();
  assert.equal(run(`
    elements.actionToast = node();
    elements.actionToast.classList.add("is-visible");
    const undoProtected = !canShowHint();
    elements.actionToast.classList.remove("is-visible");
    hasPendingChanges = true;
    const editsProtected = !canShowHint();
    hasPendingChanges = false;
    undoProtected && editsProtected && canShowHint();
  `), true);
});

test("each saved legacy brush replays into the original canvas without changing the journal", () => {
  const { run, context } = app();
  const lines = [];
  const ctx = new Proxy({}, { get: (target, key) => target[key] ?? (() => lines.push(key)) });
  context.canvas = { width: 900, height: 1260, getContext: () => ctx };
  const unchanged = run(`
    elements.inkCanvas = canvas;
    const points = [{x:20, y:40, pressure:0.7}, {x:25, y:42, pressure:0.3}, {x:35, y:55, pressure:0.6}];
    const strokes = currentEntry().strokes = Object.keys(INK_BRUSHES).map(brush => ({brush, points}));
    const before = JSON.stringify(strokes);
    journalInk.restoreInk();
    before === JSON.stringify(strokes);
  `);
  assert.ok(unchanged);
  assert.ok(lines.includes("stroke") && lines.includes("fill"));
});

test("a closed dialog cannot swallow the next workspace shortcut in WebKit", () => {
  const { run, context } = app();
  const target = { open: true, closest(selector) {
    return selector === "dialog" || (selector === "dialog[open]" && this.open) ? this : null;
  } };
  context.key = { target };
  assert.equal(run("ignoreWorkspaceKey(key)"), true);
  target.open = false;
  assert.equal(run("ignoreWorkspaceKey(key)"), false);
  for (const guard of [{ isComposing: true }, { keyCode: 229 }, { defaultPrevented: true }]) {
    context.key = { target, ...guard };
    assert.equal(run("ignoreWorkspaceKey(key)"), true);
  }
});
