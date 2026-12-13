// Render the notebook's built-in CSS stickers for canvas export. Run with
// Playwright + Chromium if the CSS or the ordering of STICKERS changes.
const { chromium } = require("playwright");
const { join } = require("node:path");
const fs = require("node:fs");
const root = join(__dirname, "..");

(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 512, height: 768 }, deviceScaleFactor: 4, reducedMotion: "reduce" });
    await page.addStyleTag({ path: join(root, "app.css") });
    const data = fs.readFileSync(join(root, "app.js"), "utf8").match(/const STICKERS = \{[\s\S]*?\n\};/)[0];
    await page.addScriptTag({ content: data });
    await page.addStyleTag({ content: `
      html,body { margin:0 !important; padding:0 !important; background:transparent !important }
      body { display:grid; grid-template-columns:repeat(4,128px); grid-auto-rows:96px }
      .slot { display:grid; place-items:center; overflow:hidden }
      .slot > button.placed-sticker { position:relative; inset:auto; transform:none; box-shadow:none!important; pointer-events:none }
    ` });
    await page.evaluate(() => {
      for (const sticker of Object.values(STICKERS)) {
        const slot = document.createElement("div");
        slot.className = "slot";
        const node = document.createElement("button");
        node.className = "placed-sticker " + sticker.className;
        node.textContent = sticker.text;
        slot.append(node);
        document.body.append(slot);
      }
    });
    const pixels = await page.screenshot({ fullPage: true, omitBackground: true });
    const webp = await page.evaluate(async source => {
      const sheet = new Image();
      sheet.src = source;
      await sheet.decode();
      const canvas = document.createElement("canvas");
      canvas.width = sheet.naturalWidth;
      canvas.height = sheet.naturalHeight;
      canvas.getContext("2d").drawImage(sheet, 0, 0);
      return canvas.toDataURL("image/webp", 0.94).split(",")[1];
    }, "data:image/png;base64," + pixels.toString("base64"));
    fs.writeFileSync(join(root, "assets/card-stickers.webp"), Buffer.from(webp, "base64"));
  } finally { await browser.close(); }
})();
