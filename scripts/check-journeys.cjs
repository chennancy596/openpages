// Optional browser acceptance checks. Run with Playwright and its Chromium
// and WebKit browsers installed. Each case uses a fresh, disposable profile.
const assert = require("node:assert/strict");
const { join } = require("node:path");
const { chromium, webkit } = require("playwright");

async function resumeWork(browser, phone) {
  const page = await browser.newPage({
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone, hasTouch: phone, locale: "zh-CN", reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const origin = "http://127.0.0.1:47671";
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    return route.fulfill({ path: join(__dirname, "..", file) });
  });

  const openBook = async () => {
    await page.locator("#openCoverButton").press("Enter");
    await page.locator('body[data-book="open"] #journalEditor').waitFor();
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
    // The drawer may be transitioning while the filters are already expanded.
    const toggle = page.locator("#reviewFilterToggle");
    if (await toggle.getAttribute("aria-expanded") === "false") await toggle.click();
    await page.selectOption("#reviewProgressFilter", progress);
    assert.ok(await page.locator("#reviewFilters").evaluate(node => node.scrollWidth <= node.clientWidth + 1));
  };
  try {
    await page.goto(origin);
    await openBook();
    await page.fill("#journalEditor", "周末去看展");
    if (phone) await page.click('[data-mobile-page-target="ink"]');
    await page.click("#pageExtras > summary");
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
    await page.check('#taskList input[type="checkbox"]');
    await review("pending");
    assert.equal(await result.count(), 0);
    await page.click("#reviewResetButton");
    assert.equal(await result.count(), 1);
    if (phone) await page.tap("#dockCloseButton");
    else await page.keyboard.press("Escape");
    await task.fill("带上门票");
    await task.press("Enter");
    const day = await page.inputValue("#topDatePicker");
    if (phone) await page.click("#sidebarToggle");
    await page.locator('#notebookSidebar [data-open-mobile-panel="open"]').click();
    await page.locator(".settings-group > summary").filter({ hasText: "健康与维护" }).click();
    await page.click("#migrateTasksButton");
    await page.getByRole("button", { name: "查看明天" }).click();
    await page.locator("#taskList li", {hasText: "带上门票"}).waitFor();
    assert.notEqual(await page.inputValue("#topDatePicker"), day);
    assert.equal(await page.locator("#taskList li").count(), 1);
    assert.deepEqual(errors, []);
    console.log(browser.browserType().name(), phone ? "390" : "1440", "draft → reload → resume → task → complete → reset → copy to tomorrow ✓");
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
