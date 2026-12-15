// A local budget, not a guarantee for other devices. Use fresh test contexts
// and a separate key. The benchmark never touches the notebook in a real profile.
const assert = require("node:assert/strict");
const { chromium, webkit } = require("playwright");
const { journalBrowser } = require("./journal-browser.cjs");

async function measure({ days, chars, mixed, paired }) {
  const entries = {};
  const strokes = Array.from({ length: 6 }, (_, j) => ({
    p: Array.from({ length: 200 }, (_, i) => [i / 200, j / 10, 0.5]),
  }));
  const media = "data:image/png;base64," + "A".repeat(64000);
  for (let i = 0; i < days; i++) {
    const date = new Date(2026, 11, 15 - i);
    const key = toDateKey(date);
    const entry = createEntry(key);
    entry.text = "晴".repeat(chars);
    entry.html = "<p>" + entry.text + "</p>";
    if (mixed && i % 15 === 0) {
      entry.photos = [{ src: media + i }];
      entry.marks.right = strokes;
    }
    syncPageGroup(entry, key);
    entries[key] = entry;
  }
  const snapshot = { ...state, entries };
  const initial = serializeStateForStorage(snapshot);
  if (mixed && !initial.pending.size) throw new Error("media not detected");
  // First commit includes asynchronous IndexedDB writes. Subsequent timings
  // represent another text edit after the media has already been stored.
  if (initial.pending.size) await storeMediaBatch(initial.pending);
  recordMediaCommit(initial.refs);
  const samples = [];
  // Control for per-process speed differences. A synthetic reference forces
  // the full replacer on this exact input, in the same tab and clock domain.
  function fullCodec() {
    storedMediaRefs.add("benchmark-control");
    try {
      const start = performance.now();
      const data = serializeStateForStorage(snapshot);
      return { json: data.json, ms: performance.now() - start };
    } finally {
      storedMediaRefs.delete("benchmark-control");
    }
  }
  for (let run = 0; run < 23; run++) {
    await new Promise(resolve => setTimeout(resolve, 0));
    snapshot.lastSavedAt = String(run);
    let control = paired && run % 2 ? fullCodec() : null;
    const t = performance.now();
    const data = serializeStateForStorage(snapshot);
    const encoded = performance.now();
    localStorage.setItem("benchmark-only", data.json);
    const end = performance.now();
    if (data.pending.size) throw new Error("old media was copied");
    if (paired) {
      control ??= fullCodec();
      if (control.json !== data.json) throw new Error("codec produced different journal bytes");
    }
    if (run >= 2) samples.push({ encode: encoded - t, sync: end - t, control: control?.ms });
  }
  const raw = localStorage.getItem("benchmark-only");
  const actual = JSON.parse(raw);
  const refs = collectMediaRefs(actual);
  const missing = await resolveMediaInto(actual, refs);
  if (!missing || missing.size || JSON.stringify(snapshot) !== JSON.stringify(actual)) throw new Error("round trip mismatch");
  const stats = key => {
    const values = samples.map(sample => sample[key]).sort((a,b) => a-b);
    return [10,19,20].map(i => Number(values[i].toFixed(2)));
  };
  return { units: raw.length, refs: refs.size, encode: stats("encode"), sync: stats("sync"), control: paired ? stats("control") : undefined };
}

(async () => {
  let worst = 0;
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const { page, errors } = await journalBrowser(browser);
      for (const [days, chars, mixed = false] of [[1,200], [90,200], [365,200], [730,200], [90,3500], [365,200,true]]) {
        const result = await page.evaluate(measure, { days, chars, mixed, paired: process.argv.includes("--paired") });
        console.log(JSON.stringify({ engine:engine.name(), days, chars, mixed, ...result }));
        worst = Math.max(worst, result.sync[1]);
      }
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  }
  assert.ok(worst < 50, "p95 of synchronous serialization + setItem exceeded the 50 ms budget");
})().catch(error => { console.error(error); process.exitCode = 1; });
