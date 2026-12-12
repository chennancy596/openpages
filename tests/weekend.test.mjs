import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const app = source("app.js");
const ticket = source("assets/weekend/index.html");
const copyLink = app.slice(app.indexOf("async function copyProjectLink("), app.indexOf("async function installApp("));
const site = "https://chennancy596.github.io/openpages/";

async function simulateCopy(writeText) {
  const status = { hidden: true };
  const env = {
    window: { location: new URL(site + "?book=private#secret") },
    navigator: { clipboard: { writeText } },
    document: {
      createElement() { return { style: {}, select() {}, remove() {} }; },
      execCommand() { return false; }
    },
    $: id => id === "#shareDialog" ? { append() {} } : status
  };
  await vm.runInNewContext(copyLink + '\ncopyProjectLink({currentTarget: {id:"cardSiteLink"}})', env);
  return status;
}

test("分享手帐网址时去掉参数和片段", async () => {
  let url;
  const status = await simulateCopy(value => { url = value; });
  assert.equal(url, site);
  assert.equal(status.hidden, false);
  assert.match(status.textContent, /已复制/);
});

test("拒绝剪贴板权限时显示手动复制的公开网址", async () => {
  const status = await simulateCopy(() => { throw new Error("denied"); });
  assert.equal(status.hidden, false);
  assert.equal(status.textContent, "请手动复制 " + site);
});

test("旅行票的分享地址固定，页面不写入手帐或联网提交行程", () => {
  assert.ok(ticket.includes('<link rel="canonical" href="' + site + 'assets/weekend/">'));
  assert.match(ticket, /querySelector\('link\[rel=canonical\]'\).href/);
  assert.doesNotMatch(ticket, /localStorage|indexedDB|sessionStorage|fetch\(|sendBeacon|XMLHttpRequest/);
  assert.doesNotMatch(ticket, /\$\('trip'\)\.reset\(\)/, "同名重置按钮可能覆盖 form.reset");
  assert.match(ticket, /<canvas id="ticket" width="1800" height="1710"/);
  assert.match(source("service-worker.js"), /"\.\/assets\/weekend\/"/);
  assert.ok(source("assets/weekend/journey.svg").startsWith("<svg"));
});
