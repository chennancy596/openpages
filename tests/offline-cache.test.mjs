import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import vm from "node:vm";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const source = read("service-worker.js");
const scope = "https://local.test/openpages/";
const url = path => new URL(path, scope).href;
const offline = async () => { throw new Error("offline"); };

function worker({ cache = {}, storage = {}, fetch = offline } = {}) {
  const listeners = {};
  const log = [];
  const context = vm.createContext({
    fetch, URL, Request, Response,
    caches: {
      open: async () => cache,
      match: async () => undefined,
      keys: async () => [],
      delete: async key => log.push(key),
      ...storage,
    },
    self: {
      registration: { scope },
      addEventListener(type, callback) { listeners[type] = callback; },
      skipWaiting() { log.push("skip"); },
      clients: { claim() { log.push("claim"); } },
    },
  });
  vm.runInContext(source, context);
  const run = code => vm.runInContext(code, context);
  return {
    assets: Array.from(run("ASSETS")),
    name: run("CACHE_NAME"),
    log,
    lifecycle(type) {
      let task;
      listeners[type]({ waitUntil(promise) { task = promise; } });
      return task;
    },
    request(path, options = {}) {
      const request = { url: url(path), method: "GET", headers: new Headers(), ...options };
      let response;
      listeners.fetch({ request, respondWith(promise) { response = promise; } });
      return response;
    },
  };
}

test("precache includes every deployed entry in order, all paper designs and only existing files", () => {
  const { assets } = worker();
  const entries = [...read("index.html").matchAll(/(?:src|href)="(\.\/[^"]+\.(?:css|js)(?:\?[^"]+)?)"/g)];
  assert.deepEqual(assets.filter(path => /\.(css|js)(\?|$)/.test(path)), entries.map(match => match[1]));
  for (const [, path] of read("app.css").matchAll(/url\(["']?(\.\/assets\/[^"')]+)["']?\)/g)) {
    assert.ok(assets.includes(path), path);
  }
  assert.equal(new Set(assets).size, assets.length);
  for (const path of assets) {
    const file = path.endsWith("/") ? path + "index.html" : path;
    assert.ok(statSync(new URL(`../${file}`, import.meta.url)).isFile(), path);
  }
});

test("the whole release is installed in one fresh batch before activation", async () => {
  let batch;
  const app = worker({ cache: {
    async addAll(requests) {
      assert.deepEqual(app.log, []);
      assert.ok(requests.every(request => request.cache === "reload"));
      batch = Array.from(requests, request => request.url);
    },
    match: async key => new Response(key === scope ? read("index.html") : "code"),
  } });
  await app.lifecycle("install");
  assert.deepEqual(batch, app.assets.map(url));
  assert.deepEqual(app.log, ["skip"]);
});

test("an incomplete download or stale HTML leaves the active release in charge", async () => {
  for (const addAll of [offline, async () => {}]) {
    const app = worker({ cache: { addAll, match: async () => new Response("old index") } });
    await assert.rejects(app.lifecycle("install"), /offline|releases differ/);
    assert.deepEqual(app.log, []);
  }
});

test("a static host's HTML fallback cannot replace a script even with status 200", async () => {
  const app = worker({ cache: {
    async addAll() {},
    match: async key => new Response(read("index.html"), {
      headers: { "Content-Type": key.includes("editor.js") ? "text/html" : "text/javascript" },
    }),
  } });
  await assert.rejects(app.lifecycle("install"), /Missing OpenPages asset: .*editor\.js/);
  assert.deepEqual(app.log, []);
});

test("cleanup only removes previous versions belonging to this scope", async () => {
  const name = worker().name;
  const old = name.replace(/:[^:]+$/, ":old");
  const legacy = "openpages-v173-stamps";
  for (const ownsLegacy of [true, false]) {
    const app = worker({ storage: {
      keys: async () => [name, old, legacy, old.replace("/openpages/", "/other/"), "unrelated"],
      match: async (key, options) => key === scope && options.cacheName === legacy && ownsLegacy,
    } });
    await app.lifecycle("activate");
    assert.deepEqual(app.log, ownsLegacy ? [old, legacy, "claim"] : [old, "claim"]);
  }
});

test("offline documents and versioned scripts stay within their release", async () => {
  const app = worker({ storage: {
    match: async (key, options) => new Response(options?.cacheName === app.name ? key : "old"),
  } });
  for (const asset of app.assets) {
    assert.equal(await (await app.request(asset)).text(), url(asset));
  }
  for (const folder of ["./", "./assets/weekend/", "./assets/stamps/"]) {
    const response = await app.request(folder + "index.html?ref=journal#ticket", { mode: "navigate" });
    assert.equal(await response.text(), url(folder));
  }
});

test("foreign origins, sibling sites, unknown versions and partial requests bypass the worker", () => {
  const app = worker();
  for (const path of ["https://other.test/openpages/assets/pack-codes.json", "../assets/icon.png", "app.js?v=old", "missing.js"]) {
    assert.equal(app.request(path, { cache: "no-store" }), undefined);
  }
  assert.equal(app.request("./", { method: "POST" }), undefined);
  assert.equal(app.request("./assets/icon.png", { headers: new Headers({ range: "bytes=0-10" }) }), undefined);
});

test("a missing cached script never receives HTML, even offline", async () => {
  const app = worker({ storage: { match: async key => key === scope && new Response("journal") } });
  const script = app.assets.find(path => path.startsWith("./app.js"));
  assert.equal((await app.request(script)).type, "error");
  assert.equal(await (await app.request("./", { mode: "navigate" })).text(), "journal");
});

test("storage failures preserve online responses and HTTP errors never replace cached resources", async () => {
  let writes = 0;
  for (const status of [200, 503]) {
    const app = worker({
      storage: { match: offline },
      cache: { put: async () => { writes++; } },
      fetch: async () => new Response("network", { status }),
    });
    const response = await app.request("./");
    assert.equal(response.status, status);
    assert.equal(await response.text(), "network");
  }
  assert.equal(writes, 0);
});

test("a code retry requires a fresh response and only caches complete lists, even under quota pressure", async () => {
  const path = "./assets/pack-codes.json";
  const retry = { cache: "no-store" };
  const storage = { match: async () => new Response("old") };
  const offlineApp = worker({ storage });
  assert.equal(await (await offlineApp.request(path)).text(), "old");
  assert.equal((await offlineApp.request(path, retry)).type, "error");
  let writes = 0;
  const packs = { washi: [], ribbon: [], ticket: [], flora: [], all: [] };
  for (const data of [{ packs: {} }, { packs }]) {
    const app = worker({
      storage,
      fetch: async (_, options) => options.cache === "no-store" && Response.json(data),
      cache: { async put() { writes++; throw new Error("quota"); } },
    });
    assert.deepEqual(await (await app.request(path, retry)).json(), data);
    assert.equal(writes, data.packs === packs ? 1 : 0);
  }
});
