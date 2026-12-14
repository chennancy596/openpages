import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { collectSite } from "../scripts/collect-site.mjs";
import { journalFiles } from "./helpers/journal.mjs";

test("the downloadable site runs every journal module once and precaches exactly its own scripts", async t => {
  const root = await mkdtemp(join(tmpdir(), "openpages-build-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await collectSite(root);
  const read = path => readFile(join(root, path), "utf8");
  const html = await read("index.html");
  const bundle = await read("generated/journal.js");
  const modules = [...bundle.matchAll(/^\/\/ (assets\/journal\/[\w-]+\.js|app\.js)$/gm)].map(m => m[1]);
  assert.deepEqual(modules, [...journalFiles, "app.js"]);
  const context = { URL, self: { registration: { scope: "https://local.test/openpages/" }, addEventListener() {} } };
  const assets = Array.from(vm.runInNewContext(await read("service-worker.js") + "\nASSETS", context));
  const scripts = [...html.matchAll(/<script src="([^"]+)" defer>/g)].map(m => m[1]);
  assert.equal(scripts.length, 3);
  assert.deepEqual(assets.filter(path => path.includes(".js?")), scripts);
  for (const path of assets) {
    const file = path.split("?")[0];
    assert.ok((await stat(join(root, file.endsWith("/") ? file + "index.html" : file))).isFile(), path);
  }
});
