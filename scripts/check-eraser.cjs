// Run with Playwright's WebKit and Chromium. The helper serves only a local,
// isolated build and creates a fresh browser context for each notebook.
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

async function checkEraser(browser, phone) {
  const viewport = phone ? { width: 390, height: 844 } : { width: 1440, height: 900 };
  const id = browser.browserType().name() + " " + viewport.width;
  const { page, openBook, errors } = await journalBrowser(browser, { viewport, isMobile: phone, hasTouch: phone });
  const press = selector => phone ? page.tap(selector) : page.click(selector);
  const tool = kind => press("[data-tool=" + kind + "]");
  const undo = () => press("[data-tool-undo]");
  const redo = () => press("[data-tool-redo]");
  const layer = side => page.locator(".paper-page--" + side + " .mark-layer");
  const marks = () => page.evaluate(() => currentEntry().marks);
  const count = async () => {
    const { left, right } = await marks();
    return [left.length, right.length];
  };
  const tap = (x, y) => phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
  async function drag(x, y, dx, dy, steps) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps });
    await page.mouse.up();
  }
  async function reopen() {
    await page.keyboard.press("Control+s");
    await page.locator('#saveState[data-state="saved"]').waitFor({ state: "attached" });
    await page.reload();
    await openBook();
  }
  async function center(side, depth = 210) {
    const rect = await layer(side).boundingBox();
    return [Math.round(rect.x + rect.width / 2), Math.round(rect.y + depth)];
  }
  function painted(side, x, y, radius = 0) {
    return layer(side).evaluate((canvas, [x, y, radius]) => {
      const r = canvas.getBoundingClientRect();
      const w = 2 * radius + 1;
      const pixels = canvas.getContext("2d").getImageData((x - r.left) * canvas.width / r.width - radius,
        (y - r.top) * canvas.height / r.height - radius, w, w).data;
      return pixels.some((channel, i) => i % 4 === 3 && channel > 0);
    }, [x, y, radius]);
  }

  async function eraseLine(side, kind, steps) {
    await tool(kind);
    const [x, y] = await center(side);
    await drag(x - 60, y, 120, 0, steps);
    await drag(x - 60, y + 68, 120, 0, 5); // neighbour beyond the swipe
    const original = await marks();
    assert.equal(original[side][0].p.length, steps + 1);
    if (steps === 3) {
      await reopen();
      if (phone && side === "right") await press("[data-mobile-page-target=ink]");
      assert.deepEqual(await marks(), original);
    }
    await tool("eraser");
    const [cx, cy] = await center(side);
    const expected = { ...original, [side]: original[side].slice(1) };
    for (const attempt of [
      () => drag(cx, cy - 40, 0, 80, 1),
      () => drag(cx, cy + 40, 0, -80, 1),
      () => tap(cx, cy),
      () => drag(cx, cy - 10, 0, 20, 10),
    ]) {
      assert.ok(await painted(side, cx, cy), "ink was not painted at the test point");
      await attempt();
      assert.deepEqual(await marks(), expected);
      assert.equal(await painted(side, cx, cy), false);
      await undo();
      assert.deepEqual(await marks(), original); // independently reset before every gesture
    }
    await redo();
    assert.deepEqual(await marks(), expected);
    await tap(cx, cy + 68);
    assert.deepEqual(await count(), [0, 0]);
    console.log(id, side, kind, steps + 1, "samples: fast down/up, tap, slow, neighbour, undo/redo passed");
  }

  async function blankVertex() {
    await tool("pen");
    const [x, y] = await center("left", 190);
    await page.mouse.move(x - 80, y + 100);
    await page.mouse.down();
    await page.mouse.move(x, y);
    await page.mouse.move(x + 80, y + 100);
    await page.mouse.up();
    await tool("eraser");
    const [cx, cy] = await center("left", 190);
    assert.equal(await painted("left", cx, cy, 14), false);
    await tap(cx, cy);
    assert.deepEqual(await count(), [1, 0]);
    assert.ok(await painted("left", cx, cy + 80, 3));
    await tap(cx, cy + 80);
    assert.deepEqual(await count(), [0, 0]);
    console.log(id, "blank 29×29 vertex protected and painted bend erased");
  }

  async function scaledAfterReload() {
    // Find ink on the raster itself after changing the page aspect ratio.
    // A bug in the shared scale calculation cannot supply its own answer.
    await page.setViewportSize({ width: viewport.width, height: 1200 });
    await tool("pen");
    const [x, y] = await center("left", 270);
    await drag(x - 150, y, 120, 0, 3);
    const original = await marks();
    await reopen();
    await page.setViewportSize({ width: viewport.width, height: 670 });
    await tool("eraser");
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const point = await layer("left").evaluate(canvas => {
      const { width, height } = canvas;
      const pixels = canvas.getContext("2d").getImageData(0, 0, width, height).data;
      const ink = [];
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) ink.push((i - 3) / 4);
      if (!ink.length) return null;
      const i = ink[Math.floor(ink.length / 2)];
      const rect = canvas.getBoundingClientRect();
      return [Math.round(rect.left + (i % width) * rect.width / width),
        Math.round(rect.top + Math.floor(i / width) * rect.height / height)];
    });
    assert.ok(point, "missing ink after scaling");
    assert.ok(Math.abs(point[1] - y) > 10, "expected a rescaled line");
    await tap(...point);
    assert.deepEqual(await count(), [0, 0]);
    await undo();
    assert.deepEqual(await marks(), original);
    await redo();
    await page.setViewportSize(viewport);
    console.log(id, "scaled raster hit after reload and exact undo passed");
  }

  async function clearScope() {
    const dialog = page.locator("dialog.ink-clear[open]");
    async function selectScope(value) {
      await press("[data-clear-page]");
      await dialog.waitFor();
      await press('.ink-clear input[value="' + value + '"]');
      assert.equal(await dialog.locator("input:checked").inputValue(), value);
    }
    const submit = () => press('.ink-clear [type="submit"]');
    await tool("pen");
    for (const side of ["left", "right"]) {
      if (phone && side === "right") await press("[data-mobile-page-target=ink]");
      const [x, y] = await center(side);
      await drag(x - 60, y, 120, 0, 3);
    }
    const original = await marks();
    assert.deepEqual(await count(), [1, 1]);
    await tool("eraser");
    if (!phone) {
      const [x, y] = await center("left");
      const [end] = await center("right");
      await drag(x - 30, y, end - x + 60, 0, 12);
      assert.deepEqual(await count(), [0, 1]); // a single gesture stays on its starting leaf
      await undo();
    }
    await press("[data-clear-page]");
    assert.equal(await dialog.locator("input:checked").inputValue(), phone ? "right" : "left");
    assert.deepEqual(await dialog.locator("label span").allTextContents(), ["1 笔", "1 笔", "2 笔"]);
    assert.ok(await dialog.evaluate(d => d.scrollWidth <= d.clientWidth && d.contains(document.activeElement)));
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert.deepEqual(await marks(), original);

    await selectScope("both");
    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === STORAGE_KEY) throw new DOMException("synthetic quota", "QuotaExceededError");
        return write.call(this, key, value);
      };
      window.restoreTestStorage = () => { Storage.prototype.setItem = write; };
    });
    await submit();
    assert.deepEqual(await marks(), original);
    assert.equal(await page.getAttribute("#saveState", "data-state"), "error");
    await page.evaluate(() => window.restoreTestStorage());

    for (const side of ["left", "right", "both"]) {
      await selectScope(side);
      if (side === "right") await page.setViewportSize({ width: 812, height: 430 });
      await submit();
      if (side === "right") await page.setViewportSize(viewport);
      const expected = { left: side === "right" ? original.left : [], right: side === "left" ? original.right : [] };
      assert.deepEqual(await marks(), expected);
      await undo();
      assert.deepEqual(await marks(), original);
    }
    await redo();
    assert.deepEqual(await count(), [0, 0]);
    await reopen();
    assert.deepEqual(await count(), [0, 0]);
    await press("#saveDetails > summary");
    await press("#pageHistory > summary");
    await press("#pageHistoryList .trash-item:first-child button");
    assert.deepEqual(await marks(), original);
    console.log(id, "clear cancel, quota rejection, left/right/both, rotation, undo/redo and history after reload passed");
  }

  try {
    await scaledAfterReload();
    await blankVertex();
    for (const [side, kind] of [["left", "pen"], ["right", "marker"]]) {
      if (phone && side === "right") await press("[data-mobile-page-target=ink]");
      for (const steps of [3, 24]) await eraseLine(side, kind, steps);
    }
    await reopen();
    assert.deepEqual(await count(), [0, 0]);
    await clearScope();
    assert.deepEqual(errors, []);
  } catch (error) {
    console.error(id, errors, error);
    throw error;
  } finally {
    await page.close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      for (const phone of [false, true]) await checkEraser(browser, phone);
    } finally {
      await browser.close();
    }
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
