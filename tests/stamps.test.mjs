import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const html = read("assets/stamps/index.html");

test("询价前展示试报价、公开范围和隐私提醒，页面不收集或自动提交内容", () => {
  assert.match(html, /¥199.*一店一场.*试报价/);
  assert.match(html, /虚构样张/);
  assert.match(html, /用户名和留言会公开/);
  assert.match(html, /询价不会下单或扣款/);
  assert.doesNotMatch(html, /<form|<input|mailto:|@gmail|localStorage|indexedDB|sessionStorage|fetch\(|sendBeacon|XMLHttpRequest|document.referrer|location.search/i);
  assert.match(read("index.html"), /href="\.\/assets\/stamps\/#journal"/);
  assert.match(read("assets/weekend/index.html"), /href="\.\.\/stamps\/#ticket"/);
});

test("三种样张可离线查看，GitHub 预填只带选中场景和已知入口", () => {
  let focused;
  const buttons = Array.from(html.matchAll(/data-scene="(\w+)" aria-pressed="(\w+)">([^<]+)/g),
    ([, scene, state, textContent]) => ({
      textContent, dataset: { scene }, pressed: state,
      focus() { focused = this; },
      addEventListener(name, fn) { this[name] = fn; },
      setAttribute(name, value) { this.pressed = value; }
    }));
  assert.equal(buttons.length, 3);
  const nodes = {
    "#sample": { src: html.match(/id="sample"\s+src="([^"]+)"/)[1] },
    "#story": { textContent: html.match(/id="story"[^>]*>([^<]+)</)[1] },
    "#ask": {},
    "#large": { href: html.match(/id="large"\s+href="([^"]+)"/)[1] },
    ".card": { href: html.match(/class="card"\s+href="([^"]+)"/)[1] }
  };
  const document = {
    querySelectorAll: () => buttons,
    querySelector: s => nodes[s] || buttons.find(b => b.pressed === "true")
  };
  const location = new URL("https://example.org/?entry=private#ticket");
  const window = { addEventListener(name, fn) { this[name] = fn; } };
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], { document, location, URL, window });
  for (const [key, source] of [["ticket","旅行纪念票"],["journal","电子手帐"],["repo","项目说明"],["private","直接访问"]]) {
    location.hash = key;
    window.hashchange();
    assert.ok(new URL(nodes["#ask"].href).searchParams.get("body").includes(source));
    for (const button of buttons) {
      button.click();
      const image = button.dataset.scene + ".jpg";
      assert.ok(read("service-worker.js").includes("./assets/stamps/" + image));
      assert.equal(nodes["#sample"].src, image);
      assert.equal(nodes["#large"].href, image);
      assert.equal(nodes[".card"].href, image);
      assert.equal(buttons.filter(b => b.pressed === "true").length, 1);
      const url = new URL(nodes["#ask"].href);
      assert.equal(url.origin + url.pathname, "https://github.com/chennancy596/openpages/issues/new");
      assert.equal(url.searchParams.get("title"), "集章卡询价 · " + button.textContent);
      assert.ok(url.searchParams.get("body").includes(button.textContent + " · 入口　" + source));
      assert.doesNotMatch(url.href, /private/);
    }
  }
  // Keyboard navigation changes the image, focus and public draft together.
  function press(index, key, target) {
    let handled = false;
    buttons[index].keydown({ key, currentTarget: buttons[index], preventDefault() { handled = true; } });
    assert.ok(handled);
    assert.equal(focused, buttons[target]);
    assert.equal(focused.pressed, "true");
    assert.equal(nodes["#sample"].src, focused.dataset.scene + ".jpg");
    assert.equal(new URL(nodes["#ask"].href).searchParams.get("title"), "集章卡询价 · " + focused.textContent);
  }
  press(2, "ArrowRight", 0);
  press(0, "ArrowLeft", 2);
  press(2, "Home", 0);
  press(0, "End", 2);
  buttons[2].keydown({ key: "ArrowLeft", currentTarget: buttons[2], altKey: true });
  assert.equal(focused, buttons[2]);
});
