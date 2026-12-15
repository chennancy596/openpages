// Standalone, disposable browser checks. No listener, production profile,
// external requests or cleanup of browser data. Reads use the stored JSON
// as a second oracle in addition to what's visible on the two sheets.
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

const modes = ["bullet", "memory", "reading", "mood", "travel", "fiveyear", "daily"];

async function check(browser, phone) {
  const width = phone ? 390 : 1440;
  const { page, errors, openBook } = await journalBrowser(browser, {
    viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone,
    timezoneId: "Asia/Shanghai",
  });
  const log = note => console.log(browser.browserType().name(), width, note);
  const click = selector => phone ? page.tap(selector) : page.click(selector);
  const editor = page.locator("#journalEditor");
  const raw = () => page.evaluate(() => localStorage.getItem("openpages.state.v1"));
  const book = async () => JSON.parse(await raw());
  const entry = async () => {
    const saved = await book();
    return saved.entries[saved.selectedDate];
  };
  const reopen = async () => { await page.reload(); await openBook(); };
  const templates = () => click('.insert-tools [data-open-mobile-panel="templates"]');
  const layout = async mode => { await templates(); await click(`[data-mode-template="${mode}"]`); };
  const showEditor = async () => {
    if (!await editor.isVisible()) await click('[data-mobile-page-target="write"]');
  };
  async function write(text) {
    await showEditor();
    await editor.fill(text);
    await page.keyboard.press("Control+s");
    await page.waitForSelector('#saveState[data-state="saved"]', { state: "attached" });
    assert.equal((await entry()).text, text);
  }
  async function settings(group) {
    if (!await page.locator('#rightDock.is-open[data-mobile-panel="open"]').count()) {
      if (phone) await click("#sidebarToggle");
      await click('#notebookSidebar [data-open-mobile-panel="open"]');
    }
    if (!await page.locator(group + "[open]").count()) await click(group + " > summary");
  }
  async function closeDrawer() {
    if (await page.locator("#rightDock.is-open").count()) await click("#dockCloseButton");
  }
  async function history() {
    await settings("#pageSettings");
    await click("#restoreLastVersionButton");
  }
  async function closeHistory() {
    if (await page.locator("#saveDetails[open]").count()) await click("#saveDetails > summary");
  }
  async function verifyLayouts() {
    for (const mode of modes) {
      if (mode === "daily") await layout("bullet");
      await write("保留原页 " + mode);
      const original = await entry();
      await layout(mode);
      const added = await entry();
      assert.equal(added.pageGroups.length, 2, mode);
      assert.equal(added.mode, mode);
      await click("#actionToast button");
      assert.deepEqual((await entry()).pageGroups, original.pageGroups, mode);
      await reopen();
      assert.deepEqual((await entry()).pageGroups, original.pageGroups);
      assert.equal(await editor.textContent(), "保留原页 " + mode);
      await click("#nextDayButton");
    }
    await write("第 1 页");
    const saved = await entry();
    await click("#addSpreadButton");
    assert.equal((await entry()).pageGroups.length, 2);
    await click("#actionToast button");
    await reopen();
    assert.deepEqual((await entry()).pageGroups, saved.pageGroups);
    await layout("bullet");
    await showEditor();
    await editor.fill("不能撤销的编辑");
    await click("#actionToast button");
    assert.match(await page.innerText("#actionToast"), /已为你保留/);
    await write("不能撤销的编辑");
    await reopen();
    assert.equal((await entry()).pageGroups[1].text, "不能撤销的编辑");
    log("7 template undos and plus survive reload, edited continuation is kept");
  }
  async function verifyMoves() {
    const previous = await entry();
    await settings("#pageSettings");
    await click("#deleteCurrentPageButton");
    assert.match(await page.innerText("#pageMoveTitle"), /3–4 页/);
    assert.match(await page.innerText("#pageMoveSummary"), /左页.*\n右页/);
    assert.ok(await page.isVisible("#confirmPageMove"));
    assert.ok(await page.evaluate(() => document.activeElement?.matches("#pageMoveDialog [autofocus]")));
    // Extra Return on opening the dialog must cancel instead of accepting.
    await page.keyboard.press("Enter");
    await page.waitForSelector("#pageMoveDialog", { state: "hidden" });
    assert.deepEqual((await entry()).pageGroups, previous.pageGroups);
    await click("#deleteCurrentPageButton");
    if (phone) {
      const box = await page.locator("#confirmPageMove").boundingBox();
      assert.ok(box.x >= 0 && box.width + box.x <= width && box.y + box.height <= 844);
      await page.touchscreen.tap(box.x + 10, box.y + 10);
      await page.touchscreen.tap(box.x + 10, box.y + 10);
    } else {
      await page.dblclick("#confirmPageMove");
    }
    assert.equal((await book()).trash.length, 1);
    assert.deepEqual((await entry()).pageGroups, previous.pageGroups.slice(0, 1));
    assert.ok(!await page.locator("#rightDock.is-open").count());
    assert.ok(await page.isVisible("#actionToast button"));
    await click("#actionToast button");
    assert.deepEqual((await entry()).pageGroups, previous.pageGroups);
    await reopen();
    await templates();
    // Move an inactive spread by its shelf action, then restore it after reload.
    await page.locator(".day-page-shelf__manage").first().click();
    assert.match(await page.innerText("#pageMoveTitle"), /1–2 页/);
    await page.locator("#confirmPageMove").press("Enter");
    assert.deepEqual((await entry()).pageGroups, previous.pageGroups.slice(1));
    await reopen();
    await settings("#deletedSettings");
    await click("[data-trash-action=restore]");
    await closeDrawer();
    await reopen();
    assert.deepEqual((await entry()).pageGroups, previous.pageGroups);
    assert.equal((await book()).trash.length, 0);
    log("cancel, repeated confirm, visible undo, inactive spread and trash restore");
  }
  async function verifyVersions() {
    await click("#nextDayButton");
    await write("版本 A");
    await write("版本 B");
    await write("版本 C");
    const versions = (await entry()).versions;
    assert.deepEqual(versions.map(item => [item.kind, item.data.text]), [["auto", "版本 A"]]);
    await reopen();
    await history();
    await click("#pageHistoryList .trash-item button");
    assert.equal(await editor.textContent(), "版本 A");
    assert.equal((await entry()).versions.at(-1).data.text, "版本 C");
    await closeHistory();
    await settings("#pageSettings");
    await click("#saveVersionButton");
    assert.equal((await entry()).versions.at(-1).kind, "manual");
    await closeDrawer();
    await reopen();
    assert.equal(await editor.textContent(), "版本 A");
    log("A → B → C in one session; restore A, keep C, manual version and reload");
  }
  async function verifyStorageErrors() {
    await page.evaluate(() => {
      const set = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (window.failJournal && key === "openpages.state.v1") throw new DOMException("test", "QuotaExceededError");
        return set.call(this, key, value);
      };
    });
    async function fail(action) {
      const before = await raw();
      const visible = await editor.textContent();
      await page.evaluate(() => window.failJournal = true);
      await action();
      assert.equal(await raw(), before);
      assert.equal(await editor.textContent(), visible);
      assert.equal(await page.getAttribute("#saveState", "data-state"), "error");
      assert.match(await page.textContent("#actionToast"), /操作未执行/);
      assert.ok(await page.evaluate(() => {
        const saved = JSON.parse(localStorage.getItem("openpages.state.v1"));
        return state.trash.length === saved.trash.length &&
          currentEntry().pageGroups.length === saved.entries[saved.selectedDate].pageGroups.length &&
          currentEntry().versions.length === saved.entries[saved.selectedDate].versions.length;
      }));
      await page.evaluate(() => window.failJournal = false);
    }
    await fail(() => click("#addSpreadButton"));
    await click("#addSpreadButton");
    await fail(() => click("#actionToast button"));
    await settings("#pageSettings");
    await fail(() => click("#saveVersionButton"));
    await click("#deleteCurrentPageButton");
    await fail(() => click("#confirmPageMove"));
    await settings("#pageSettings");
    await click("#deleteCurrentPageButton");
    await click("#confirmPageMove");
    await fail(() => click("#actionToast button"));
    await settings("#deletedSettings");
    await fail(() => click("[data-trash-action=restore]"));
    await fail(async () => {
      page.once("dialog", dialog => dialog.accept());
      await click("[data-trash-action=purge]");
    });
    await click("[data-trash-action=restore]");
    await closeDrawer();
    assert.equal((await book()).trash.length, 0);
    await click("#prevSpreadButton");
    await page.keyboard.press("Control+s");
    await history();
    await fail(() => page.locator("#pageHistoryList .trash-item button").nth(1).click());
    await closeHistory();
    await reopen();
    assert.equal((await entry()).pageGroups.length, 2);
    assert.equal((await entry()).pageGroups[0].text, "版本 A");
    assert.equal((await book()).trash.length, 0);
    log("quota faults on add, undo add, save version, move, undo move, restore, purge, restore version");
  }
  try {
    await verifyLayouts();
    await verifyMoves();
    await verifyVersions();
    await verifyStorageErrors();
    assert.deepEqual(errors, []);
  } catch (error) {
    const panel = await page.evaluate(() => ({
      date: state.selectedDate, focus: calendarFocusKey(), panel: elements.rightDock.dataset.mobilePanel,
      shelf: elements.dayPageShelfMeta.textContent, controls: elements.dayPageShelfList.childElementCount,
      active: document.activeElement?.id, book: document.body.dataset.book,
    }));
    log([errors, panel, await page.textContent("#actionToast"), error.message]);
    throw error;
  } finally {
    await page.close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      for (const phone of [false, true]) await check(browser, phone);
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
