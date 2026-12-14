// Only one outstanding browser callback per key. An obsolete callback is
// harmless even when the browser has already moved it onto the event queue.
const journalJobs = (() => {
  const pending = new Map();

  function cancel(key) {
    const job = pending.get(key);
    if (!job) return;
    pending.delete(key);
    job.stop(job.id);
  }

  function queue(key, kind, run, start, stop) {
    const current = pending.get(key);
    // Let bursts of work share the first frame or idle deadline, but use
    // the latest callback. Only a delay restarts its timer on each edit.
    if (kind !== "delay" && current?.kind === kind) {
      current.run = run;
      return;
    }
    cancel(key);
    const job = { kind, run, stop };
    pending.set(key, job);
    job.id = start(deadline => {
      if (pending.get(key) !== job) return;
      pending.delete(key);
      job.run(deadline);
    });
  }

  function delay(key, ms, run) {
    queue(key, "delay", run, callback => setTimeout(callback, ms), id => clearTimeout(id));
  }

  function frame(key, run) {
    queue(key, "frame", run, callback => requestAnimationFrame(callback), id => cancelAnimationFrame(id));
  }

  function idle(key, run, timeout, fallback = 16) {
    if (typeof requestIdleCallback === "function") {
      queue(key, "idle", run, callback => requestIdleCallback(callback, { timeout }), id => cancelIdleCallback(id));
    } else if (fallback > 0) {
      queue(key, "idle", run, callback => setTimeout(callback, fallback), id => clearTimeout(id));
    } else {
      cancel(key);
      run();
    }
  }

  return Object.freeze({ delay, frame, idle, cancel, has: key => pending.has(key) });
})();
