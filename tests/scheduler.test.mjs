import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../assets/journal/scheduler.js", import.meta.url), "utf8");

function browser({ idle = true } = {}) {
  const pending = new Map();
  let id = 0;
  const schedule = (callback, options) => {
    pending.set(++id, { callback, options });
    return id;
  };
  const cancel = id => pending.delete(id);
  const jobs = vm.runInNewContext(source + "\njournalJobs", {
    setTimeout: schedule, clearTimeout: cancel,
    requestAnimationFrame: schedule, cancelAnimationFrame: cancel,
    requestIdleCallback: idle ? schedule : undefined, cancelIdleCallback: cancel,
  });
  function tick(...args) {
    const callbacks = [...pending.values()];
    pending.clear();
    for (const { callback } of callbacks) callback(...args);
  }
  return { jobs, pending, tick };
}

test("many requests share the original frame and idle deadline with fresh work", () => {
  const { jobs, pending, tick } = browser();
  const seen = [];
  for (let i = 0; i < 100; i++) {
    jobs.frame("paper", () => seen.push(i));
    jobs.idle("stats", () => seen.push(i), 400);
  }
  assert.deepEqual([...pending.keys()], [1, 2]);
  assert.equal(pending.get(2).options.timeout, 400);
  tick();
  assert.deepEqual(seen, [99, 99]);
  assert.equal(jobs.has("paper"), false);
});

test("replacing a pending save invalidates an idle callback already in the browser queue", () => {
  const { jobs, pending, tick } = browser();
  const seen = [];
  jobs.delay("save", 180, () => jobs.idle("save", () => seen.push("stale"), 800));
  tick();
  const late = pending.get(2).callback;
  jobs.delay("save", 180, () => seen.push("new"));
  late();
  assert.equal(jobs.has("save"), true);
  tick();
  assert.deepEqual(seen, ["new"]);
});

test("no idle API required, and one job can safely queue its next slice", () => {
  const { jobs, pending, tick } = browser({ idle: false });
  let count = 0;
  const paint = () => {
    count++;
    jobs.idle("paint", paint, 500);
  };
  jobs.idle("paint", paint, 500);
  jobs.idle("paint", paint, 500);
  tick();
  assert.equal(count, 1);
  assert.equal(pending.size, 1);
  jobs.cancel("paint");
  tick();
  assert.equal(count, 1);
  jobs.idle("save", () => count++, 800, 0);
  assert.equal(count, 2);
});
