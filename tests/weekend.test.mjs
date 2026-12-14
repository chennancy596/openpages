import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const copyLink = source("assets/journal/sharing.js");
const ticket = source("assets/weekend/index.html");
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
  await vm.runInNewContext(copyLink + '\njournalSharing.copyProjectLink({currentTarget: {id:"cardSiteLink"}})', env);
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

function ticketPage() {
  const node = (value = "") => ({
    value, initial: value, textContent: "",
    addEventListener(type, fn) { this[type] = fn; },
    setAttribute(name, value) { this[name] = value; }
  });
  const fields = Object.fromEntries(Array.from(ticket.matchAll(/<input id="(\w+)"([^>]*)>/g),
    ([, id, attrs]) => [id, { id, ...node(attrs.match(/value="([^"]*)"/)?.[1]) }]));
  const choices = [node(), node(), node()];
  const form = {
    ...node(),
    reportValidity() { return true; },
    querySelectorAll(selector) { return selector === "input" ? Object.values(fields) : choices; }
  };
  class HTMLFormElement {
    reset() { for (const field of Object.values(fields)) field.value = field.initial; }
  }
  let imageDraws = 0;
  const ctx = new Proxy({
    measureText: () => ({ width: 60 }),
    drawImage() { imageDraws++; }
  }, { get: (target, property) => target[property] ?? (() => {}) });
  const nodes = { ...fields, trip: form, ticket: { ...node(), width: 1800, height: 1710, getContext: () => ctx } };
  for (const id of ["link", "save", "print", "reset", "reviewTicket", "msg"]) nodes[id] = node();
  nodes.reset.textContent = "恢复示例";
  const image = {};
  const env = {
    document: { getElementById: id => nodes[id] }, HTMLFormElement, navigator: {},
    Image: function () { return image; }, URL
  };
  vm.runInNewContext(ticket.match(/<script>([\s\S]*?)<\/script>/)[1], env);
  return { nodes, choices, image, imageDraws: () => imageDraws, env };
}

test("旅行票还原后可撤销，输入不重复绘制插画，编辑新内容后清空撤销记录", () => {
  const { nodes, choices, image, imageDraws } = ticketPage();
  image.naturalWidth = 1448;
  image.onload();
  choices[2].click();
  const before = imageDraws();
  nodes.date.value = "2026-12-14";
  nodes.line.value = "天还没亮就出发了";
  nodes.who.value = "小明";
  nodes.trip.input();
  assert.equal(imageDraws(), before);
  nodes.reset.click();
  assert.equal(nodes.who.value, "");
  assert.equal(choices[0]["aria-pressed"], "true");
  nodes.reset.click();
  assert.equal(nodes.date.value, "2026-12-14");
  assert.equal(nodes.who.value, "小明");
  assert.equal(choices[2]["aria-pressed"], "true");
  assert.match(nodes.ticket["aria-label"], /天还没亮就出发了/);
  nodes.reset.click();
  nodes.line.value = "另一张票";
  nodes.trip.input();
  assert.equal(nodes.reset.textContent, "恢复示例");
  nodes.reset.click();
  nodes.reset.click();
  assert.equal(nodes.line.value, "另一张票");
});

test("旅行票插画不可用仍能导出，编码失败可重试，同一时间只导出一次", async () => {
  const { nodes, image } = ticketPage();
  image.onerror();
  assert.equal(nodes.save.disabled, false);
  assert.equal(nodes.print.disabled, false);
  let done, count = 0;
  nodes.ticket.toBlob = callback => { count++; done = callback; };
  const saving = nodes.save.click();
  await nodes.save.click();
  assert.equal(count, 1);
  done(null);
  await saving;
  assert.match(nodes.msg.textContent, /未能保存/);
  assert.equal(nodes.save.disabled, false);
  nodes.trip.reportValidity = () => false;
  await nodes.save.click();
  assert.equal(count, 1);
});

test("旅行小记换行保留完整的组合字符", () => {
  const { env } = ticketPage();
  const memo = "123456789👩‍💻abcdefghijk";
  const lines = vm.runInNewContext('memoLines("' + memo + '")', env);
  assert.equal(lines.join(""), memo);
  assert.ok(lines.some(line => line.includes("👩‍💻")));
});
