import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const context = vm.createContext({
  clamp: (n, low, high) => Math.min(Math.max(n, low), high),
  elements: {
    stickerLayer: { clientWidth: 844, clientHeight: 292 },
    journalSpread: { dataset: { mobilePage: "write" }, querySelector: () => null },
  },
});
vm.runInContext(source.slice(source.indexOf("function stickerFootprint("), source.indexOf("function updateStickerTools(")), context);
const { stickerFootprint, stickerSpot, positionSticker } = context;

test("repeated taps place pictures separately, clear of the date and page controls", () => {
  for (const [width, height, count] of [[92, 72, 4], [160, 186, 2]]) {
    const occupied = [
      { left: 0, right: 390, top: 0, bottom: 210, control: true },
      { left: 0, right: 390, top: 680, bottom: 753, control: true },
    ];
    for (let i = 0; i < count; i++) {
      const box = stickerFootprint(width, height, { rotate: i % 2 ? -4 : 4 }, 390, 753);
      const spot = stickerSpot(390, 753, box, occupied, 753 * 0.55);
      assert.equal(spot.overlap, 0);
      assert.equal(spot.covered, 0);
      occupied.push({ left: spot.x - box.w / 2, right: spot.x + box.w / 2,
        top: spot.y - box.h / 2, bottom: spot.y + box.h / 2 });
    }
  }
});

test("a rotated, enlarged photo stays on short paper and recovers its preferred portrait size", () => {
  for (let rotate = -3; rotate < 360; rotate += 15) {
    const photo = { rotate, scale: 1.8 };
    for (const [width, height] of [[844, 292], [568, 229], [320, 477]]) {
      const box = stickerFootprint(160, 186, photo, width, height);
      assert.ok(box.w <= width - 12 + 1e-6 && box.h <= height - 12 + 1e-6);
    }
    assert.equal(stickerFootprint(160, 186, photo, 834, 1100).scale, 1.8);
    assert.equal(photo.scale, 1.8);
  }
});

test("an explicit drop uses the requested position and a drag to the edge respects the rotated footprint", () => {
  const button = { dataset: {}, style: {}, offsetWidth: 160, offsetHeight: 186 };
  const photo = { x: 40, y: 32, rotate: 0 };
  positionSticker(button, photo);
  assert.equal(parseFloat(button.style.left), 40);
  assert.equal(parseFloat(button.style.top), 32);
  Object.assign(photo, { x: -100, y: 500, scale: 1.8, rotate: 45 });
  positionSticker(button, photo, true);
  const box = stickerFootprint(160, 186, photo, 844, 292);
  assert.ok(parseFloat(button.style.left) + 80 - box.w / 2 >= 5.99);
  assert.ok(parseFloat(button.style.top) + 93 + box.h / 2 <= 286.01);
});
