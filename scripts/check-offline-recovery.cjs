// Exercise the real service worker. The server and browser profile exist for
// just one case and the listener is stopped before seeding a damaged notebook.
const assert = require("node:assert/strict");
const { readFile, realpath } = require("node:fs/promises");
const { resolve, sep, extname } = require("node:path");
const { createServer } = require("node:http");
const { chromium, webkit } = require("playwright");

async function offline(engine) {
  const root = await realpath(process.env.OPENPAGES_TEST_SITE || resolve(__dirname, ".."));
  const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
    ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".webp": "image/webp",
    ".webmanifest": "application/manifest+json", ".json": "application/json" };
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      const path = decodeURIComponent(url.pathname);
      const file = await realpath(resolve(root, "." + path + (path.endsWith("/") ? "index.html" : "")));
      if (!file.startsWith(root + sep)) return res.writeHead(404).end();
      const data = await readFile(file);
      res.writeHead(200, { "Content-Type": mime[extname(file)] || "application/octet-stream" });
      res.end(data);
    } catch { res.writeHead(404).end(); }
  });
  const browser = await engine.launch();
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    const page = await browser.newPage({ locale: "zh-CN", reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const origin = "http://127.0.0.1:" + server.address().port;
    await page.goto(origin);
    await page.waitForFunction(() => navigator.serviceWorker?.controller?.state === "activated");
    const open = () => page.locator(".app-shell:not([inert]) #openCoverButton").press("Enter");
    await open();
    await page.fill("#journalEditor", "离线原稿");
    await page.keyboard.press("Control+s");
    await page.waitForSelector("#saveState[data-state=saved]", { state: "attached" });
    server.close();
    server.closeAllConnections();
    const key = "openpages.state.v1";
    const raw = await page.evaluate(key => {
      const snapshot = JSON.parse(localStorage.getItem(key));
      snapshot.health.summaries[snapshot.selectedDate] = { sleepHours: { invalid: true } };
      const raw = JSON.stringify(snapshot);
      localStorage.setItem(key, raw);
      return raw;
    }, key);
    const result = await page.reload();
    assert.ok(result.fromServiceWorker());
    const options = page.locator("#recoveryOptions");
    await options.locator("summary").click();
    await page.waitForFunction(() => document.querySelector("#recoveryOptions pre").textContent.includes("离线原稿"));
    const [file] = await Promise.all([page.waitForEvent("download"), options.locator("a[download]").click()]);
    assert.equal(await readFile(await file.path(), "utf8"), raw);
    await options.locator("button").click();
    await Promise.all([page.waitForURL("**/?book=*"), options.locator("a[href*='?book=']").click()]);
    await open();
    assert.match(await page.innerText("#journalEditor"), /离线原稿/);
    assert.equal(await page.evaluate(key => localStorage.getItem(key), key), raw);
    // An unreadable store must never be treated as an empty editable notebook.
    await page.addInitScript(() => {
      const get = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key) {
        if (key.startsWith("openpages.state.v1")) throw new DOMException("denied", "SecurityError");
        return get.call(this, key);
      };
    });
    await page.reload();
    await page.waitForSelector("#startupFailure[open]");
    assert.match(await options.textContent(), /无法读取本机存储/);
    assert.ok(await page.locator(".app-shell").evaluate(el => el.inert));
    assert.deepEqual(errors, []);
    console.log(engine.name(), "HTTP closed, offline raw download + copied text + original byte comparison + read denied guard OK");
  } finally {
    if (server.listening) server.close();
    await browser.close();
  }
}

offline(chromium).then(() => offline(webkit)).catch(error => { console.error(error); process.exitCode = 1; });
