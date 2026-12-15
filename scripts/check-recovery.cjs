// Destructive fixtures are written only into disposable, routed browser contexts.
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

async function check(engine) {
  const browser = await engine.launch();
  try {
    const { page, openBook, errors } = await journalBrowser(browser);
    const date = "2026-12-11";
    const key = "openpages.state.v1";
    const legacy = { version: 1, selectedDate: date, entries: { [date]: { text: "重开后仍在" } },
      health: { summaries: { [date]: { sleepHours: "7" } } } };
    async function seed(raw) {
      await page.evaluate(([k, value]) => localStorage.setItem(k, value), [key, raw]);
      await page.reload();
    }
    await seed(JSON.stringify(legacy));
    await openBook();
    assert.match(await page.locator("#journalEditor").innerText(), /重开后仍在/);
    assert.equal(await page.evaluate(date => state.health.summaries[date].sleepHours, date), 7);
    const groups = [{ id: "first", text: "第一页" }, { id: "second", text: "旧续页", drafts: { task: "保留草稿" } }];
    await seed(JSON.stringify({ ...legacy, entries: { [date]: { pageGroups: groups, activePageGroup: 1 } } }));
    await openBook();
    assert.match(await page.locator("#journalEditor").innerText(), /旧续页/);
    await page.keyboard.press("Control+s");
    await page.waitForSelector('#saveState[data-state="saved"]', {state:"attached"});
    await page.reload();
    await openBook();
    const saved = await page.evaluate(([k, day]) => JSON.parse(localStorage.getItem(k)).entries[day], [key,date]);
    assert.equal(saved.pageGroups[0].text, "第一页");
    assert.equal(saved.pageGroups[1].text, "旧续页");
    assert.equal(saved.pageGroups[1].drafts.task, "保留草稿");
    const duplicate = JSON.stringify({ ...legacy, entries: { [date]: { pageGroups: [groups[0], groups[0]] } } });
    const damagedElsewhere = JSON.stringify({ ...legacy, entries: { ...legacy.entries,
      "2026-05-12": { pageGroups: [{ text: "有效记录" }, null] } } });
    for (const raw of [duplicate, damagedElsewhere, "{", '{"version":3,"entries":{}}', '{"version":1,"entries":[{"text":"未迁移"}]}']) {
      await seed(raw);
      await page.waitForSelector("#startupFailure[open] #recoveryOptions a");
      assert.equal(await page.evaluate(() => flushState()), false);
      assert.equal(await page.evaluate(k => localStorage.getItem(k), key), raw);
    }
    legacy.health.summaries[date].sleepHours = {};
    legacy.entries[date].text = "文字保留 <b>不渲染</b>";
    const raw = JSON.stringify(legacy);
    await seed(raw);
    const options = page.locator("#recoveryOptions");
    await options.locator("summary").click();
    await page.waitForFunction(() => document.querySelector("#recoveryOptions pre").textContent.includes("文字保留"));
    assert.equal(await options.locator("pre b").count(), 0);
    const [file] = await Promise.all([page.waitForEvent("download"), options.locator("a[download]").click()]);
    assert.equal(await readFile(await file.path(), "utf8"), raw);
    await options.locator("button").click();
    await Promise.all([page.waitForURL("**/?book=*", { waitUntil: "load" }), options.locator("a[href*='?book=']").click()]);
    await page.waitForSelector("#openCoverButton:visible");
    await openBook();
    assert.match(await page.locator("#journalEditor").innerText(), /文字保留/);
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), raw);
    assert.deepEqual(errors, []);
    console.log(engine.name(), browser.version(), "legacy, malformed, unknown version, raw download, text rescue OK");
  } finally { await browser.close(); }
}
(async () => { for (const engine of [chromium, webkit]) await check(engine); })().catch(e => {
  console.error(e); process.exitCode = 1;
});
