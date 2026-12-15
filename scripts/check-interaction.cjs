// Real UI operations, with storage, tabs and downloads confined to test contexts.
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
async function week(page) {
  await page.click("[data-calendar-scale=week]");
  const sunday = page.locator("#weekGrid textarea").last();
  await sunday.waitFor({ state: "attached" });
  if (!await sunday.isVisible()) await page.click("[data-mobile-page-target=ink]");
  const more = page.locator("#weekMore");
  for (const [width, height] of [[390,844],[375,667],[1280,720],[844,390],[320,568],[1440,960]]) {
    await page.setViewportSize({ width, height });
    await settle(page);
    const start = await page.evaluate(() => {
      const page = document.querySelector(".paper-page--right");
      page.scrollTop = 0;
      return page.clientHeight;
    });
    await settle(page);
    assert.ok(start > 0, "week should be on screen");
    const count = await page.locator(".week-day").evaluateAll(cards =>
      cards.filter(c => c.getBoundingClientRect().bottom > c.closest(".paper-page").getBoundingClientRect().bottom + 1).length);
    assert.equal(await more.isVisible(), count > 0, width + ": hidden days " + count);
    if (count) {
      assert.match(await more.innerText(), new RegExp(String(count)));
      await page.evaluate(() => notify("已在后面续两页「自由双页」", { label: "撤销", run() {} }));
      await settle(page);
      const toast = await page.locator("#actionToast").boundingBox();
      const hint = await more.boundingBox();
      assert.ok(toast.y + toast.height <= hint.y || toast.x + toast.width <= hint.x, "week hint covered");
    }
    for (let i = 0; i < 8 && await more.isVisible(); i++) {
      await more.click();
      await settle(page);
    }
    assert.equal(await more.isVisible(), false);
    assert.ok(await sunday.evaluate(el => el.getBoundingClientRect().bottom <= el.closest(".paper-page").getBoundingClientRect().bottom + 1));
    console.log("week", width, height, count, "Sunday reachable");
  }
  await page.setViewportSize({ width: 375, height: 667 });
  await page.locator("#weekGrid textarea").first().fill("一段长计划 ".repeat(80));
  await sunday.fill("周日留白");
  await page.keyboard.press("Control+s");
  await page.waitForSelector("#saveState[data-state=saved]", { state: "attached" });
}

async function sticker(page) {
  await page.tap(".insert-tools [data-open-mobile-panel=stickers]");
  await page.tap("[data-sticker=tape-leaf]");
  const item = page.locator(".placed-sticker").first();
  const op = name => page.locator('#cutoutTools [data-op="' + name + '"]');
  await op("done").tap();
  await item.focus();
  const day = await page.inputValue("#entryTitle");
  await page.keyboard.press("Enter");
  assert.ok(await item.evaluate(el => el === document.activeElement));
  assert.equal(await item.getAttribute("aria-pressed"), "true");
  const initial = await item.boundingBox();
  await page.keyboard.press("Shift+ArrowRight");
  assert.ok((await item.boundingBox()).x > initial.x + 5);
  assert.equal(await page.inputValue("#entryTitle"), day);
  await page.keyboard.press("Tab");
  assert.ok(await op("move").evaluate(el => el === document.activeElement));
  await op("move").tap();
  const x = (await item.boundingBox()).x;
  await op("ArrowLeft").tap();
  assert.ok((await item.boundingBox()).x < x);
  await op("move").tap();
  const angle = await item.evaluate(el => el.style.getPropertyValue("--rotate"));
  await op("rotate").press("Enter");
  assert.notEqual(await item.evaluate(el => el.style.getPropertyValue("--rotate")), angle);
  await page.keyboard.press("Delete");
  await page.waitForSelector(".placed-sticker", { state: "detached" });
  await page.keyboard.press("Enter");
  await item.waitFor();
  assert.ok(await item.evaluate(el => el === document.activeElement));
  await page.keyboard.press("Escape");
  assert.equal(await op("done").isVisible(), false);
  await item.tap();
  await op("delete").tap();
  await page.tap("#actionToast button");
  await item.waitFor();
  await op("done").tap();
  assert.equal(await page.inputValue("#entryTitle"), day);
}

async function footer(page) {
  await page.click("#addSpreadButton");
  await page.waitForSelector('#spreadPosition[data-compact="2/2"]');
  for (const [width,height] of [[320,568],[360,700],[375,667],[390,844],[412,915],[430,932],[844,390]]) {
    await page.setViewportSize({width,height});
    await settle(page);
    await page.evaluate(() => setSaveState("error"));
    const report = await page.evaluate(() => {
      const issues = [];
      for (const selector of ["#spreadPosition", ".top-date", "[data-mobile-page-target][aria-pressed=true]",
        "#openTasksButton", "#bookmarkPageButton", "#prevSpreadButton", "#nextSpreadButton", "#saveNowButton", "#saveDetails summary"]) {
        const node = document.querySelector(selector);
        const r = node.getBoundingClientRect();
        if (r.width < 1 || r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) issues.push([selector, r.left, r.width]);
        if (node.tagName === "BUTTON" && !node.disabled && !node.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))) issues.push([selector,"blocked"]);
      }
      return issues;
    });
    assert.deepEqual(report, [], width + ": " + JSON.stringify(report));
    await page.click("#saveDetails > summary");
    const panel = await page.locator(".save-details__panel").boundingBox();
    const tab = await page.locator("#saveDetails > summary").boundingBox();
    assert.ok(panel && panel.y >= -1 && panel.x >= -1 && panel.y + panel.height <= tab.y, "save panel " + width + JSON.stringify(panel));
    await page.click("#saveDetails > summary");
    await page.evaluate(() => setSaveState("saved"));
  }
}

async function check(engine) {
  const browser = await engine.launch();
  try {
    for (const width of [390,1440]) {
      const { page, errors, openBook } = await journalBrowser(browser, {
        hasTouch:true, isMobile:width === 390, viewport:{width,height:844}
      });
      console.log(engine.name(),width);
      await page.locator("#journalEditor").click();
      await page.keyboard.insertText("春天手记");
      await page.locator("#journalEditor").selectText();
      for (const name of ["加粗","斜体"]) {
        const tool = page.getByRole("button",{name,exact:true});
        await tool.click();
        await settle(page);
        assert.equal(await tool.getAttribute("aria-pressed"), "true", name);
      }
      await page.locator("#entryTitle").focus();
      await page.waitForTimeout(180);
      assert.ok(await page.locator("[data-editor-command=undo]").isVisible());
      await sticker(page);
      console.log("format, sticker keyboard & single-pointer undo OK");
      if (width === 390) {
        await footer(page);
        console.log("footer + save failure OK");
      } else {
        await week(page);
        await page.reload();
        await openBook();
        if (!(await page.locator("#weekGrid textarea").count())) await page.click("[data-calendar-scale=week]");
        assert.equal(await page.locator("#weekGrid textarea").last().inputValue(), "周日留白");
        console.log("long week and Sunday persisted OK");
      }
      assert.deepEqual(errors, []);
      await page.context().close();
    }
  } finally { await browser.close(); }
}
(async () => { for (const engine of [chromium,webkit]) await check(engine); })().catch(e => {
  console.error(e); process.exitCode = 1;
});
