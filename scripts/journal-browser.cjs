const { join } = require("node:path");
const site = process.env.OPENPAGES_TEST_SITE || join(__dirname, "..");

// Intercept the test origin in a fresh browser context. No listening server,
// saved profile, production requests or access to the user's notebook.
async function journalBrowser(browser, options) {
  const page = await browser.newPage({
    locale: "zh-CN", reducedMotion: "reduce", serviceWorkers: "block", ...options,
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const origin = "http://127.0.0.1:47671";
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.protocol === "blob:") return route.continue();
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    return route.fulfill({ path: join(site, file) });
  });

  const openBook = async () => {
    await page.locator(".app-shell:not([inert]) #openCoverButton").press("Enter");
    await page.locator('body[data-book="open"]:not(.is-book-settling):not(.is-cover-leaving) #journalSpread').waitFor();
  };
  await page.goto(origin);
  await openBook();
  return { page, errors, openBook };
}

module.exports = { journalBrowser };
