import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, webcrypto } from "node:crypto";
import vm from "node:vm";

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const source = read("app.js");
function journal(fetch) {
  const store = new Map();
  const ctx = vm.createContext({
    window: {}, crypto: webcrypto, TextEncoder, AbortController, fetch, setTimeout, clearTimeout,
    document: { querySelector: () => null, querySelectorAll: () => [] },
    localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, val) => store.set(key, val) },
  });
  const run = code => vm.runInContext(code, ctx);
  run(read("packs.js"));
  run(source.slice(0, source.lastIndexOf("\nstartApp();")));
  run("persistState = renderPackShelf = renderRibbon = () => {};");
  return run;
}

test("a missing shop URL never redirects a visitor to a monthly support page", () => {
  const run = journal();
  for (const id of ["all", "washi", "ribbon", "ticket", "flora"]) {
    run(`PACK_SHOP_URLS.${id} = ""`);
    assert.equal(run(`packOffer("${id}").href`), "");
    run(`PACK_SHOP_URLS.${id} = SUPPORT_URL + "?from=app"`);
    assert.equal(run(`packOffer("${id}").href`), "");
  }
});

test("a partial collection shows the remaining total and a complete one hides checkout", () => {
  const run = journal();
  const url = "https://afdian.com/item/test";
  run(`PACK_SHOP_URLS.all = "${url}"; syncUnlockedPacks(["ticket", "washi"])`);
  assert.equal(run('packOffer("all").href'), url);
  assert.match(run('packOffer("all").detail'), /余下单买共 ¥6/);
  run('syncUnlockedPacks(["ribbon", "flora"])');
  assert.equal(run('packOffer("all").href'), "");
  assert.equal(run('packOffer("all").complete'), true);
});

test("restoring an older journal preserves device and backup purchases", () => {
  const run = journal();
  run('syncUnlockedPacks(["ticket"]); state.unlockedPacks = ["flora"]; syncUnlockedPacks()');
  assert.equal(run('isPackUnlocked("ticket") && isPackUnlocked("flora")'), true);
  run("state.unlockedPacks = []; syncUnlockedPacks()");
  assert.equal(run('isPackUnlocked("ticket") && isPackUnlocked("flora")'), true);
});

const code = "FLORA-TEST-TEST";
const hash = createHash("sha256").update("openpages-pack:" + code).digest("hex").slice(0, 16);
const codes = flora => Response.json({ packs: { washi: [], ticket: [], ribbon: [], all: [], flora } });

test("a stale list is retried once without sending the code, then reused in memory", async () => {
  const modes = [];
  const run = journal(async (url, options) => {
    assert.equal(url, "./assets/pack-codes.json");
    modes.push(options.cache);
    return codes(options.cache === "no-store" ? [hash] : []);
  });
  for (let i = 0; i < 2; i++) assert.equal((await run(`redeemPackCode("${code}")`)).ok, true);
  assert.deepEqual(modes, ["no-cache", "no-store"]);
});

test("offline misses explain how to retry and leave valid cached codes usable", async () => {
  const run = journal(async (url, options) => {
    if (options.cache === "no-store") throw Error("offline");
    return codes([hash]);
  });
  assert.match((await run('redeemPackCode("FLORA-ABCD-ABCD")')).message, /联网/);
  assert.equal((await run(`redeemPackCode("${code}")`)).ok, true);
});

test("sample changes do not mutate a second sample or the journal", () => {
  const run = journal();
  const before = run("JSON.stringify(state)");
  run('const sample = newSample(); sample.positions.flora = {x: 10, y: 24}; sample.place = "杭州";');
  assert.equal(run("newSample().positions.flora"), undefined);
  assert.equal(run("JSON.stringify(state)"), before);
});
