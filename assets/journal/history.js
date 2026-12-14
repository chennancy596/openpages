// Page history: an automatic copy is kept before a page is edited (at most every 30 minutes),
// plus copies saved by hand. Restoring first keeps the current content, so it can be undone.
// A restore changes page content, not the user's current bookmark, unfinished
// inputs, or the history list. Older copies may not contain the paper or ink.
const VERSION_FIELDS = PAGE_GROUP_FIELDS.filter(field => !["bookmarked", "drafts", "versions"].includes(field));
const AUTO_VERSION_GAP_MS = 30 * 60_000;
const AUTO_VERSION_LIMIT = 6;
const AUTO_VERSION_DAYS = 30;
const MANUAL_VERSION_LIMIT = 12;
const autoVersionTimes = new Map();

function versionData(source) {
  return Object.fromEntries(VERSION_FIELDS
    .filter(field => Object.hasOwn(source, field))
    .map(field => [field, clonePageValue(source[field])]));
}

function pruneVersions(versions) {
  const cutoff = Date.now() - AUTO_VERSION_DAYS * 86_400_000;
  const auto = versions.filter((version) => version.kind === "auto" && Date.parse(version.savedAt) >= cutoff);
  const kept = versions.filter((version) => version.kind !== "auto");
  const keepIds = new Set([
    ...auto.slice(-AUTO_VERSION_LIMIT),
    ...kept.slice(-MANUAL_VERSION_LIMIT),
  ].map((version) => version.id));
  return versions.filter((version) => keepIds.has(version.id));
}

function addEntryVersion(entry, data, kind) {
  const previous = entry.versions.at(-1);
  if (previous && JSON.stringify(previous.data) === JSON.stringify(data)) {
    // A deliberate save or pre-restore copy must survive the 30-day auto expiry.
    if (previous.kind !== "auto" || kind === "auto") return false;
    entry.versions.pop();
  }
  entry.versions = pruneVersions([...entry.versions, { id: crypto.randomUUID(), savedAt: new Date().toISOString(), kind, data }]);
  return true;
}

// Called before an edit is copied into the page group, so the group still holds the earlier content.
function autoSaveVersionBeforeEdit() {
  const key = state.selectedDate;
  const entry = state.entries?.[key];
  const group = entry?.pageGroups?.[entry.activePageGroup || 0];
  if (!group || !Array.isArray(entry.versions)) return;
  const historyKey = `${key}:${group.id}`;
  const last = autoVersionTimes.get(historyKey)
    ?? Date.parse(entry.versions.findLast(version => version.kind === "auto")?.savedAt);
  const now = Date.now();
  if (now >= last && now - last < AUTO_VERSION_GAP_MS) return;
  autoVersionTimes.set(historyKey, now);
  if (!hasUserContent(group, key)) return;
  if (addEntryVersion(entry, versionData(group), "auto")) renderPageHistory();
}

function saveEntryVersion() {
  syncEntryFromForm();
  const entry = currentEntry();
  if (!addEntryVersion(entry, versionData(entry), "manual")) {
    notify("当前内容和最近一个版本相同");
    return;
  }
  journalHealth.renderPlusPanel();
  renderPageHistory();
  persistState();
  notify("已保存当前版本");
}

function restoreEntryVersion(id) {
  settlePageTurn();
  syncEntryFromForm();
  const entry = currentEntry();
  const snapshot = entry.versions.find((version) => version.id === id);
  if (!snapshot) return;
  addEntryVersion(entry, versionData(entry), "restore");
  Object.assign(entry, versionData(snapshot.data));
  forgetPageSteps(markHistory);
  forgetPageSteps(markFuture);

  autoVersionTimes.set(pageHistoryKey(), Date.now());
  loadEntryIntoForm();
  persistState();
  notify(`已恢复 ${formatVersionTime(snapshot.savedAt)} 的版本，恢复前的内容也已留存`);
}

function formatVersionTime(value) {
  return new Date(value).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

function historySummary(page) {
  const text = page.text?.trim() || plainTextFromHtml(page.html || "").trim();
  const count = list => Array.isArray(list) ? list.length : 0;
  const photos = count(page.photos) + (page.stickers?.filter(item => item.type === "photo").length || 0);
  const strokes = count(page.strokes) + count(page.marks) + count(page.marks?.left) + count(page.marks?.right);
  const labels = [
    photos && photos + " 张照片",
    strokes ? strokes + " 笔手写" : page.ink && "手写",
    count(page.tasks) && page.tasks.length + " 项待办",
    text.replace(/\s+/g, " ").slice(0, 36),
  ].filter(Boolean);
  return labels.join(" · ") || page.title || "无文字内容";
}

function renderPageHistory() {
  if (!elements.pageHistoryList) return;
  const versions = pruneVersions(currentEntry().versions);
  elements.pageHistoryMeta.textContent = versions.length ? `${versions.length} 个版本` : "暂无";
  elements.pageHistoryList.replaceChildren();
  if (!versions.length) {
    const empty = document.createElement("span");
    empty.className = "trash-empty";
    empty.textContent = "这一页还没有历史版本。";
    elements.pageHistoryList.append(empty);
    return;
  }
  const kindLabels = { auto: "编辑前", restore: "恢复前", manual: "手动" };
  [...versions].reverse().forEach((version) => {
    const summary = historySummary(version.data || {});
    const row = document.createElement("div");
    row.className = "trash-item";
    row.innerHTML = `<div><strong>${escapeHtml(formatVersionTime(version.savedAt))} · ${kindLabels[version.kind] || "手动"}</strong><small>${escapeHtml(summary)}</small></div><button type="button">恢复</button>`;
    row.querySelector("button").addEventListener("click", () => restoreEntryVersion(version.id));
    elements.pageHistoryList.append(row);
  });
}

function openPageHistory() {
  closeMobilePanel();
  elements.saveDetails.open = true;
  elements.pageHistory.open = true;
  renderPageHistory();
}

function deleteCurrentPage() {
  settlePageTurn();
  const key = state.selectedDate;
  const entry = state.entries[key];
  if (!entry) {
    notify("当前页还没有需要删除的内容");
    return;
  }
  normalizeEntry(entry, key);
  const index = entry.activePageGroup || 0;
  const hasMultipleGroups = entry.pageGroups.length > 1;
  if (!hasMultipleGroups && !hasUserContent(entry, key)) {
    notify("当前页还没有需要删除的内容");
    return;
  }
  // No confirmation dialog: the page goes to 最近删除 and the toast offers 撤销, as in Apple's apps.
  syncEntryFromForm();
  syncPageGroup(entry, key);
  pruneTrash();
  forgetPageSteps(markHistory);
  forgetPageSteps(markFuture);
  const deletedAt = new Date().toISOString();
  const trashId = crypto.randomUUID();
  state.trash.unshift(hasMultipleGroups
    ? { id: trashId, deletedAt, date: key, kind: "group", group: clonePageValue(entry.pageGroups[index]) }
    : { id: trashId, deletedAt, date: key, kind: "entry", entry: clonePageValue(entry) });
  if (hasMultipleGroups) {
    entry.pageGroups.splice(index, 1);
    entry.activePageGroup = Math.min(index, entry.pageGroups.length - 1);
    applyPageGroup(entry, entry.pageGroups[entry.activePageGroup], key);
  } else {
    delete state.entries[key];
  }

  selectedStickerId = null;
  dirtyEntryKeys.add(key);
  loadEntryIntoForm();
  flushState();
  renderTrash();
  notify(hasMultipleGroups ? "已删除这两页" : "已删除这一天的记录", { label: "撤销", run: () => undoDelete(trashId, index) });
}

// Puts a just-deleted page back exactly where it was; anything else goes through 最近删除.
function undoDelete(trashId, index) {
  const item = state.trash.find((candidate) => candidate.id === trashId);
  settlePageTurn();
  if (!item) return;
  const entry = state.entries[item.date];
  if (item.kind !== "group" || !entry) {
    restoreTrashItem(trashId);
    return;
  }
  syncEntryFromForm();
  normalizeEntry(entry, item.date);
  syncPageGroup(entry, item.date);
  const position = Math.min(index, entry.pageGroups.length);
  entry.pageGroups.splice(position, 0, clonePageValue(item.group));
  entry.activePageGroup = position;
  applyPageGroup(entry, entry.pageGroups[position], item.date);
  state.trash = state.trash.filter((candidate) => candidate.id !== trashId);
  if (item.date === state.selectedDate) loadEntryIntoForm();
  else selectDate(item.date);
  flushState();
  renderTrash();
  notify("已撤销删除");
}

const TRASH_RETENTION_DAYS = 30;

function pruneTrash() {
  const cutoff = Date.now() - TRASH_RETENTION_DAYS * 86_400_000;
  state.trash = (Array.isArray(state.trash) ? state.trash : []).filter((item) => item && Date.parse(item.deletedAt) > cutoff);
}

function trashedGroups(item) {
  if (item.kind === "group") return item.group ? [item.group] : [];
  const entry = clonePageValue(item.entry);
  if (!entry) return [];
  normalizeEntry(entry, item.date);
  return entry.pageGroups;
}

function renderTrash() {
  if (!elements.trashList) return;
  pruneTrash();
  elements.trashMeta.textContent = state.trash.length ? `${state.trash.length} 页` : "空";
  elements.trashList.replaceChildren();
  if (!state.trash.length) {
    const empty = document.createElement("span");
    empty.className = "trash-empty";
    empty.textContent = "没有最近删除的内页";
    elements.trashList.append(empty);
    return;
  }
  state.trash.forEach((item) => {
    const group = trashedGroups(item)[0] || {};
    const summary = historySummary(group);
    const daysLeft = Math.max(1, Math.ceil((Date.parse(item.deletedAt) + TRASH_RETENTION_DAYS * 86_400_000 - Date.now()) / 86_400_000));
    const row = document.createElement("div");
    row.className = "trash-item";
    row.innerHTML = `<div><strong>${escapeHtml(item.date)} · ${escapeHtml(group.title || LAYOUT_LABELS[group.mode] || "内页")}</strong><small>${escapeHtml(summary)} · 剩 ${daysLeft} 天</small></div><button type="button" data-trash-action="restore">恢复</button><button type="button" data-trash-action="purge">彻底删除</button>`;
    row.querySelector('[data-trash-action="restore"]').addEventListener("click", () => restoreTrashItem(item.id));
    row.querySelector('[data-trash-action="purge"]').addEventListener("click", () => purgeTrashItem(item.id));
    elements.trashList.append(row);
  });
}

function restoreTrashItem(id) {
  const item = state.trash.find((candidate) => candidate.id === id);
  settlePageTurn();
  if (!item) return;
  syncEntryFromForm();
  const key = item.date;
  const groups = trashedGroups(item).map((group) => clonePageValue(group));
  if (!groups.length) return;
  let entry = state.entries[key];
  let target = 0;
  if (!entry) {
    entry = item.kind === "entry" ? clonePageValue(item.entry) : createEntry(key);
    state.entries[key] = entry;
    normalizeEntry(entry, key);
    entry.pageGroups = groups;
  } else {
    normalizeEntry(entry, key);
    const blank = entry.pageGroups.length === 1 && !entry.versions.length && !hasUserContent(entry, key);
    const ids = new Set(blank ? [] : entry.pageGroups.map((group) => group.id));
    groups.forEach((group) => { if (ids.has(group.id)) group.id = crypto.randomUUID(); });
    target = blank ? 0 : entry.pageGroups.length;
    entry.pageGroups = blank ? groups : [...entry.pageGroups, ...groups];
  }
  entry.activePageGroup = target;
  applyPageGroup(entry, entry.pageGroups[target], key);
  state.trash = state.trash.filter((candidate) => candidate.id !== id);
  state.calendarFocusDate = key;
  if (key === state.selectedDate) loadEntryIntoForm();
  else selectDate(key);
  flushState();
  renderTrash();
  notify(`已放回${shortDateLabel(key)}`);
}

function purgeTrashItem(id) {
  if (!confirm("彻底删除这页？之后无法再恢复。")) return;
  state.trash = state.trash.filter((candidate) => candidate.id !== id);
  flushState();
  renderTrash();
  notify("已彻底删除");
}

function bindHistoryControls() {
  elements.saveVersionButton?.addEventListener("click", saveEntryVersion);
  elements.restoreLastVersionButton?.addEventListener("click", openPageHistory);
  elements.savePageVersionButton?.addEventListener("click", saveEntryVersion);
  elements.deleteCurrentPageButton.addEventListener("click", deleteCurrentPage);
}
