// Optional browser acceptance checks. Run with Playwright and its Chromium
// and WebKit browsers installed. Each case uses a fresh, disposable profile.
const assert = require("node:assert/strict");
const { journalBrowser } = require("./journal-browser.cjs");
const { chromium, webkit } = require("playwright");

async function resumeWork(browser, phone) {
  const { page, errors, openBook } = await journalBrowser(browser, {
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone, hasTouch: phone,
  });
  const showFilters = async () => {
    // The drawer can reopen with its filters already expanded.
    const toggle = page.locator("#reviewFilterToggle");
    if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
  };
  const review = async progress => {
    if (phone) {
      await page.tap("#sidebarToggle");
      await page.tap('#notebookSidebar [data-open-mobile-panel="review"]');
      await page.locator("#searchInput").waitFor();
    } else {
      await page.keyboard.press("Control+k");
      await page.locator("#searchInput:focus").waitFor();
    }
    await showFilters();
    await page.selectOption("#reviewProgressFilter", progress);
    assert.ok(await page.locator("#reviewFilters").evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  };
  try {
    await page.fill("#journalEditor", "周末去看展");
    await page.click("#openTasksButton");
    await page.locator("#taskInput:focus").waitFor();
    const task = page.locator("#taskInput");
    await task.fill("取票暗号四二");
    await page.click("#nextDayButton");
    await page.reload();
    await openBook();
    await review("drafts");
    const result = page.locator("#searchResults button");
    assert.equal(await result.count(), 1);
    assert.doesNotMatch(await result.innerText(), /取票暗号/);
    assert.doesNotMatch(await result.getAttribute("aria-label"), /取票暗号/);
    if (phone) await result.tap();
    else await result.press("Enter");
    await task.waitFor();
    if (!phone) await page.locator("#taskInput:focus").waitFor();
    assert.equal(await task.inputValue(), "取票暗号四二");
    await task.press("Enter");
    await review("drafts");
    assert.equal(await result.count(), 0);
    await page.selectOption("#reviewProgressFilter", "pending");
    assert.equal(await result.count(), 1);
    assert.match(await result.innerText(), /取票暗号四二/);
    await result.click();
    const label = page.getByRole("textbox", { name: "编辑待办" });
    await label.fill("改签门票");
    await label.press("Escape");
    assert.equal(await label.innerText(), "取票暗号四二");
    await label.fill("提前取票");
    await label.press("Enter");
    await page.getByRole("checkbox", { name: "提前取票" }).check();
    assert.ok(!await page.locator("#migrateTasksButton").isVisible());
    await review("pending");
    assert.equal(await result.count(), 0);
    await page.click("#reviewResetButton");
    assert.equal(await result.count(), 1);
    if (phone) await page.tap("#dockCloseButton");
    else await page.keyboard.press("Escape");
    await task.fill("带上门票");
    await task.press("Enter");
    const day = await page.inputValue("#topDatePicker");
    await page.click("#migrateTasksButton");
    await page.getByRole("button", { name: "查看明天" }).click();
    await page.locator("#taskList li", {hasText: "带上门票"}).waitFor();
    assert.notEqual(await page.inputValue("#topDatePicker"), day);
    assert.equal(await page.locator("#taskList li").count(), 1);
    // A photo on a continuation must be searchable even without a caption.
    await page.click("#addSpreadButton");
    const picker = page.waitForEvent("filechooser");
    await page.click(".insert-tools [data-place-photo]");
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.getContext("2d").fillRect(0, 0, 100, 100);
      return canvas.toDataURL().split(",")[1];
    });
    await (await picker).setFiles({ name: "ticket.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await page.locator(".placed-sticker.photo-cutout").waitFor();
    await page.keyboard.press("Control+s");
    await page.waitForSelector('#saveState[data-state="saved"]', { state: "attached" });
    await page.reload();
    await openBook();
    await page.click('.topbar-actions [data-open-mobile-panel="review"]');
    await showFilters();
    await page.selectOption("#reviewMediaFilter", "photos");
    assert.equal(await result.count(), 1);
    await result.click();
    await page.locator(".placed-sticker.photo-cutout").waitFor();
    await page.click('button[data-tool="pen"]');
    await page.click("#inkOptionsToggle");
    await page.selectOption("#inkPaletteSelect", "botanical");
    await page.keyboard.press("Escape");
    assert.ok(await page.locator("#penOptions").isHidden());
    await page.locator('[data-tool-color="#39473a"]').waitFor();
    const sheet = await page.locator(".mark-layer:visible").first().boundingBox();
    const x = sheet.x + sheet.width * .35;
    const y = sheet.y + 160;
    // This line starts across the mood row on desktop. That entire row
    // used to intercept handwriting even when no disclosure was open.
    assert.ok(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.matches(".mark-layer"), [x, y]));
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 70, y + 25, { steps: 6 });
    await page.mouse.up();
    const undo = page.locator("[data-tool-undo]");
    const redo = page.locator("[data-tool-redo]");
    await undo.click();
    assert.ok(await undo.isDisabled());
    await redo.click();
    assert.ok(await redo.isDisabled());
    await page.click('button[data-tool="type"]');
    await page.click('.topbar-actions [data-open-mobile-panel="review"]');
    await showFilters();
    await page.selectOption("#reviewMediaFilter", "ink");
    assert.equal(await result.count(), 1);
    assert.deepEqual(errors, []);
    console.log(browser.browserType().name(), phone ? "390" : "1440", "draft → reload → resume → edit → complete → copy → photo → reload → find photo → draw → undo → redo → find ink ✓");
  } catch (error) {
    console.error(errors, await page.title(), await page.locator("body").getAttribute("data-book"));
    throw error;
  } finally {
    await page.close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      for (const phone of [false, true]) await resumeWork(browser, phone);
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
