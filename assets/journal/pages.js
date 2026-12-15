function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function todayKey() {
  return toDateKey(new Date());
}

function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDate(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function currentEntry() {
  const key = state.selectedDate;
  if (!state.entries[key]) {
    state.entries[key] = createEntry(key);
  }
  normalizeEntry(state.entries[key], key);
  return state.entries[key];
}

function defaultMetrics() {
  return { energy: 3, stress: 2, sleep: 7 };
}

function createEntry(key, appearance = state) {
  return {
    title: defaultDayTitle(key),
    bookmarked: false,
    mode: "daily",
    // Retain this flag for compatibility with legacy backups.
    leftInk: false,
    // Handwriting laid over a week's or month's right page: strokes in units of the page's width.
    marks: { left: [], right: [] },
    mood: "",
    text: "",
    html: "",
    focus: "",
    // No example tasks: a new page starts empty and the input carries the suggestion instead.
    tasks: [],
    tags: [],
    fragments: [],
    bullets: [],
    drafts: {},
    photos: [],
    metrics: defaultMetrics(),
    stamp: "",
    pageStyle: appearance?.pageStyle || "dot",
    pagePalette: "shiro",
    pageAccent: "#667b72",
    pageIllustration: appearance?.pageIllustration || "botanical",
    habits: { water: false, sleep: false, move: false, read: false },
    week: {},
    modules: {},
    stickers: [],
    ink: "",
    strokes: [],
    versions: [],
  };
}

// Older journals and newly created spreads use the same schema. Allocate
// defaults only for incomplete records, never for every page on every read.
function fillPageDefaults(page, key) {
  let defaults;
  for (const field of PAGE_GROUP_FIELDS) {
    if (page[field] === undefined) page[field] = (defaults ??= createEntry(key))[field];
  }
  for (const field of ["tasks", "tags", "fragments", "bullets", "photos", "stickers", "versions"]) {
    if (!Array.isArray(page[field])) page[field] = [];
  }
  if (!isRecord(page.drafts)) page.drafts = {};
  if (!isRecord(page.modules)) page.modules = {};
  if (!isRecord(page.habits)) page.habits = (defaults ??= createEntry(key)).habits;
  if (!isRecord(page.metrics)) page.metrics = defaultMetrics();
  // A media reference stands in for strokes until it is loaded from IndexedDB.
  if (!Array.isArray(page.strokes) && !isMediaRef(page.strokes)) page.strokes = [];
}

// Early local books and exported files sometimes store only the spreads.
// Fill the missing live fields before defaults or a save can hide the active
// group's data. An explicitly empty live field is still an edit.
function restoreMissingPageFields(entry, group) {
  if (!group) return;
  for (const field of PAGE_GROUP_FIELDS) {
    if (!Object.hasOwn(entry, field) && Object.hasOwn(group, field)) entry[field] = clonePageValue(group[field]);
  }
}

function normalizeEntry(entry, key) {
  fillPageDefaults(entry, key);
  if (!entry.html && entry.text) entry.html = escapeHtml(entry.text).replace(/\n/g, "<br>");
  if (entry.mode === "bullet" && isLegacyBulletScaffold(entry.text || plainTextFromHtml(entry.html || ""))) {
    entry.text = "";
    entry.html = "";
  }
  ensurePageGroups(entry, key);
  const legacyTitle = shortDateLabel(key) + "手帐";
  [entry, ...entry.pageGroups].forEach((page) => {
    if (page.title === legacyTitle) page.title = defaultDayTitle(key);
    if (page.mode === "weekly" && /^\d+\/\d+ - \d+\/\d+ · 周计划$/.test(page.title || "")) page.title = defaultWeekTitle(key);
  });
  stripLegacyDateScaffold(entry);
  entry.pageGroups.forEach((group) => stripLegacyDateScaffold(group));
}

function stripLegacyDateScaffold(page) {
  if (!CALENDAR_PAGE_MODES.has(page.mode)) return;
  const text = (page.text || (page.html && plainTextFromHtml(page.html)) || "").trim();
  const generated = {
    monthly: "本月想记住：\n\n重要日期：\n\n暂不安排：",
    weekly: "本周主题：\n\n想留白的时间：\n\n周末回看：",
  };
  const legacyFocus = {
    monthly: "给这个月留一条清楚的主线",
    weekly: "安排节奏，不把每天塞满",
  };
  const oldTemplate = text === generated[page.mode] || page.focus === legacyFocus[page.mode];
  if (!oldTemplate) return;
  if (text === generated[page.mode]) {
    page.text = "";
    page.html = "";
  }
  if (legacyFocus[page.mode] && page.focus === legacyFocus[page.mode]) page.focus = "";
  if (page.mode === "monthly" && Array.isArray(page.tags)) page.tags = page.tags.filter((tag) => tag !== "月间");
  if (page.mode === "weekly" && Array.isArray(page.tags)) page.tags = page.tags.filter((tag) => tag !== "周计划");
}

function clonePageValue(value) {
  // Journal values are JSON data. Copy mutable containers only, leaving
  // immutable strings (including large photo data URLs) intact.
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(clonePageValue);
  const copy = { ...value };
  for (const key of Object.keys(copy)) copy[key] = clonePageValue(copy[key]);
  return copy;
}

// Compare snapshots without copying photos into a huge JSON string. An object
// can acquire a different key order when another window rehydrates its media.
function samePageValue(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length
    && keys.every(key => Object.hasOwn(right, key) && samePageValue(left[key], right[key]));
}

// A command changes one spread at a time. Keep the other groups as-is, and
// copy the selected fields before mutation so a failed write can be discarded.
function copyEntryForChange(entry, key) {
  normalizeEntry(entry, key);
  const next = { ...entry, pageGroups: entry.pageGroups.slice(), lastPageGroupByScope: { ...entry.lastPageGroupByScope } };
  syncPageGroup(next, key);
  return next;
}

// Legacy sample tasks are not actionable unless someone checked them.
// New tasks can legitimately use the exact wording of an old prompt.
function isUserTask(task) {
  return task.done || task.userCreated || task.migratedFrom || !DEFAULT_TASK_TEXTS.includes(task.text);
}

function isPendingTask(task) {
  return !task.done && isUserTask(task);
}

function pageScopeForMode(mode = "daily") {
  if (mode === "monthly") return "month";
  if (mode === "weekly") return "week";
  return "day";
}

function rememberPageGroup(entry, index = entry.activePageGroup || 0) {
  const group = entry.pageGroups?.[index];
  if (!group) return;
  if (!entry.lastPageGroupByScope || typeof entry.lastPageGroupByScope !== "object") {
    entry.lastPageGroupByScope = {};
  }
  entry.lastPageGroupByScope[pageScopeForMode(group.mode)] = group.id;
}

function findLastPageGroupIndex(entry, predicate) {
  for (let index = entry.pageGroups.length - 1; index >= 0; index -= 1) {
    if (predicate(entry.pageGroups[index], index)) return index;
  }
  return -1;
}

function findPageGroupForScale(entry, scale, key = state.selectedDate) {
  const scope = ["week", "month"].includes(scale) ? scale : "day";
  const inScope = group => pageScopeForMode(group.mode) === scope;
  const remembered = entry.lastPageGroupByScope?.[scope];
  let index = entry.pageGroups.findIndex(group => group.id === remembered && inScope(group));
  if (index < 0 && inScope(entry.pageGroups[entry.activePageGroup])) index = entry.activePageGroup;
  if (scope === "day" && (index < 0 || !hasUserContent(entry.pageGroups[index], key))) {
    const written = findLastPageGroupIndex(entry, group => inScope(group) && hasUserContent(group, key));
    if (written >= 0) return written;
  }
  return index >= 0 ? index : entry.pageGroups.findIndex(inScope);
}

// Search, statistics and calendar previews may read the live spread while
// it is being edited. Use capturePageGroup for anything that will be mutated.
function pageGroupsForRead(entry, key = state.selectedDate) {
  normalizeEntry(entry, key);
  const groups = entry.pageGroups.slice();
  const index = entry.activePageGroup;
  const { id, createdAt } = groups[index];
  const live = { id, createdAt };
  for (const field of PAGE_GROUP_FIELDS) live[field] = entry[field];
  groups[index] = live;
  return groups;
}

function capturePageGroup(entry, existing = {}) {
  const group = {
    id: existing.id || crypto.randomUUID(),
    createdAt: existing.createdAt || new Date().toISOString(),
  };
  PAGE_GROUP_FIELDS.forEach((field) => {
    group[field] = clonePageValue(entry[field]);
  });
  return group;
}

function ensurePageGroups(entry, key) {
  if (!Array.isArray(entry.pageGroups)) entry.pageGroups = [];
  if (!entry.pageGroups.every(isRecord)) entry.pageGroups = entry.pageGroups.filter(isRecord);
  if (!entry.pageGroups.length) entry.pageGroups.push(capturePageGroup(entry));
  for (const group of entry.pageGroups) {
    if (!group.id) group.id = crypto.randomUUID();
    if (!group.createdAt) group.createdAt = new Date().toISOString();
    fillPageDefaults(group, key);
  }
  const index = Number(entry.activePageGroup);
  entry.activePageGroup = Number.isInteger(index)
    ? Math.min(Math.max(index, 0), entry.pageGroups.length - 1)
    : 0;
  if (!entry.lastPageGroupByScope || typeof entry.lastPageGroupByScope !== "object") {
    entry.lastPageGroupByScope = {};
  }
  rememberPageGroup(entry, entry.activePageGroup);
}

function applyPageGroup(entry, group, key) {
  fillPageDefaults(group, key);
  for (const field of PAGE_GROUP_FIELDS) entry[field] = clonePageValue(group[field]);
  const index = entry.pageGroups?.findIndex((candidate) => candidate.id === group.id) ?? -1;
  if (index >= 0) rememberPageGroup(entry, index);
}

function syncPageGroup(entry, key) {
  if (!entry) return;
  ensurePageGroups(entry, key);
  const index = entry.activePageGroup || 0;
  entry.pageGroups[index] = capturePageGroup(entry, entry.pageGroups[index]);
}

function syncCurrentPageGroup() {
  const entry = state.entries?.[state.selectedDate];
  if (entry) syncPageGroup(entry, state.selectedDate);
}

function syncAllPageGroups() {
  Object.entries(state.entries || {}).forEach(([key, entry]) => {
    normalizeEntry(entry, key);
    syncPageGroup(entry, key);
  });
}

function pageHistoryKey() {
  const entry = currentEntry();
  return `${state.selectedDate}:${entry.pageGroups?.[entry.activePageGroup || 0]?.id || 0}`;
}

function plainTextFromHtml(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.textContent || "";
}

function isLegacyBulletScaffold(text) {
  const compact = (text || "")
    .replace(/\s+/g, " ")
    .replace(/・/g, " ")
    .trim();
  return /^Key\s+•\s*任务\s*○\s*事件\s*-\s*笔记\s*>\s*迁移\s*Daily Log\s*•\s*○\s*-\s*Collection$/i.test(compact);
}

const WEEKDAY_NAMES = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

// "10月21日", for messages; dates are never shown in their stored form (2026-10-21).
function shortDateLabel(key) {
  const date = parseDate(key);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function defaultDayTitle(key) {
  const date = parseDate(key);
  return `${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAY_NAMES[date.getDay()]}`;
}

// Titles the app generated for a day page: old ("10月16日手帐"), current ("10月16日 星期五"), or a continuation.
function isDefaultDayTitle(title) {
  return /^\d+月\d+日手帐$/.test(title || "")
    || /^\d+月\d+日 星期[一二三四五六日]$/.test(title || "")
    || /^\d+月\d+日 · 续页 \d+$/.test(title || "");
}

// One spelling for a week everywhere: "10月12日–18日", or "10月26日–11月1日" across months.
function weekRangeText(weekStartKey) {
  const start = parseDate(weekStartKey);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const endLabel = end.getMonth() === start.getMonth() ? `${end.getDate()}日` : `${end.getMonth() + 1}月${end.getDate()}日`;
  return `${start.getMonth() + 1}月${start.getDate()}日–${endLabel}`;
}

function defaultWeekTitle(weekStartKey) {
  return `${weekRangeText(weekStartKey)} · 周计划`;
}

function defaultPageTitle(key, mode) {
  if (mode === "weekly") return defaultWeekTitle(key);
  if (mode === "monthly") {
    const date = parseDate(key);
    return `${date.getFullYear()}年${date.getMonth() + 1}月 · 月计划`;
  }
  return defaultDayTitle(key);
}

function startOfWeek(date) {
  const result = new Date(date);
  const day = (date.getDay() + 6) % 7;
  result.setDate(date.getDate() - day);
  result.setHours(0, 0, 0, 0);
  return result;
}
