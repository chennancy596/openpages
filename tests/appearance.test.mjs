import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import test from "node:test";
import vm from "node:vm";
import { loadJournal } from "./helpers/journal.mjs";

function control() {
  const classes = new Set();
  return {
    dataset: {}, style: { setProperty(key, value) { this[key] = value; } },
    classList: {
      add: name => classes.add(name), remove: name => classes.delete(name),
      contains: name => classes.has(name),
    },
    addEventListener(event, callback) { this[event] = callback; },
    closest: () => null, querySelector: () => null, querySelectorAll: () => [],
    get selectedOptions() { return [{ textContent: this.value }]; },
  };
}

function appearance() {
  const jobs = new Map();
  function queue(callback, ms) {
    jobs.set(callback, ms);
    return callback;
  }
  function fire(ms) {
    for (const [callback, delay] of [...jobs]) {
      if (delay === ms && jobs.delete(callback)) callback();
    }
  }
  const context = vm.createContext({
    crypto: webcrypto, localStorage: { getItem: () => null },
    document: {
      body: control(), querySelector: () => null, querySelectorAll: () => [],
      createElement: () => ({ content: { textContent: "" } }),
    },
    window: { matchMedia: () => ({ matches: context.mobile }) }, mobile: true,
    setTimeout: queue, clearTimeout: id => jobs.delete(id),
    requestAnimationFrame: callback => queue(callback, "frame"), cancelAnimationFrame: id => jobs.delete(id),
    control,
  });
  loadJournal(context);
  const run = code => vm.runInContext(code, context);
  run(`
    for (const name of [
      "themeSelect", "themePresetPicker", "themeApplyState", "coverThemeSelect", "coverStyleSelect",
      "customCoverColor", "customPageAccent", "paperToneSelect", "coverDisplaySelect", "decorativePrintToggle",
      "inkSizeRange", "inkSmoothingRange", "inkPaletteSelect", "pageStyleTabs", "pagePalettePicker",
      "pageIllustrationPicker", "journalSpread", "rightDock",
    ]) elements[name] = control();
    const dock = elements.rightDock;
    dock.classList.add("is-open");
    dock.dataset.mobilePanel = "open";
    let closes = 0, saves = 0, ribbons = 0, shelves = 0;
    closeMobilePanel = () => closes++;
    renderRibbon = () => ribbons++;
    renderPackShelf = () => shelves++;
    persistState = () => saves++;
    journalInk.renderInkPalette = journalInk.renderInkBrushes = journalHealth.renderHealthConnection = notify = () => {};
    journalAppearance.bindAppearanceControls();
    function choose(name, value, event = "change") {
      elements[name].value = value;
      elements[name][event]();
    }
  `);
  return { run, jobs, fire };
}

test("only the latest theme change may close settings and settle its feedback", () => {
  const { run, jobs, fire } = appearance();
  run('choose("themeSelect", "sage")');
  const obsolete = [...jobs.keys()];
  run('choose("paperToneSelect", "sakura")');
  obsolete.forEach(callback => callback());
  assert.equal(run("closes"), 0);
  assert.equal(run("elements.themeApplyState.textContent"), "已更新");
  assert.equal(run('elements.body.classList.contains("is-theme-updating")'), true);
  assert.equal(run('elements.body.style["--desk"]'), "#bdc9bd");
  assert.equal(run('elements.body.style["--paper"]'), "#f6eaeb");
  assert.equal(run("saves"), 2);
  fire(140);
  assert.equal(run("closes"), 1);
  fire(520);
  assert.equal(run('elements.body.classList.contains("is-theme-updating")'), false);
  fire(900);
  assert.equal(run("elements.themeApplyState.textContent"), "已应用");
  assert.equal(jobs.size, 0);
});

test("the pending close cannot dismiss another panel or interrupt the next interaction", () => {
  for (const interrupt of [
    'dock.dataset.mobilePanel = "review"', 'dock.classList.remove("is-open")', "mobile = false",
    "dock.focusin()", "dock.pointerdown()", 'choose("coverStyleSelect", "binder")',
  ]) {
    const { run, fire } = appearance();
    run(`choose("coverThemeSelect", "camel"); ${interrupt}`);
    fire(140);
    assert.equal(run("closes"), 0, interrupt);
  }
});

test("custom cover input updates state synchronously and renders only the latest color per frame", () => {
  const { run, jobs, fire } = appearance();
  run('choose("customCoverColor", "#123456", "input"); choose("customCoverColor", "#ffffff", "input")');
  assert.equal(run("state.customCoverColor"), "#ffffff");
  assert.equal(jobs.size, 1);
  fire("frame");
  assert.equal(run("ribbons"), 1);
  assert.equal(run('elements.body.style["--cover-a"]'), "#999999");
  assert.equal(run("elements.body.dataset.foil"), "ink");
  run('choose("customCoverColor", "#123456", "input"); elements.customCoverColor.change()');
  assert.equal(run('elements.body.style["--cover-b"]'), "#123456");
  assert.equal(run("elements.body.dataset.foil"), "gold");
  fire("frame");
  assert.equal(run("ribbons"), 2);
});

test("whole-book presets supersede a queued cover preview and preserve page, ink and binding choices", () => {
  const { run, fire } = appearance();
  run(`
    mobile = false;
    choose("customCoverColor", "#111111", "input");
    elements.themePresetPicker.click({ target: { closest: () => ({ dataset: {themePreset:"garden"} }) } });
  `);
  fire("frame");
  fire(140);
  assert.equal(run("ribbons === 1 && shelves === 1 && closes === 0"), true);
  assert.equal(run('elements.body.style["--cover-b"]'), "#293b42");
  assert.equal(run('elements.journalSpread.style["--page-accent"]'), "#506d77");
  assert.equal(run("state.inkColor"), "#39473a");
  run('choose("coverStyleSelect", "binder")');
  assert.equal(run('state.binding.kind === "rings" && state.binding.finish === "silver"'), true);
  run('state.binding.finish = "gold"; choose("coverStyleSelect", "tn")');
  assert.equal(run('state.binding.kind === "sewn" && state.binding.finish === "gold"'), true);
});
