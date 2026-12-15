// Optional Playwright checks for drawers, exports and cross-page workflows.
// journalBrowser serves local files in a disposable context. Only synthetic
// entries are used. Printing, clipboard writes and downloads stay in the test.
const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

const note = "苏州慢车 ABC";
const site = "https://chennancy596.github.io/openpages/";

async function library(browser, phone) {
  const { page, errors, openBook } = await journalBrowser(browser, {
    viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: phone, hasTouch: phone,
  });
  const log = name => console.log(browser.browserType().name(), phone ? 390 : 1440, name);
  const editor = page.locator("#journalEditor");
  const click = selector => phone ? page.tap(selector) : page.click(selector);
  const visible = selector => page.locator(selector).first().waitFor();
  const closeDrawer = async () => {
    if (await page.locator("#rightDock.is-open").count()) await click("#dockCloseButton");
  };
  async function settings(group) {
    if (!await page.locator('#rightDock.is-open[data-mobile-panel="open"]').count()) {
      if (phone) await click("#sidebarToggle");
      await click('[data-open-mobile-panel="open"]');
    }
    if (group && !await page.locator(group + "[open]").count()) await click(group + " > summary");
  }
  async function write(text) {
    await editor.fill(text);
    await page.keyboard.press("Control+s");
    await page.waitForSelector('#saveState[data-state="saved"]', { state: "attached" });
  }
  async function download(selector) {
    const [file] = await Promise.all([page.waitForEvent("download"), click(selector)]);
    try {
      return await readFile(await file.path());
    } finally {
      await file.delete();
    }
  }

  async function backup() {
    await settings("#backupSettings");
    const data = await download("#exportButton");
    assert.ok(JSON.parse(data).entries);
    assert.ok(data.toString().includes(note));
    await closeDrawer();
    await write("导入前的新文字");
    await settings("#backupSettings");
    await page.selectOption("#backupTarget", "current");
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), click("#backupSettings .settings-file:has(#importInput)")]);
    const confirmation = page.waitForEvent("dialog");
    await picker.setFiles({ name: "test.json", mimeType: "application/json", buffer: data });
    const dialog = await confirmation;
    assert.equal(dialog.type(), "confirm");
    assert.match(dialog.message(), /将替换/);
    await dialog.accept();
    await page.waitForFunction(text => document.querySelector("#journalEditor").innerText === text, note);
    await page.reload();
    await openBook();
    assert.equal(await editor.innerText(), note);
    await settings("#pageSettings");
    assert.ok((await download("#exportMarkdownButton")).toString().includes(note));
    await page.evaluate(() => {
      window.print = () => {
        window.printed = document.body.classList.contains("is-printing-day");
        window.dispatchEvent(new Event("afterprint"));
      };
    });
    await click("#printDayButton");
    assert.ok(await page.evaluate(() => window.printed && !document.body.classList.contains("is-printing-day")));
    log("JSON round trip, reload, Markdown and print preview ✓");
  }

  async function history() {
    await settings("#pageSettings");
    await click("#saveVersionButton");
    await closeDrawer();
    await write("第二版");
    await settings("#pageSettings");
    await click("#restoreLastVersionButton");
    await click('#pageHistoryList .trash-item:has-text("手动") button');
    assert.equal(await editor.innerText(), note);
    if (await page.locator("#saveDetails[open]").count()) await click("#saveDetails > summary");
    await settings("#pageSettings");
    await click("#deleteCurrentPageButton");
    await click("#confirmPageMove");
    assert.notEqual(await editor.innerText(), note);
    await settings("#deletedSettings");
    await click("[data-trash-action=restore]");
    assert.equal(await editor.innerText(), note);
    await closeDrawer();
    log("manual version and trash restore ✓");
  }

  async function shelf() {
    const origin = page.url();
    await settings();
    await click("#settingsBooks");
    await page.fill("#newBookName", "第二本");
    await click("#saveBookName");
    await page.waitForURL(/book=/);
    await openBook();
    assert.notEqual(await editor.innerText(), note);
    await write("另一册");
    await settings();
    await click("#settingsBooks");
    await click("#renameBook");
    await page.fill("#newBookName", "新名字");
    await click("#saveBookName");
    assert.equal(await page.innerText("#settingsBookName"), "新名字");
    await click("#bookChoices button:not(:disabled)");
    await page.waitForURL(origin);
    await openBook();
    assert.equal(await editor.innerText(), note);
    log("create, rename and switch notebooks ✓");
  }

  async function review() {
    await click("#bookmarkPageButton");
    assert.equal(await page.getAttribute("#bookmarkPageButton", "aria-pressed"), "true");
    await click('.topbar-actions [data-open-mobile-panel="review"]');
    await page.fill("#searchInput", "ＡＢＣ");
    const results = page.locator("#searchResults button");
    await results.first().waitFor();
    await click("#reviewFilterToggle");
    await page.selectOption("#reviewMediaFilter", "photos");
    assert.equal(await results.count(), 0);
    await page.selectOption("#reviewMediaFilter", "all");
    await results.first().waitFor();
    await page.fill("#reviewStartDate", "2099-12-30");
    assert.equal(await results.count(), 0);
    await click("#reviewResetButton");
    await results.first().click();
    assert.equal(await editor.innerText(), note);
    log("bookmark, full-width search and combined filters ✓");
  }

  async function sharing() {
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: async text => { window.copied = text; } } });
    });
    await settings(".settings-group:has(#installAppButton)");
    await click("#installAppButton");
    await visible("#actionToast.is-visible");
    await click("#copyShareLinkButton");
    assert.equal(await page.evaluate(() => window.copied), site);
    await settings(".about-group");
    await click("#openSampleButton");
    await click("#guideStickers");
    await click("#exportDayButton");
    await visible("#saveCard[href]");
    const image = await download("#saveCard");
    assert.equal(image.readUInt32BE(16), 1080);
    assert.equal(image.readUInt32BE(20), 1440);
    await page.evaluate(() => { window.copied = ""; });
    await click("#cardSiteLink");
    assert.equal(await page.evaluate(() => window.copied), site);
    await click("#shareDialog form button");
    await click("[data-sticker-filter=packs]");
    await page.locator(".pack-card__unlock").first().click();
    await click("#sampleReset");
    await click("#packDialog .pack-dialog__close");
    await click(".pack-shelf__code");
    await visible("#packCodeInput");
    await click("#packDialog .pack-dialog__close");
    await closeDrawer();
    log("installation hint, site link, sample, PNG and pack preview ✓");
  }

  async function health() {
    const day = await page.inputValue("#topDatePicker");
    const time = day + " 10:15:00 +0800";
    const report = page.locator("#healthWeeklyReportButton");
    const xml = record => page.setInputFiles("#healthInput", {
      name: "export.xml", mimeType: "text/xml", buffer: Buffer.from("<HealthData>" + record + "</HealthData>"),
    });
    if (phone) {
      await click("[data-mobile-page-target=ink]");
      await click("[data-tool=pen]");
    } else {
      await editor.selectText();
    }
    await settings("#healthSettings");
    assert.ok(await page.locator("#connectHealthButton").isDisabled());
    assert.ok(await report.isDisabled());
    await click("#healthSettings details > summary");
    await xml(`<Record type="HKQuantityTypeIdentifierStepCount" startDate="${time}" value="321"/>
      <Record type="HKQuantityTypeIdentifierDistanceWalkingRunning" startDate="${time}" unit="km" value="1.5"/>`);
    await visible("#healthWeeklyReportButton:enabled");
    await xml(`<Record type="unsupported" startDate="${time}" value="99"/>`);
    await visible('#healthImportStatus:has-text("已保留")');
    await report.click();
    await editor.waitFor();
    assert.ok((await editor.innerText()).startsWith(note));
    assert.match(await editor.innerText(), /七日健康回顾[\s\S]*321 步[\s\S]*1\.5 km/);
    await page.keyboard.press("Control+s");
    await page.waitForSelector('#saveState[data-state="saved"]', { state: "attached" });
    await page.reload();
    await openBook();
    assert.ok((await editor.innerText()).includes("321 步"));
    log("XML import guard, weekly report append and reload ✓");
  }

  try {
    await write(note);
    await backup();
    await history();
    await shelf();
    await review();
    await sharing();
    await health();
    await settings(".settings-group:has(#themeSelect)");
    await click('[data-theme-preset="garden"]');
    assert.equal(await page.getAttribute('[data-theme-preset="garden"]', "aria-pressed"), "true");
    assert.deepEqual(errors, []);
    log("theme and application errors ✓");
  } finally {
    await page.close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      for (const phone of [true, false]) await library(browser, phone);
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
