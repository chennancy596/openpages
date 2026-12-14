// Click the actual header controls, including after a lost script and a retry.
// Run against the source site or set OPENPAGES_TEST_SITE to the built directory.
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

async function checkControls(browser, phone) {
  const { page, errors, openBook } = await journalBrowser(browser, {
    viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 820 },
    isMobile: phone, hasTouch: phone,
  });
  const press = selector => phone ? page.tap(selector) : page.click(selector);
  const sidebar = async () => {
    if (!(await page.isVisible("#notebookSidebar"))) await press("#sidebarToggle");
  };
  try {
    await page.fill("#journalEditor", "记得带票");
    await page.keyboard.press("Control+s");
    await page.locator('#saveState[data-state="saved"]').waitFor({ state: "attached" });
    // A lost backup.js previously left the cover working but the entire
    // right-hand toolbar unbound. The packaged app folds it into journal.js.
    await page.route(/\/(backup|journal)\.js\?/, route => route.abort(), { times: 1 });
    await page.reload();
    await page.locator("#startupFailure[open]").waitFor();
    assert.ok(await page.locator(".app-shell").evaluate(node => node.inert));
    await press("#startupFailure button");
    await page.locator("#startupFailure[open]").waitFor({ state: "detached" });
    await openBook();
    assert.equal(await page.innerText("#journalEditor"), "记得带票");

    if (phone) await sidebar();
    await press(phone ? "#shadeMobile" : "#privacyButton");
    const shade = page.locator("#privacyShade");
    assert.ok(await shade.isVisible());
    assert.doesNotMatch(await shade.innerText(), /记得带票/);
    await page.mouse.click(12, 12);
    await page.keyboard.press("Escape");
    assert.ok(await shade.isVisible());
    await press("#privacyShade button");
    assert.equal(await page.innerText("#journalEditor"), "记得带票");
    // Reopen immediately after dismissal, including when WebKit hasn't
    // moved keyboard focus out of the closed dialog yet.
    for (let i = 0; i < 3; i++) {
      await page.keyboard.press("Alt+Shift+h");
      await press("#privacyShade button");
      await page.locator("#privacyShade[open]").waitFor({ state: "detached" });
    }

    if (phone) await sidebar();
    await press(phone ? "#sidebarFocusButton" : "#focusModeButton");
    assert.equal(await page.getAttribute("#focusModeButton", "aria-pressed"), "true");
    await press("#focusModeButton");
    assert.ok(await page.isVisible(".document-tools"));
    await press('.topbar-actions [data-open-mobile-panel="review"]');
    await page.locator("#searchInput").waitFor();
    await press("#dockCloseButton");
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), press(".insert-tools [data-place-photo]")]);
    await picker.setFiles([]);
    await press('.insert-tools [data-open-mobile-panel="stickers"]');
    await press('[data-sticker="tape-leaf"]');
    await page.locator(".placed-sticker").first().waitFor();
    await press('.insert-tools [data-open-mobile-panel="templates"]');
    await press('[data-mode-template="reading"]');
    await page.locator("#actionToast.has-action").waitFor();
    await sidebar();
    await press('#notebookSidebar [data-open-mobile-panel="open"]');
    await press("#backupSettings summary");
    await page.locator("#exportButton").waitFor();
    await press("#dockCloseButton");
    if (phone) await sidebar();
    await press(phone ? "#sidebarCloseBookButton" : "#closeBookButton");
    await page.locator('body[data-book="closed"]').waitFor();
    await openBook();
    assert.deepEqual(errors, []);
    console.log(browser.browserType().name(), phone ? "390" : "1280", "retry, privacy, focus, search, photos, materials, layout, settings, cover ✓");
  } finally {
    await page.close();
  }
}

(async () => {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      for (const phone of [false, true]) await checkControls(browser, phone);
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
