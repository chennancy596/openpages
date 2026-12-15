// Run against an isolated collected site. No files or storage are shared with
// the user's browser. The only inputs are synthetic fixtures and our own blobs.
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

// A week or month is stored under its anchor date. Importing the old
// single-day format used to overwrite a plan with only a custom heading.
async function checkHeading(browser, width, scale) {
  const mobile = width < 600;
  const { page, errors, openBook } = await journalBrowser(browser, {
    viewport: { width, height: mobile ? 844 : 900 }, isMobile: mobile, hasTouch: mobile,
  });
  const click = selector => mobile ? page.tap(selector) : page.click(selector);
  const raw = () => page.evaluate(() => localStorage.getItem("openpages.state.v1"));
  const prompts = [];
  page.on("dialog", async dialog => { prompts.push(dialog.message()); await dialog.dismiss(); });
  try {
    await click(`[data-calendar-scale="${scale}"]`);
    await page.locator(`#journalSpread[data-mode="${scale}ly"]`).waitFor();
    if (mobile && !await page.isVisible("#entryTitle")) await click("[data-mobile-page-target=write]");
    const title = "下次例会 " + scale;
    await page.fill("#entryTitle", title);
    await page.keyboard.press("Tab");
    await page.waitForFunction(value => localStorage.getItem("openpages.state.v1")?.includes(value), title);
    await page.reload();
    await openBook();
    assert.equal(await page.inputValue("#entryTitle"), title);
    if (mobile) await click("#sidebarToggle");
    await click('[data-open-mobile-panel="open"]');
    if (!await page.locator("#backupSettings[open]").count()) await click("#backupSettings > summary");
    const before = await raw();
    const date = JSON.parse(before).selectedDate;
    await page.setInputFiles("#importInput", {
      name: "test.json", mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({date,entry:{mode:"daily",text:"旧日页"}})),
    });
    await page.locator("#backupStatus").filter({hasText:"原页已保留"}).waitFor();
    assert.deepEqual(prompts, []);
    assert.equal(await raw(), before);
    await page.reload();
    await openBook();
    assert.equal(await page.inputValue("#entryTitle"), title);
    assert.deepEqual(JSON.parse(await raw()).entries[date], JSON.parse(before).entries[date]);
    assert.deepEqual(errors, []);
    console.log(browser.browserType().name(), width, scale, "仅改标题，拒绝同日日页，原册字节一致，重开保留 ✓");
  } finally {
    await page.context().close();
  }
}

async function check(browser, width) {
  const mobile = width < 600;
  const { page, errors, openBook } = await journalBrowser(browser, {
    viewport: { width, height: mobile ? 844 : 900 }, isMobile: mobile, hasTouch: mobile,
  });
  page.setDefaultTimeout(20000);
  const log = message => console.log(browser.browserType().name(), width, message);
  const raw = () => page.evaluate(() => localStorage.getItem("openpages.state.v1"));
  const data = async () => JSON.parse(await raw());
  const click = selector => mobile ? page.tap(selector) : page.click(selector);
  const choose = (selector, payload) => page.setInputFiles(selector, {
    name: "test.json", mimeType: "application/json",
    buffer: Buffer.isBuffer(payload) ? payload : Buffer.from(typeof payload === "string" ? payload : JSON.stringify(payload)),
  });
  const status = (text, selector = "#backupStatus") => page.locator(selector).filter({ hasText: text }).waitFor();
  const healthStatus = text => status(text, "#healthImportStatus");
  const write = async text => {
    await page.fill("#journalEditor", text);
    await page.keyboard.press("Control+s");
    await page.waitForSelector('#saveState[data-state="saved"]', { state: "attached" });
  };
  async function settings(group) {
    if (!await page.locator('#rightDock.is-open[data-mobile-panel="open"]').count()) {
      if (mobile) await click("#sidebarToggle");
      await click('[data-open-mobile-panel="open"]');
    }
    if (!await page.locator(group + "[open]").count()) await click(group + " > summary");
  }
  async function download(selector) {
    const [file] = await Promise.all([page.waitForEvent("download"), click(selector)]);
    const bytes = await readFile(await file.path());
    await file.delete();
    return bytes;
  }
  async function confirm(operation, pattern, accept) {
    const dialog = page.waitForEvent("dialog");
    const pending = operation();
    const prompt = await dialog;
    const message = prompt.message();
    if (accept) await prompt.accept();
    else await prompt.dismiss();
    const result = await pending;
    assert.match(message, pattern);
    return result;
  }
  const quota = enabled => page.evaluate(enabled => {
    if (!window.originalStorageWrite) window.originalStorageWrite = Storage.prototype.setItem;
    Storage.prototype.setItem = enabled ? function (key, value) {
      if (key.startsWith("openpages.")) throw new DOMException("simulated", "QuotaExceededError");
      return window.originalStorageWrite.call(this, key, value);
    } : window.originalStorageWrite;
  }, enabled);
  const day = "2026-12-10", other = "2026-12-11";
  const fixture = {
    version: 1, selectedDate: day,
    entries: { [day]: {
      text: "旧日记", drafts: { task: "草稿甲" },
      marks: [{ t: "pen", c: "#223344", s: 2, p: [[0.1, 0.1], [0.4, 0.2]] }],
      photos: [{ id: "tiny", src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" }],
    } },
  };

  async function backup() {
    await write("原册不可覆盖");
    await settings("#backupSettings");
    const before = await raw();
    for (const [bad, error] of [
      [{ ...fixture, health: { summaries: { [other]: { sleepHours: "7" } } } }, /2026-12-11.sleepHours/],
      [{ ...fixture, entries: { [other]: { versions: [{ data: { drafts: [] } }] } } }, /versions.*drafts/],
      ['{"version":1,', /无法读取/],
      [{ version: 1 }, /entries/],
    ]) {
      await choose("#importInput", bad);
      await status(error);
      assert.equal(await raw(), before);
    }
    assert.equal(await page.inputValue("#backupTarget"), "copy");
    await confirm(() => choose("#importInput", fixture), /新手帐/, false);
    await status("已取消导入");
    assert.equal(await raw(), before);

    await page.evaluate(() => {
      const block = event => {
        if (!event.target.download) return;
        event.preventDefault();
        window.blockedDownload = true;
        document.removeEventListener("click", block, true);
      };
      document.addEventListener("click", block, true);
    });
    await click("#exportButton");
    await status("请在下载中确认");
    assert.equal(await page.evaluate(() => window.blockedDownload), true);
    assert.equal((await data()).lastExportedAt, undefined);
    assert.match(await page.innerText("#backupSummary"), /尚未校验/);
    const original = await download("#exportButton");
    await choose("#verifyBackupInput", { ...JSON.parse(original), backupSource: { partialAt: new Date().toISOString() } });
    await status("部分备份可读");
    assert.match(await page.innerText("#backupSummary"), /尚未校验/);
    await quota(true);
    await choose("#verifyBackupInput", original);
    await status("无法保存校验时间");
    assert.match(await page.innerText("#backupSummary"), /尚未校验/);
    await quota(false);
    await choose("#verifyBackupInput", original);
    await status("校验一致");
    assert.match(await page.innerText("#backupSummary"), /上次校验/);
    assert.equal(await raw(), before);
    log("拒收四类文件、取消、拦截下载、部分包、校验写入失败与只读回读 ✓");

    await page.selectOption("#backupTarget", "current");
    await confirm(() => choose("#importInput", fixture), /将替换/, true);
    await status("已恢复整本");
    assert.equal(await page.inputValue("#backupTarget"), "copy");
    assert.match(await page.innerText("#backupSummary"), /尚未校验/);
    const kept = await page.evaluate(() => {
      const books = JSON.parse(localStorage.getItem("openpages.books.v1"));
      return JSON.parse(localStorage.getItem("openpages.state.v1." + books.at(-1).id));
    });
    assert.equal(kept.entries[kept.selectedDate].text, "原册不可覆盖");
    await page.reload();
    await openBook();
    assert.equal(await page.innerText("#journalEditor"), "旧日记");
    await settings("#backupSettings");
    const converted = await download("#exportButton");
    const entry = JSON.parse(converted).entries[day];
    assert.equal(entry.marks.right[0].p.length, 2);
    assert.equal(entry.photos[0].src, fixture.entries[day].photos[0].src);
    assert.equal(entry.drafts.task, "草稿甲");
    await choose("#verifyBackupInput", converted);
    await status(/校验一致.*正文 1 组.*草稿 1 项.*照片 1 张.*笔画 1 笔/);
    log("显式替换留原册、旧笔迹迁移、重开核对正文草稿照片笔迹 ✓");
    return original;
  }

  async function health() {
    const xml = (date, steps, distance) => {
      const record = (name, value) => value == null ? "" :
        `<Record type="HKQuantityTypeIdentifier${name}" value="${value}" startDate="${date} 12:15:00 +0800"/>`;
      const text = `<HealthData>${record("StepCount", steps)}${record("DistanceWalkingRunning", distance)}</HealthData>`;
      return page.setInputFiles("#healthInput", { name: "export.xml", mimeType: "text/xml", buffer: Buffer.from(text) });
    };
    const days = async () => (await data()).health.summaries;
    await settings("#healthSettings");
    await click("#healthSettings details > summary");
    await xml(day, 101, 5);
    await healthStatus("新增 1 天");
    await xml(other, 202);
    await healthStatus(/新增 1 天.*保留 1 天/);
    const saved = await raw();
    await xml(other, 202);
    await healthStatus("一致");
    await xml(day);
    await healthStatus("没有找到");
    await confirm(() => xml(day, 303), /更新 1 天.*保留 1 天/, false);
    await healthStatus("取消");
    assert.equal(await raw(), saved);
    await confirm(() => xml(day, 303), /冲突/, true);
    await healthStatus("更新 1 天");
    assert.equal((await days())[day].distance, 5);
    assert.equal((await days())[day].steps, 303);
    await click("#undoHealthImport");
    await healthStatus("已撤销");
    assert.equal((await days())[day].steps, 101);
    await page.check("#replaceHealth");
    await confirm(() => xml(day, 777), /替换全部.*\n.*移除 1 天/, true);
    await healthStatus("移除 1 天");
    assert.equal((await days())[other], undefined);
    await click("#undoHealthImport");
    await healthStatus("已撤销");
    await quota(true);
    await xml("2026-12-12", 999);
    await healthStatus("未能保存");
    await quota(false);
    await page.reload();
    await openBook();
    assert.equal((await days())[day].steps, 101);
    assert.equal((await days())[other].steps, 202);
    assert.equal((await days())["2026-12-12"], undefined);
    log("XML 合并、重复、空文件、冲突取消、单项保留、全量回退、配额失败与重开 ✓");
  }

  async function templates() {
    const layouts = async () => {
      await click('.insert-tools [data-open-mobile-panel="templates"]');
      if (!await page.isVisible("#saveTemplateButton")) await click(".advanced-page-tools summary");
    };
    const save = async name => {
      page.once("dialog", dialog => dialog.accept(name));
      await click("#saveTemplateButton");
      await page.locator("#myTemplates").filter({ hasText: name }).waitFor();
    };
    await write("暗号甲");
    await click("#openTasksButton");
    await page.fill("#taskInput", "待办私密甲");
    await page.press("#taskInput", "Enter");
    await layouts();
    await save("旅行甲");
    await click("#dockCloseButton");
    await click("#nextDayButton");
    await page.waitForFunction(date => document.querySelector("#topDatePicker").value === date, other);
    if (!await page.isVisible("#journalEditor")) await click("[data-mobile-page-target=write]");
    await write("暗号乙");
    await layouts();
    await save("旅行乙");
    await click("#exportTemplatePackButton");
    const current = await download("#downloadTemplates");
    assert.equal(JSON.parse(current).templates.length, 1);
    assert.doesNotMatch(current.toString(), /暗号|旅行[甲乙]|待办私密|metrics|energy|sleep|stress/);
    await click("#exportTemplatePackButton");
    await page.locator("#templateChoices input:checked").uncheck();
    await page.getByLabel("我的模板 · 旅行甲").check();
    await page.check("#templateWithContent");
    const preview = await page.textContent("#templatePreview");
    const one = await download("#downloadTemplates");
    assert.equal(one.toString(), preview);
    assert.match(preview, /暗号甲/);
    assert.match(preview, /待办私密甲/);
    assert.doesNotMatch(preview, /暗号乙|旅行乙/);
    await choose("#templatePackInput", [{ name: "无效", metrics: { sleep: "7" } }]);
    await status("格式不完整", "#templateImportStatus");
    await quota(true);
    await choose("#templatePackInput", one);
    await status("未能保存", "#templateImportStatus");
    await quota(false);
    assert.equal((await data()).customTemplates.length, 2);
    await click("#dockCloseButton");
    log("真实两模板、默认不含正文与指标、明确勾选单份、预览逐字匹配、导入失败回滚 ✓");
  }

  try {
    const original = await backup();
    await health();
    await templates();
    await settings("#backupSettings");
    const before = await raw();
    await confirm(() => choose("#importInput", original), /新手帐/, true);
    await page.waitForURL(/\?book=/);
    await openBook();
    assert.equal(await page.innerText("#journalEditor"), "原册不可覆盖");
    assert.equal(await raw(), before);
    log("默认新册独立打开、原册逐字节保留 ✓");

    await settings("#backupSettings");
    const partialAt = new Date().toISOString();
    const partial = structuredClone(fixture);
    partial.backupSource = { partialAt };
    partial.entries[day].photos[0].src = "";
    await page.selectOption("#backupTarget", "current");
    await confirm(() => choose("#importInput", partial), /部分备份/, true);
    await status("已导入部分备份");
    await page.reload();
    await openBook();
    await settings("#backupSettings");
    assert.match(await page.innerText("#backupSummary"), /部分备份/);
    const next = await confirm(() => download("#exportButton"), /恢复自部分备份/, true);
    assert.ok(JSON.parse(next).backupSource.partialAt);
    await choose("#verifyBackupInput", next);
    await status("部分备份可读");
    assert.match(await page.innerText("#backupSummary"), /部分备份/);
    assert.equal(await raw(), before);
    assert.deepEqual(errors, []);
    log("部分包导入、重开、再导出和校验均保留警示，无页面异常 ✓");
  } finally {
    await page.context().close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) {
    if (process.env.OPENPAGES_ENGINE && process.env.OPENPAGES_ENGINE !== engine.name()) continue;
    const browser = await engine.launch();
    try {
      const width = engine === chromium ? 1440 : 390;
      for (const scale of ["week", "month"]) await checkHeading(browser, width, scale);
      await check(browser, width);
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
