// Exercise the controls immediately on either side of responsive breakpoints.
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

const sizes = [
  [320, 568], [360, 720], [375, 812], [390, 844], [412, 915], [540, 860], [600, 900],
  [667, 375], [720, 980], [721, 910], [768, 1024], [820, 1180], [844, 390], [915, 412],
  [1024, 768], [1100, 1300], [1101, 760], [1190, 770], [1280, 800], [1440, 900], [1600, 940],
];

// Runs inside the page. The pen palette may scroll, its undo buttons must stay visible.
async function checkGeometry() {
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const issues = [];
  const rect = selector => document.querySelector(selector).getBoundingClientRect();
  const shown = box => box.width > 0 && box.height > 0;
  const bounds = rect(".workspace");
  for (const selector of [
    ".topbar", ".document-tools", ".document-footer", ".topbar-actions", ".calendar-scale-nav",
    ".insert-tools", ".mobile-page-switcher", ".date-nav", ".tool-dock__tools", ".tool-steps",
    ".spread-nav", ".save-controls",
  ]) {
    const el = document.querySelector(selector);
    const box = el.getBoundingClientRect();
    if (!shown(box)) continue;
    if (box.left < bounds.left - 1 || box.right > bounds.right + 1 || el.scrollWidth > el.clientWidth + 2) {
      issues.push("overflow " + selector);
    }
  }
  for (const pair of [
    [".calendar-scale-nav", ".date-nav"], [".calendar-scale-nav", ".topbar-actions"],
    [".tool-dock__tools", ".insert-tools"], [".tool-dock__ink", ".tool-steps"],
    [".spread-nav", ".save-controls"], [".mobile-page-switcher", ".spread-nav"],
  ]) {
    const [a, b] = pair.map(rect);
    const overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    if (shown(a) && shown(b) && overlap > 1) issues.push("overlap " + pair.join(", "));
  }
  const leaves = [rect(".paper-page--left"), rect(".paper-page--right")].filter(shown);
  if (!leaves.length) issues.push("missing paper");
  if (leaves.length === 1 && !shown(rect(".mobile-page-switcher"))) issues.push("no page switch");
  const paper = rect("#journalSpread");
  if (paper.height < 145 || paper.bottom > rect(".document-footer").top + 3) issues.push("clipped paper");
  return issues;
}

async function inspect(engine) {
  const browser = await engine.launch();
  try {
    const { page, errors } = await journalBrowser(browser, { hasTouch: true });
    const screens = {
      day: [],
      week: ["#nextDayButton", "[data-calendar-scale=week]"],
      pen: ["button[data-tool=pen]"],
      month: ["button[data-tool=type]", "[data-calendar-scale=month]"],
      continuation: ["[data-calendar-scale=day]", "#addSpreadButton"],
    };
    for (const [mode, actions] of Object.entries(screens)) {
      for (const action of actions) await page.click(action);
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        const issues = await page.evaluate(checkGeometry);
        if (issues.length) errors.push({ mode, width, height, issues });
      }
    }
    assert.deepEqual(errors, [], engine.name() + " " + JSON.stringify(errors));
    console.log(engine.name(), sizes.length * Object.keys(screens).length, "layouts passed");
  } finally {
    await browser.close();
  }
}

inspect(chromium).then(() => inspect(webkit)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
