import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const ink = source.slice(source.indexOf("function markPoint("), source.indexOf("function drawMark("));
const context = vm.createContext({
  clamp: (n, min, max) => Math.max(min, Math.min(max, n)),
  renderMarks() {},
  marksFor: (entry, side) => entry.marks[side],
});
vm.runInContext(ink, context);
const { markFrame, markScale, markPoint } = context;
const portrait = [609, 986, 986];
const landscape = [450, 549, 549];
const split = [507, 749, 853];

test("a stroke at the bottom fits either orientation and returns to the original coordinates", () => {
  const stroke = { aspect: 986 / 609, p: [[0.1724, 1.4992], [0.532, 1.532]] };
  const saved = JSON.stringify(stroke);
  for (const size of [portrait, landscape, split, [459, 560, 560], portrait]) {
    const scale = markScale(stroke, markFrame([stroke], ...size));
    if (size === portrait) assert.equal(scale, 1);
    for (const [x, y] of stroke.p) {
      assert.ok(y * scale * size[0] < size[1]);
      assert.ok(Math.abs((x - 0.5) * scale) <= 0.5);
    }
  }
  assert.equal(JSON.stringify(stroke), saved);
});

test("legacy points use a shared fit and writing in landscape leaves them untouched", () => {
  const old = [{ p: [[0.3, 0.4]] }, { p: [[0.2, 1.53]] }];
  const saved = JSON.stringify(old);
  const fresh = { aspect: 549 / 450, p: [[0.95, 1.2]] };
  const marks = [...old, fresh];
  const frame = markFrame(marks, ...landscape);
  assert.equal(markScale(fresh, frame), 1);
  assert.equal(markScale(old[0], frame), markScale(old[1], frame));
  assert.ok(markScale(old[1], frame) * 450 * 1.53 < 549);
  for (const stroke of old) assert.equal(markScale(stroke, markFrame(marks, ...portrait)), 1);
  assert.equal(JSON.stringify(old), saved);
});

test("eraser hit tests follow the visible centre offset and keep the other side intact", () => {
  const ink = { aspect: 986 / 609, p: [[0.25, 1.5]] };
  const model = { marks: { left: [ink], right: [ink] } };
  const canvas = {
    dataset: { side: "left" }, parentElement: { clientWidth: 450, clientHeight: 549 },
    clientHeight: 549, getBoundingClientRect: () => ({ left: 0, top: 0, width: 450, height: 549 }),
  };
  context.currentEntry = () => model;
  context.markStroke = { removed: 0 };
  const scale = 549 / ink.aspect;
  context.eraseAt({ clientX: 0.25 * 450, clientY: 1.5 * scale }, canvas);
  assert.equal(model.marks.left.length, 1);
  context.eraseAt({ clientX: 225 - 0.25 * scale, clientY: 1.5 * scale }, canvas);
  assert.equal(model.marks.left.length, 0);
  assert.equal(model.marks.right.length, 1);
});

test("captured touches stay within the sheet, including its scrolled region", () => {
  const canvas = { getBoundingClientRect: () => ({ left: 22, top: -80, width: 500, height: 850 }) };
  const p = markPoint({ clientX: -8, clientY: 900 }, canvas);
  assert.deepEqual([...p], [0, 1.7, 0.5]);
  const stroke = { aspect: 1.4, p: [p] };
  assert.equal(markScale(stroke, markFrame([stroke], 500, 700, 850)), 1);
  assert.ok(markScale(stroke, markFrame([stroke], ...landscape)) * 1.7 <= 549 / 450);
});

test("distinct lines below the fold keep their spacing on a shorter paper", () => {
  const lines = [1.6, 1.9, 2.1].map(y => ({ aspect: 1.3, p: [[0.25, y]] }));
  const smaller = markFrame(lines, ...landscape);
  const original = markFrame(lines, 500, 650, 1100);
  const scales = lines.map(line => markScale(line, smaller));
  assert.equal(new Set(scales).size, 1);
  assert.ok(scales[2] * 2.1 * 450 < 549);
  for (const line of lines) assert.equal(markScale(line, original), 1);
});
