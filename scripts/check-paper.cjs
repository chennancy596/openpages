// Run with Playwright's Chromium and WebKit. All records and the test image
// belong to the isolated journalBrowser context. No live site is contacted.
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

async function checkPaper(browser, phone) {
  const viewport = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const { page, errors } = await journalBrowser(browser, {
    viewport, isMobile: phone, hasTouch: phone,
  });
  const label = browser.browserType().name() + " " + viewport.width;
  const mode = () => page.getAttribute("#journalSpread", "data-mode");
  const click = selector => phone ? page.tap(selector) : page.click(selector);
  const choose = async name => {
    await click('.insert-tools [data-open-mobile-panel="templates"]');
    await click('[data-mode-template="' + name + '"]');
    assert.equal(await mode(), name);
  };

  // fill() would bypass occlusion. Tap first and send text to the focused element.
  const write = async (selector, value) => {
    await click(selector);
    const field = page.locator(selector);
    assert.ok(await field.evaluate(node => node === document.activeElement), selector + " did not receive focus");
    await page.keyboard.insertText(value);
    const text = await field.evaluate(node => node.value || node.textContent);
    assert.ok(text.includes(value), selector);
  };

  try {
    const day = await page.inputValue("#topDatePicker");
    await click("#entryContext summary");
    await click('[data-mood="sunny"]');
    assert.equal(await page.getAttribute('[data-mood="sunny"]', "aria-checked"), "true");
    await write("#tagInput", "旅行");
    await click("#addTagButton");
    await click("#entryContext summary");
    await write("#journalEditor", "湖边散步");
    await click('[data-editor-command="bold"]');
    await page.keyboard.insertText("看晚霞");
    assert.equal(await page.locator("#journalEditor b, #journalEditor strong").innerText(), "看晚霞");

    await click("#nextDayButton");
    assert.notEqual(await page.inputValue("#topDatePicker"), day);
    await click("#todayButton");
    assert.equal(await page.inputValue("#topDatePicker"), day);
    assert.match(await page.innerText("#journalEditor"), /湖边散步看晚霞/);

    await click('button[data-tool="pen"]');
    await click('[data-calendar-scale="week"]');
    assert.equal(await page.getAttribute("body", "data-tool"), "type");
    await write(".week-day.is-current textarea", "取票");
    await click(".week-day.is-current .week-day__date");
    assert.equal(await mode(), "daily");
    await click('[data-calendar-scale="month"]');
    await write(".month-cell.is-current textarea", "出发");
    await click(".month-cell.is-current .month-cell__date");
    assert.equal(await mode(), "daily");
    assert.equal(await page.inputValue("#topDatePicker"), day);

    await choose("reading");
    await write('[data-module-field="book"]', "小王子");
    await click('[data-reading-rating="4"]');
    assert.equal(await page.getAttribute('[data-reading-rating="4"]', "aria-pressed"), "true");

    // Reading belongs to the selected date, but tapping 日记 should still
    // return to the original diary. The book review remains on its own spread.
    await click('[data-calendar-scale="day"]');
    assert.equal(await mode(), "daily");
    assert.match(await page.innerText("#journalEditor"), /湖边散步看晚霞/);
    await click("#nextSpreadButton");
    assert.equal(await page.inputValue('[data-module-field="book"]'), "小王子");
    await click('button[data-tool="pen"]');
    await choose("travel");
    assert.equal(await page.getAttribute("body", "data-tool"), "type");
    await write('[data-module-field="destination"]', "苏州");
    await write('[data-module-field="keepsake"]', "听雨");

    await choose("fiveyear");
    await write('[data-module-field="line"]', "看过一场春雨");
    assert.match(await page.innerText(".fiveyear-row.is-current"), /看过一场春雨/);

    await choose("bullet");
    await write("#bulletInput", "取照片");
    await click("#addBulletButton");
    await click(".bullet-panel [data-sync-bullets]");
    assert.match(await page.textContent("#journalEditor"), /取照片/);

    await choose("memory");
    const png = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.getContext("2d").fillRect(0, 0, 100, 50);
      return canvas.toDataURL().split(",")[1];
    });
    const picker = page.waitForEvent("filechooser");
    await click(".photo-drop");
    await (await picker).setFiles({ name: "ticket.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
    await write("#photoGrid figure input", "车票");

    await page.keyboard.press("Control+s");
    await page.locator('#saveState[data-state="saved"]').waitFor({ state: "attached" });
    await page.reload();
    // A collage opens on the right. The text editor is offscreen on narrow displays.
    await click("#openCoverButton");
    await page.locator('body[data-book="open"] #photoGrid figure').waitFor();
    assert.equal(await mode(), "memory");
    assert.equal(await page.inputValue("#photoGrid figure input"), "车票");
    await page.waitForFunction(() => document.querySelector("#photoGrid img")?.naturalWidth > 0);
    for (const [name, selector, text] of [
      ["bullet", "#bulletList", "取照片"],
      ["fiveyear", ".fiveyear-row.is-current", "看过一场春雨"],
      ["travel", '[data-module-field="keepsake"]', "听雨"],
      ["reading", '[data-module-field="book"]', "小王子"],
      ["daily", "#journalEditor", "湖边散步看晚霞"],
    ]) {
      await click("#prevSpreadButton");
      assert.equal(await mode(), name);
      const value = await page.locator(selector).evaluate(node => node.value || node.textContent);
      assert.ok(value.includes(text), name + " lost content after reload");
    }
    await click('[data-calendar-scale="week"]');
    assert.equal(await page.inputValue(".week-day.is-current textarea"), "取票");
    await click('[data-calendar-scale="month"]');
    assert.equal(await page.inputValue(".month-cell.is-current textarea"), "出发");
    assert.deepEqual(errors, []);
    console.log(label, "paper controls, dates, templates and reload passed");
  } catch (error) {
    console.error(label, await mode(), errors);
    throw error;
  } finally {
    await page.close();
  }
}

async function run(engine) {
  const browser = await engine.launch();
  try {
    for (const phone of [false, true]) await checkPaper(browser, phone);
  } finally {
    await browser.close();
  }
}

Promise.all([chromium, webkit].map(run)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
