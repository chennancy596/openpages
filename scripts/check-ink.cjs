// Run with node scripts/check-ink.cjs and Playwright's Chromium and WebKit.
// Each case has its own temporary book and browser storage.
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

async function drawLine(page) {
  const sheet = await page.locator(".paper-page--left .mark-layer").boundingBox();
  const x = sheet.x + 50;
  const y = sheet.y + 160;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 20, { steps: 5 });
  await page.mouse.up();
}

// A previous release saved fixed-size canvas strokes. Seed that format once.
// Clearing and restoring it must leave the independently drawn pen line intact.
async function checkLegacyCanvas(page, press) {
  await page.evaluate(() => {
    currentEntry().strokes = [{
      brush: "ballpoint", color: "#264734", size: 8,
      points: [{ x: 10, y: 150 }, { x: 36, y: 150 }],
    }];
    journalInk.restoreInk();
  });
  const check = async present => {
    const result = await page.locator("#inkCanvas").evaluate(canvas => ({
      painted: canvas.getContext("2d").getImageData(20, 150, 1, 1).data[3] > 0,
      legacy: currentEntry().strokes.length,
      modern: currentEntry().marks.left.length,
    }));
    assert.deepEqual(result, { painted: present, legacy: Number(present), modern: 1 });
  };
  await check(true);
  await press("#inkOptionsToggle");
  await press("#clearInkButton");
  await check(false);
  await press("[data-tool-undo]");
  await check(true);
  await press("[data-tool-redo]");
  await check(false);
}

async function checkInk(browser, width, height) {
  const phone = width < 600;
  const { page, errors, openBook } = await journalBrowser(browser, {
    viewport: { width, height }, isMobile: phone, hasTouch: phone,
  });
  const press = selector => phone ? page.tap(selector) : page.click(selector);
  const openSettings = async () => {
    await press("[data-tool=pen]");
    await press("#inkOptionsToggle");
    const panel = await page.locator("#penOptions").boundingBox();
    assert.ok(panel && panel.x >= 0 && panel.x + panel.width <= width);
    assert.ok(await page.locator("#clearInkButton").isHidden());
  };
  const reopen = async brush => {
    await page.keyboard.press("Control+s");
    await page.locator('#saveState[data-state="saved"]').waitFor({ state: "attached" });
    await page.reload();
    await openBook();
    await openSettings();
    assert.equal(await page.inputValue("#inkBrushPicker"), brush);
    assert.equal(await page.inputValue("#inkSizeRange"), "12");
    assert.equal(await page.inputValue("#customInkColor"), "#ff9933");
    assert.equal(await page.locator("#savedInkColors button").count(), 1);
  };

  try {
    await openSettings();
    await page.selectOption("#inkBrushPicker", "monoline");
    await page.locator("#inkSizeRange").press("End");
    await page.locator("#customInkColor").fill("#ff9933");
    await press("#addInkColorButton");
    await press("#addInkColorButton");
    assert.equal(await page.locator("#savedInkColors button").count(), 1);
    await page.selectOption("#inkPaletteSelect", "botanical");
    await press('#inkColorPalette [data-color="#39473a"]');
    assert.equal(await page.inputValue("#customInkColor"), "#39473a");
    await press("#savedInkColors button");
    await press("#inkOptionsToggle");
    await reopen("monoline");

    await press("#inkFocusButton");
    await page.locator('body.is-focus-mode #focusModeButton[aria-pressed="true"]').waitFor();
    assert.ok(await page.locator("#penOptions").isHidden());
    await press("#focusModeButton");
    await page.locator("body:not(.is-focus-mode) #inkOptionsToggle").waitFor();

    await press("[data-pen-kind=ballpoint]");
    await drawLine(page);
    await press("[data-pen-kind=gel]");
    await reopen("gel");
    await press("#inkOptionsToggle");
    const stroke = await page.evaluate(() => currentEntry().marks.left[0]);
    assert.equal(stroke.w, 12);
    assert.equal(stroke.c, "#ff9933");
    assert.equal(stroke.b, "ballpoint");

    if (phone) await press("[data-mobile-page-target=ink]");
    await checkLegacyCanvas(page, press);
    assert.deepEqual(errors, []);
    console.log(browser.browserType().name(), width, "palette, width, nib reload, focus, drawing and legacy undo/redo passed");
  } catch (error) {
    console.error(browser.browserType().name(), width, errors);
    throw error;
  } finally {
    await page.close();
  }
}

async function run(engine) {
  const browser = await engine.launch();
  try {
    for (const [width, height] of [[320, 568], [390, 844], [1440, 900]]) {
      await checkInk(browser, width, height);
    }
  } finally {
    await browser.close();
  }
}

Promise.all([chromium, webkit].map(run)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
