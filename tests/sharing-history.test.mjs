import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { loadJournal } from "./helpers/journal.mjs";

function notebook(nodes = {}, browser = {}) {
  const store = new Map();
  const context = vm.createContext({
    document: {
      querySelector: selector => nodes[selector.slice(1)] ?? null,
      querySelectorAll: () => [],
      createElement: () => ({ content: { textContent: "" } }),
    },
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) },
    crypto: webcrypto,
    ...browser,
  });
  const run = code => vm.runInContext(code, context);
  loadJournal(context);
  run(`syncEntryFromForm = notify = loadEntryIntoForm = persistState = showSavedState = setSaveState = () => {};
       const page = currentEntry();`);
  return run;
}

test("restoring a spread brings back paper and ink while keeping current drafts, bookmark and history", () => {
  const run = notebook();
  run(`
    page.ink = "data:image/png;base64,old";
    page.pageStyle = "grid";
    page.pageIllustration = "travel";
    page.marks.left.push({ p: [[0,0]] });
    addEntryVersion(page, versionData(page), "manual");
    const saved = page.versions[0];
    page.pageStyle = "blank";
    page.pageIllustration = "night";
    page.ink = "";
    page.marks.left.length = 0;
    page.drafts.task = "unfinished";
    page.bookmarked = true;
    restoreEntryVersion(saved.id);
  `);
  assert.equal(run("page.pageStyle"), "grid");
  assert.equal(run("page.pageIllustration"), "travel");
  assert.match(run("page.ink"), /old$/);
  assert.match(run("historySummary(page)"), /1 笔手写/);
  assert.equal(run("page.drafts.task"), "unfinished");
  assert.equal(run("page.bookmarked"), true);
  assert.equal(run('page.versions.at(-1).data.pageStyle'), "blank");
  run('restoreEntryVersion(page.versions.at(-1).id)');
  assert.equal(run("page.ink"), "");
  assert.equal(run("page.marks.left.length"), 0);
});

test("old snapshots only restore recorded content fields", () => {
  const run = notebook();
  run(`
    page.drafts.task = "current";
    page.pageStyle = "grid";
    page.versions.push({ id:"old", savedAt:new Date().toISOString(),
      data: { text:"before", drafts:{}, versions:[], pageGroups:[] } });
    restoreEntryVersion("old");
  `);
  assert.equal(run("page.text"), "before");
  assert.equal(run("page.drafts.task"), "current");
  assert.equal(run("page.pageStyle"), "grid");
  assert.equal(run("page.versions.length"), 2);
  assert.equal(run("page.pageGroups.length"), 1);
});

test("a recent automatic version throttles across reloads but may be saved manually", () => {
  const run = notebook();
  run(`
    page.text = page.html = "original";
    addEntryVersion(page, versionData(page), "auto");
    page.text = page.html = "next";
    syncCurrentPageGroup();
    autoVersionTimes.clear();
    autoSaveVersionBeforeEdit();
  `);
  assert.equal(run("page.versions.length"), 1);
  run('page.text = page.html = "original"; saveEntryVersion()');
  assert.equal(run("page.versions.length"), 1);
  assert.equal(run("page.versions[0].kind"), "manual");
});

function preview() {
  const encodings = [];
  const paints = [];
  const ctx = {
    clearRect() { paints.length = 0; }, fillRect() {},
    measureText: line => ({ width: line.length * 45 }),
    fillText: line => paints.push(line),
    drawImage: item => paints.push(item.src),
  };
  const nodes = {
    shareDialog: { showModal() { this.open = true; } },
    shareCanvas: { getContext: () => ctx, toBlob: callback => encodings.push(callback) },
    cardContent: { replaceChildren(...choices) { this.choices = choices; } },
    saveCard: { removeAttribute(key) { delete this[key]; } },
    cardContentOption: {}, cardShowArt: {}, cardArtOption: {}, cardSummary: {}, cardCopyStatus: {},
  };
  for (const name of ["exportMarkdownButton", "printDayButton", "exportDayButton", "installAppButton", "copyShareLinkButton", "cardSiteLink"]) {
    nodes[name] = { addEventListener(type, fn) { this[type] = fn; } };
  }
  const run = notebook(nodes, {
    Option: class { constructor(label) { this.label = label; } },
    Image: class { width = 10; height = 10; async decode() {} },
    URL: { createObjectURL: blob => "blob:" + blob, revokeObjectURL() {} },
  });
  run("journalSharing.bindSharingControls()");
  return { run, nodes, encodings, paints };
}

test("mixed pages offer separate photos, text and both ink sides without revealing hidden data", async () => {
  const { run, nodes, encodings, paints } = preview();
  run(`
    page.text = "正文";
    page.stickers.push({ type:"photo", photo:"data:image/png;base64,one" });
    page.photos.push({ src:"data:image/png;base64,two", name:"private" });
    page.drafts.fragment = "private";
    page.marks = { left:[{ p:[[0,0]] }], right:[{ p:[[0,0]] }] };
  `);
  nodes.exportDayButton.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(nodes.cardContent.choices.map(c => c.label),
    ["照片 1 / 2 和正文", "照片 1 / 2", "照片 2 / 2 和正文", "照片 2 / 2", "正文", "左页手写", "右页手写"]);
  nodes.cardContent.selectedIndex = 3;
  await nodes.cardContent.onchange();
  assert.equal(paints.at(-1), "data:image/png;base64,two");
  assert.doesNotMatch(paints.join(""), /private|正文|,one/);
  encodings[0]("stale");
  assert.equal(nodes.saveCard.hidden, true);
  encodings[1]("new");
  assert.equal(nodes.saveCard.href, "blob:new");
  nodes.cardContent.selectedIndex = 4;
  await nodes.cardContent.onchange();
  assert.equal(paints.at(-1), "正文");
  nodes.shareDialog.onclose();
  encodings[2]("late");
  assert.equal(nodes.saveCard.href, undefined);
  assert.equal(paints.length, 0);
});

test("long cards label an excerpt, never letting an encoder failure save stale artwork", async () => {
  const { run, nodes, encodings, paints } = preview();
  run('page.text = "草木".repeat(500)');
  nodes.exportDayButton.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(paints.at(-1), /…$/);
  assert.match(nodes.cardSummary.textContent, /仅显示开头/);
  encodings[0](null);
  assert.equal(nodes.saveCard.hidden, true);
  assert.match(nodes.cardSummary.textContent, /失败/);
});
