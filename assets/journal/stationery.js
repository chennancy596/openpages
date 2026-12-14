// ---- 精选系列 -------------------------------------------------------------------------------------
// The paid series live in packs.js. Their stickers are drawn as SVG images; a series is opened by a
// 兑换码 from 爱发电, checked here against the hashes in assets/pack-codes.json (the codes themselves
// are never published).

function packApi() {
  return window.OpenPagesPacks || null;
}

function packItem(type) {
  return packApi()?.items?.[type] || null;
}

function packInfo(id) {
  const api = packApi();
  if (!api) return null;
  return api.list.find((pack) => pack.id === id) || (id === "all" ? api.bundle : null);
}

function packDateLabel(key) {
  return String(key || todayKey()).replaceAll("-", ".");
}

const packImageCache = new Map();
function cachedSvgUrl(key, draw) {
  if (!packImageCache.has(key)) {
    if (packImageCache.size > 200) packImageCache.clear();
    packImageCache.set(key, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(draw())}`);
  }
  return packImageCache.get(key);
}

function svgImage(url, width, height) {
  const image = new Image(width, height);
  if (url) image.src = url;
  image.alt = "";
  image.draggable = false;
  image.decoding = "async";
  return image;
}

// Painted stickers take a few to some tens of milliseconds each to draw the first time, so the
// shelf's thumbnails are painted one by one while the browser is idle, never in a single long task.
const packPaintQueue = [];
function schedulePackPaint() {
  if (!packPaintQueue.length || journalJobs.has("pack-thumbnails")) return;
  journalJobs.idle("pack-thumbnails", deadline => {
    do {
      packPaintQueue.shift()?.();
    } while (packPaintQueue.length && (deadline?.timeRemaining?.() ?? 0) > 16);
    schedulePackPaint();
  }, 500);
}

function packImage(type, values, width, height, { lazy = false, priority = false } = {}) {
  const api = packApi();
  if (!api) return document.createTextNode("");
  const words = api.valuesFor(type, values || {});
  const key = `${type}|${JSON.stringify(words)}`;
  const draw = () => cachedSvgUrl(key, () => api.art(type, words));
  if (!lazy || packImageCache.has(key)) return svgImage(draw(), width, height);
  const image = svgImage("", width, height);
  image.classList.add("is-painting");
  const paint = () => {
    if (!image.isConnected) return;
    image.src = draw();
    image.classList.remove("is-painting");
  };
  if (priority) packPaintQueue.unshift(paint);
  else packPaintQueue.push(paint);
  schedulePackPaint();
  return image;
}

// The ribbon that goes with each cover, as a stationer would pair them: terracotta on olive, forest
// green on camel, ochre on blue-black, antique gold on burgundy, navy on natural. A custom cover
// gets a lighter tint of its own colour.
const THEME_RIBBONS = {
  olive: "#b06a5e",
  camel: "#4f6c58",
  blueblack: "#c09445",
  burgundy: "#bb9a5e",
  natural: "#3d4c66",
};
function themeRibbonColors() {
  const base = state.coverTheme === "custom"
    ? journalAppearance.mixHex(journalAppearance.normalizeHex(state.customCoverColor), "#ffffff", 0.38)
    : THEME_RIBBONS[state.coverTheme] || THEME_RIBBONS.olive;
  return { base, light: journalAppearance.mixHex(base, "#ffffff", 0.3), dark: journalAppearance.mixHex(base, "#000000", 0.28) };
}

function ribbonImage(style, charm, length) {
  const api = packApi();
  const height = length + (charm === "cut" ? 2 : 34);
  const colors = style === "theme" ? themeRibbonColors() : null;
  const key = `ribbon|${style}|${colors ? colors.base : ""}|${charm}|${length}`;
  return svgImage(cachedSvgUrl(key, () => api.ribbon(colors || style, charm, length)), 34, height);
}

// Rings through the gutter (or along a single page's binding edge), redrawn when the spread's
// height, its page layout or the choice changes.
function renderRings() {
  const spread = elements.journalSpread;
  const api = packApi();
  if (!spread || !api?.rings) return;
  let element = spread.querySelector(":scope > .ring-binding");
  const binding = state.binding || {};
  spread.classList.toggle("has-rings", binding.kind === "rings");
  if (binding.kind !== "rings") {
    element?.remove();
    return;
  }
  const height = spread.clientHeight;
  if (!height) return;
  const pages = [...spread.querySelectorAll(":scope > .paper-page")].filter((page) => getComputedStyle(page).display !== "none");
  const two = pages.length > 1;
  if (!element) {
    element = document.createElement("div");
    element.className = "ring-binding";
    element.setAttribute("aria-hidden", "true");
    spread.append(element);
  }
  const finish = binding.finish in api.ringFinishes ? binding.finish : "silver";
  const key = `${finish}|${two}|${height}`;
  element.classList.toggle("is-single", !two);
  if (element.dataset.key === key) return;
  element.dataset.key = key;
  element.replaceChildren(svgImage(cachedSvgUrl(`rings|${key}`, () => api.rings(height, two, finish)), two ? 72 : 38, height));
}

function readStoredPacks() {
  try {
    const list = JSON.parse(localStorage.getItem(PACKS_KEY) || "[]");
    return Array.isArray(list) ? list.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function syncUnlockedPacks(extra = []) {
  state.unlockedPacks = [...new Set([...(state.unlockedPacks || []), ...readStoredPacks(), ...extra])];
  if (!state.unlockedPacks.length) return;
  try {
    localStorage.setItem(PACKS_KEY, JSON.stringify(state.unlockedPacks));
  } catch {
    // The full journal and its backups also carry the collection.
  }
}

function isPackUnlocked(pack) {
  const list = state.unlockedPacks || [];
  return list.includes("all") || list.includes(pack);
}

function unlockPack(pack) {
  syncUnlockedPacks([pack]);
  persistState();
  renderPackShelf();
  renderRibbon();
}

let packCodeList = null;
async function loadPackCodes(refresh = false) {
  if (!refresh && packCodeList) return packCodeList;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch("./assets/pack-codes.json", {
      cache: refresh ? "no-store" : "no-cache", signal: controller.signal,
    });
    if (!response.ok) throw new Error(`pack codes ${response.status}`);
    const data = await response.json();
    if (!Object.values(PACK_CODE_PREFIXES).every(id => Array.isArray(data?.packs?.[id]))) throw new Error("Incomplete code list");
    packCodeList = data;
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// "washi 7k3m q9tx", "WASHI-7K3M-Q9TX" and "WASHI7K3MQ9TX" are the same code.
function canonicalPackCode(raw) {
  const compact = String(raw || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  const prefix = Object.keys(PACK_CODE_PREFIXES).find((candidate) => compact.startsWith(candidate) && compact.length === candidate.length + 8);
  if (!prefix) return null;
  const rest = compact.slice(prefix.length);
  return { pack: PACK_CODE_PREFIXES[prefix], code: `${prefix}-${rest.slice(0, 4)}-${rest.slice(4)}` };
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function redeemPackCode(raw) {
  const parsed = canonicalPackCode(raw);
  if (!parsed) return { ok: false, message: "兑换码的格式不对，应该像这样：WASHI-7K3M-Q9TX" };
  if (!globalThis.crypto?.subtle) return { ok: false, message: "这个地址暂时不能验证兑换码，请从 https 开头的地址打开开页" };
  try {
    const hash = (await sha256Hex(`openpages-pack:${parsed.code}`)).slice(0, 16);
    const matches = list => list.packs[parsed.pack].includes(hash);
    if (!matches(await loadPackCodes()) && !matches(await loadPackCodes(true))) {
      return { ok: false, message: "没有找到这个兑换码，请核对订单里的完整兑换码。" };
    }
  } catch {
    return { ok: false, message: "暂时无法更新兑换码列表，请联网后再试。已解锁的素材仍可使用。" };
  }
  unlockPack(parsed.pack);
  return { ok: true, pack: parsed.pack };
}

function renderPackShelf() {
  const shelf = document.getElementById("packShelf");
  const api = packApi();
  if (!shelf) return;
  if (!api) {
    shelf.hidden = true;
    return;
  }
  const intro = document.createElement("div");
  intro.className = "pack-shelf__intro";
  const complete = api.list.every(pack => isPackUnlocked(pack.id));
  intro.innerHTML = '<strong>精选系列</strong><button type="button" class="pack-shelf__code">输入兑换码</button>';
  intro.querySelector("button").addEventListener("click", () => openPackDialog("redeem"));
  const album = document.createElement("button");
  album.type = "button";
  album.className = "pack-album";
  album.append(samplePaper(newSample(), false));
  const caption = document.createElement("span");
  caption.textContent = complete ? "四套已集齐 · 翻开试贴页" : `四套合集 · ${api.bundle.price}　翻开试贴页 ›`;
  album.append(caption);
  album.addEventListener("click", () => openPackDialog("all"));
  const cards = api.list.map((pack) => {
    const owned = isPackUnlocked(pack.id);
    const card = document.createElement("article");
    card.className = `pack-card pack-card--${pack.id}`;
    card.classList.toggle("is-owned", owned);
    const head = document.createElement("header");
    head.className = "pack-card__head";
    const name = document.createElement("h4");
    name.textContent = pack.name;
    const badge = document.createElement("span");
    badge.className = "pack-card__badge";
    badge.textContent = owned ? "已拥有" : pack.price;
    const blurb = document.createElement("p");
    blurb.textContent = pack.blurb;
    head.append(name, badge);
    const grid = document.createElement("div");
    grid.className = "pack-card__items";
    if (pack.id === "ribbon") renderRibbonPicker(grid, owned);
    else {
      Object.entries(api.items).filter(([, item]) => item.pack === pack.id).forEach(([type, item]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "pack-sample";
        button.dataset.packItem = type;
        button.title = !owned ? `试贴 · ${item.label}` : item.fields.length ? `${item.label} · 可以改字` : item.label;
        button.setAttribute("aria-label", owned ? `贴上${item.label}` : `试贴${item.label}`);
        button.append(packImage(type, { date: packDateLabel(state.selectedDate) }, item.w, item.h, { lazy: true }));
        button.addEventListener("click", () => {
          if (!isPackUnlocked(pack.id)) {
            openPackDialog(pack.id, type);
            return;
          }
          journalStickers.addSticker(type);
          if (window.matchMedia("(max-width: 1100px)").matches) closeMobilePanel();
        });
        grid.append(button);
      });
    }
    card.append(head, blurb, grid);
    if (!owned) {
      const unlock = document.createElement("button");
      unlock.type = "button";
      unlock.className = "pack-card__unlock";
      unlock.textContent = "在样页上试贴";
      unlock.addEventListener("click", () => openPackDialog(pack.id));
      card.append(unlock);
    }
    return card;
  });
  shelf.replaceChildren(intro, album, ...cards);
}

function renderRibbonPicker(grid, owned) {
  const api = packApi();
  const choice = state.ribbon || {};
  const row = (label, buttons) => {
    const wrap = document.createElement("div");
    wrap.className = "ribbon-picker";
    const caption = document.createElement("span");
    caption.className = "ribbon-picker__label";
    caption.textContent = label;
    const list = document.createElement("div");
    list.className = "ribbon-picker__list";
    list.append(...buttons);
    wrap.append(caption, list);
    return wrap;
  };
  const option = ({ pressed, locked, label, image, onPick }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ribbon-option";
    button.setAttribute("aria-pressed", String(pressed));
    button.title = locked ? `试用 · ${label}` : label;
    button.setAttribute("aria-label", button.title);
    button.classList.toggle("is-preview", locked);
    if (image) button.append(image);
    else button.insertAdjacentHTML("beforeend", '<span class="ribbon-option__none" aria-hidden="true"></span>');
    button.addEventListener("click", () => {
      if (locked) {
        openPackDialog("ribbon", label);
        return;
      }
      onPick();
      persistState();
      renderRibbon();
      renderPackShelf();
    });
    return button;
  };
  const styles = [option({ pressed: choice.style === "none", locked: false, label: "不用书签带", image: null, onPick: () => { state.ribbon.style = "none"; } })]
    .concat(Object.entries(api.ribbonStyles).map(([id, style]) => option({
      pressed: choice.style === id,
      locked: !style.free && !owned,
      label: style.name,
      image: ribbonImage(id, "cut", 40),
      onPick: () => { state.ribbon.style = id; },
    })));
  const shown = choice.style in api.ribbonStyles ? choice.style : "mist";
  const charms = Object.entries(api.ribbonCharms).map(([id, charm]) => option({
    pressed: choice.charm === id,
    locked: !charm.free && !owned,
    label: charm.name,
    image: ribbonImage(shown, id, 10),
    onPick: () => {
      state.ribbon.charm = id;
      if (state.ribbon.style === "none") state.ribbon.style = "mist";
    },
  }));
  const binding = state.binding || {};
  const ringOption = (id, finish) => {
    const swatch = document.createElement("span");
    swatch.className = "ring-swatch";
    swatch.style.setProperty("--ring-light", finish.light);
    swatch.style.setProperty("--ring-mid", finish.mid);
    swatch.style.setProperty("--ring-dark", finish.dark);
    return option({
      pressed: binding.kind === "rings" && binding.finish === id,
      locked: !finish.free && !owned,
      label: finish.name,
      image: swatch,
      onPick: () => { state.binding = { kind: "rings", finish: id }; },
    });
  };
  const sewn = document.createElement("span");
  sewn.className = "sewn-swatch";
  const bindings = [option({ pressed: binding.kind !== "rings", locked: false, label: "缝线装订", image: sewn, onPick: () => { state.binding = { kind: "sewn", finish: binding.finish || "silver" }; } })]
    .concat(Object.entries(api.ringFinishes).map(([id, finish]) => ringOption(id, finish)));
  grid.append(row("丝带", styles), row("坠饰", charms), row("装订", bindings));
}

// The ribbon lies from the head of the gutter down the right page's inner margin (on a single page,
// along its binding edge), redrawn only when its length or choice changes.
function renderRibbon() {
  renderRings();
  const spread = elements.journalSpread;
  const api = packApi();
  if (!spread || !api) return;
  let marker = spread.querySelector(":scope > .ribbon-marker");
  const choice = state.ribbon || {};
  if (choice.style === "none") {
    marker?.remove();
    return;
  }
  const height = spread.clientHeight;
  if (!height) return;
  if (!marker) {
    marker = document.createElement("div");
    marker.className = "ribbon-marker";
    marker.setAttribute("aria-hidden", "true");
    spread.append(marker);
  }
  const style = choice.style in api.ribbonStyles ? choice.style : "mist";
  const charm = choice.charm in api.ribbonCharms ? choice.charm : "cut";
  const length = Math.round(Math.max(120, height - 18 - (charm === "cut" ? 34 : 64)));
  const key = `${style}|${style === "theme" ? themeRibbonColors().base : ""}|${charm}|${length}`;
  if (marker.dataset.key === key) return;
  marker.dataset.key = key;
  marker.replaceChildren(ribbonImage(style, charm, length));
}

// A disposable stationery sample. Its choices and coordinates never enter the journal.
function newSample() {
  return {
    washi: "washi-sakura", ticket: "ticket-train", flora: "flora-bouquet",
    style: "claret", charm: "leaf", rings: "", place: "", positions: {},
  };
}

function samplePaper(sample, interactive) {
  const paper = $("#samplePaper").content.firstElementChild.cloneNode(true);
  const api = packApi();
  const values = { date: "2026.12.12", from: "杭州", to: "苏州", place: sample.place || "苏州" };
  if (sample.rings) {
    const url = cachedSvgUrl(`sample-rings|${sample.rings}`, () => api.rings(310, false, sample.rings));
    paper.querySelector(".sample-rings").append(svgImage(url, 38, 310));
  }
  paper.querySelector(".sample-ribbon").append(ribbonImage(sample.style, sample.charm, 136));
  const add = (slot, type) => {
    const part = paper.querySelector(".sample-" + slot);
    const item = packItem(type);
    part.append(packImage(type, values, item.w, item.h, { lazy: !interactive }));
    if (!interactive) return;
    part.dataset.slot = slot;
    part.tabIndex = 0;
    part.setAttribute("role", "group");
    part.setAttribute("aria-label", item.label + "，可拖动或用方向键移动");
    const position = sample.positions[slot];
    if (position) {
      part.style.left = position.x + "%";
      part.style.top = position.y + "%";
    }
  };
  add("washi", sample.washi);
  add("flora", sample.flora);
  add("postmark", "ticket-postmark");
  if (sample.ticket !== "ticket-postmark") add("ticket", sample.ticket);
  paper.classList.toggle("is-postmark", sample.ticket === "ticket-postmark");
  return paper;
}

function packOffer(id) {
  const api = packApi();
  const pack = packInfo(id);
  const remaining = api.list.filter(item => !isPackUnlocked(item.id));
  const owned = id === "all" ? !remaining.length : isPackUnlocked(id);
  let detail = owned ? "已拥有" : pack.price;
  if (id === "all" && remaining.length && remaining.length < api.list.length) {
    const sum = remaining.reduce((total, item) => total + Number(item.price.slice(1)), 0);
    detail += ` · 已有 ${api.list.length - remaining.length} 套，余下单买共 ¥${sum}`;
  }
  const url = PACK_SHOP_URLS[id];
  const available = !owned && url && /^https:\/\/(?:www\.)?(?:afdian\.com|ifdian\.net)\/(?!a\/)[^?#]+/i.test(url);
  return { detail, href: available ? url : "", complete: !remaining.length, owned };
}

const SAMPLE_LABELS = { washi: "胶带", ribbon: "书签", ticket: "票据", flora: "花草" };
let trial = null;
let redeemTimer = null;

function showSamplePage() {
  $("#packDialogPreview").replaceChildren(samplePaper(trial.sample, true));
}

function sampleOptions(id) {
  const api = packApi();
  if (id === "ribbon") {
    return [["style", api.ribbonStyles], ["charm", api.ribbonCharms], ["rings", api.ringFinishes]]
      .flatMap(([key, items]) => Object.entries(items).filter(([, item]) => !item.free)
        .map(([value, item]) => ({ key, value, label: item.name })));
  }
  return Object.entries(api.items).filter(([, item]) => item.pack === id)
    .map(([value, item]) => ({ key: id, value, label: item.label }));
}

function renderTrial() {
  const { id, category, sample } = trial;
  const api = packApi();
  const pack = packInfo(id);
  const offer = packOffer(id);
  $("#packDialogTitle").textContent = pack.name;
  showSamplePage();
  const tabs = $("#sampleTabs");
  tabs.hidden = id !== "all";
  tabs.replaceChildren();
  if (id === "all") {
    for (const [key, label] of Object.entries(SAMPLE_LABELS)) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.textContent = label;
      tab.setAttribute("aria-pressed", String(key === category));
      tab.addEventListener("click", () => {
        trial.category = key;
        renderTrial();
        tabs.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      });
      tabs.append(tab);
    }
  }
  const choices = $("#sampleChoices");
  choices.dataset.category = category;
  choices.replaceChildren();
  for (const { key, value, label } of sampleOptions(category)) {
    const option = document.createElement("button");
    option.type = "button";
    option.title = label;
    option.dataset.key = key;
    option.setAttribute("aria-label", label);
    option.setAttribute("aria-pressed", String(sample[key] === value));
    if (key === "rings") {
      const swatch = document.createElement("span");
      swatch.className = "ring-swatch";
      for (const tone of ["light", "mid", "dark"]) swatch.style.setProperty("--ring-" + tone, api.ringFinishes[value][tone]);
      option.append(swatch);
    } else if (key === "style" || key === "charm") {
      option.append(key === "style" ? ribbonImage(value, "cut", 40) : ribbonImage("oat", value, 30));
    } else {
      const item = api.items[value];
      option.append(packImage(value, { date: "2026.12.12" }, item.w, item.h, { lazy: true, priority: true }));
    }
    option.addEventListener("click", () => {
      if (key === "rings" && sample[key] === value) sample[key] = "";
      else sample[key] = value;
      delete sample.positions[key];
      for (const other of choices.querySelectorAll(`[data-key="${key}"]`)) {
        other.setAttribute("aria-pressed", String(option === other && sample[key] === value));
      }
      showSamplePage();
    });
    choices.append(option);
  }
  $("#samplePlace").hidden = category !== "ticket";
  $("#samplePlace input").value = sample.place;
  const buy = $("#packDialogBuy");
  buy.hidden = !offer.href;
  if (offer.href) {
    buy.href = offer.href;
    buy.textContent = `在爱发电购买 · ${pack.price}`;
  } else buy.removeAttribute("href");
  const status = !offer.href && !offer.owned ? " · 暂未开售" : "";
  const contents = { washi: "八卷和纸胶带", ticket: "九款票据与邮戳", flora: "十二款花草与纸品", ribbon: "丝带、坠饰和活页环" };
  $("#packDialogBlurb").textContent = (contents[id] ? contents[id] + " · " : "") + offer.detail + status;
  const bundle = $("#packDialogBundle");
  bundle.hidden = id === "all" || offer.complete;
  bundle.textContent = `看四套合集 · ${api.bundle.price} ›`;
}

function openPackDialog(id, selected) {
  const dialog = $("#packDialog");
  if (!dialog || !packApi() || typeof dialog.showModal !== "function") return;
  clearTimeout(redeemTimer);
  const redeem = id === "redeem";
  dialog.dataset.pack = id;
  $("#sampleBook").hidden = redeem;
  $("#redeemSection").open = redeem;
  $("#packCodeInput").value = "";
  $("#packDialogMessage").textContent = "";
  $("#packRedeemButton").disabled = false;
  trial = { id, category: id === "all" ? "washi" : id, sample: newSample() };
  if (redeem) {
    $("#packDialogTitle").textContent = "兑换精选系列";
    $("#packDialogBuy").hidden = true;
    $("#packDialogBuy").removeAttribute("href");
  } else {
    const choice = selected && sampleOptions(id).find(item => item.value === selected || item.label === selected);
    if (choice) trial.sample[choice.key] = choice.value;
    renderTrial();
  }
  dialog.showModal();
  dialog.scrollTop = 0;
  if (redeem) $("#packCodeInput").focus();
}

function bindSampleBook(dialog) {
  const page = $("#packDialogPreview");
  const move = (part, x, y) => {
    const paper = part.parentElement;
    const w = paper.clientWidth, h = paper.clientHeight;
    const pos = {
      x: 100 * clamp(x, 0, w - part.offsetWidth) / w,
      y: 100 * clamp(y, 0, h - part.offsetHeight) / h,
    };
    trial.sample.positions[part.dataset.slot] = pos;
    part.style.left = pos.x + "%";
    part.style.top = pos.y + "%";
  };
  let drag = null;
  page.addEventListener("pointerdown", event => {
    const part = event.target.closest("[data-slot]");
    if (!part || !event.isPrimary || event.button !== 0) return;
    part.setPointerCapture(event.pointerId);
    drag = { part, dx: event.clientX - part.offsetLeft, dy: event.clientY - part.offsetTop };
  });
  page.addEventListener("pointermove", event => {
    if (drag?.part.hasPointerCapture(event.pointerId)) move(drag.part, event.clientX - drag.dx, event.clientY - drag.dy);
  });
  page.addEventListener("lostpointercapture", () => { drag = null; });
  page.addEventListener("keydown", event => {
    const part = event.target.closest("[data-slot]");
    if (!part || !event.key.startsWith("Arrow")) return;
    event.preventDefault();
    const dx = { ArrowLeft: -5, ArrowRight: 5 }[event.key] || 0;
    const dy = { ArrowUp: -5, ArrowDown: 5 }[event.key] || 0;
    move(part, part.offsetLeft + dx, part.offsetTop + dy);
  });
  $("#sampleReset").addEventListener("click", () => {
    trial.sample = newSample();
    renderTrial();
  });
  $("#samplePlace input").addEventListener("input", event => {
    trial.sample.place = event.target.value.trim();
    showSamplePage();
  });
  $("#samplePlace input").addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); event.target.blur(); }
  });
  $("#packDialogBundle").addEventListener("click", () => {
    if ($("#packRedeemButton").disabled) return;
    trial.id = "all";
    dialog.dataset.pack = "all";
    renderTrial();
    dialog.scrollTop = 0;
    $("#sampleTabs [aria-pressed=true]").focus({ preventScroll: true });
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    clearTimeout(redeemTimer);
    trial = null;
    page.replaceChildren();
    $("#samplePlace input").value = "";
    $("#packCodeInput").value = "";
  });
}

async function submitPackCode() {
  const input = $("#packCodeInput");
  const button = $("#packRedeemButton");
  const message = $("#packDialogMessage");
  if (button.disabled) return;
  if (!input.value.trim()) {
    message.textContent = "先把兑换码粘贴进来";
    message.dataset.tone = "error";
    input.focus();
    return;
  }
  const session = trial;
  button.disabled = true;
  message.textContent = "正在核对…";
  message.dataset.tone = "";
  const result = await redeemPackCode(input.value);
  if (session !== trial) return;
  button.disabled = result.ok;
  message.dataset.tone = result.ok ? "ok" : "error";
  message.textContent = result.ok ? `已解锁「${packInfo(result.pack).name}」` : result.message;
  if (result.ok) {
    $("#packDialogBuy").hidden = true;
    $("#packDialogBundle").hidden = true;
    redeemTimer = setTimeout(() => {
      if (session !== trial || !$("#packDialog").open) return;
      $("#packDialog").close();
      const card = result.pack === "all" ? $(".pack-album") : $(".pack-card--" + result.pack);
      card?.scrollIntoView({ block: "nearest" });
      (card?.querySelector("button") || card)?.focus({ preventScroll: true });
    }, 800);
  }
}

function bindPackEvents() {
  const packDialog = document.getElementById("packDialog");
  const editDialog = document.getElementById("stickerEditDialog");
  bindSampleBook(packDialog);
  document.getElementById("packRedeemButton")?.addEventListener("click", submitPackCode);
  document.getElementById("packCodeInput")?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    submitPackCode();
  });
  document.getElementById("stickerEditReset")?.addEventListener("click", journalStickers.resetStickerEditor);
  editDialog?.addEventListener("close", () => journalStickers.closeStickerEditor(editDialog.returnValue === "save"));
  // A tap on the dimmed backdrop closes either dialog, as on a phone sheet.
  [packDialog, editDialog].forEach((dialog) => dialog?.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close("cancel");
  }));
  if (typeof ResizeObserver === "function" && elements.journalSpread) {
    new ResizeObserver(() => renderRibbon()).observe(elements.journalSpread);
    // Anything above the editor that grows or shrinks (tags added, the prompt answered) re-snaps it.
    const watchAbove = new ResizeObserver(() => journalJobs.frame("editor-rules", snapEditorToRules));
    const editor = document.getElementById("journalEditor");
    const page = editor?.closest(".paper-page");
    if (page) [...page.children].forEach((child) => { if (!child.contains(editor)) watchAbove.observe(child); });
    watchAbove.observe(elements.journalSpread);
  }
  document.addEventListener("click", (event) => {
    if (event.target.closest?.("[data-calendar-scale]")) requestAnimationFrame(settleSpread);
  });
}
