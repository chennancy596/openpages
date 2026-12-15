// Page history: an automatic copy is kept before a page is edited (at most every 30 minutes),
// plus copies saved by hand. Restoring first keeps the current content, so it can be undone.
// A restore changes page content, not the user's current bookmark, unfinished
// inputs, or the history list. Older copies may not contain the paper or ink.
const VERSION_FIELDS = PAGE_GROUP_FIELDS.filter(field => !["bookmarked", "drafts", "versions"].includes(field));
const RECORD_FIELDS = VERSION_FIELDS.filter(field => !["mode", "pageStyle", "pagePalette", "pageAccent", "pageIllustration"].includes(field));

// Search can omit empty-looking pages. Templates and version snapshots need
// to protect even an unusual title, a divider, or a legacy task on its own.
function hasPageRecord(page, key) {
  const blank = createEntry(key);
  blank.title = defaultPageTitle(key, page.mode);
  return RECORD_FIELDS.some(field => !samePageValue(page[field], blank[field]));
}

const AUTO_VERSION_GAP_MS = 30 * 60_000;
const AUTO_VERSION_LIMIT = 6;
const AUTO_VERSION_DAYS = 30;
const MANUAL_VERSION_LIMIT = 12;
const autoVersionTimes = new Map();
// Ignore intermediate keystrokes while an initially blank spread is being
// filled for the first time. Only a successful write ends that first edit.
const initialEdits = new Set();
let initialEditRevision;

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
  let versions = entry.versions;
  const previous = versions.at(-1);
  if (previous && samePageValue(previous.data, data)) {
    // A deliberate save or pre-restore copy must survive the 30-day auto expiry.
    if (previous.kind !== "auto" || kind === "auto") return false;
    versions = versions.slice(0, -1);
  }
  entry.versions = pruneVersions([...versions, { id: crypto.randomUUID(), savedAt: new Date().toISOString(), kind, data }]);
  return true;
}

// Page management is synchronous. Commit an isolated candidate first; on a
// failed write, neither the displayed entry nor its undo/trash list changes.
// Never queue a destructive command behind a media write or silently rebase it
// onto another window's changes.
function commitPageChange({ key, next, trash = state.trash, focus = null }) {
  const candidate = { ...state, entries: { ...state.entries }, trash };
  if (key) {
    candidate.entries[key] = next;
    if (focus) Object.assign(candidate, { selectedDate: key, calendarFocusDate: focus });
  }
  if (next && key !== candidate.selectedDate && !dirtyEntryKeys.has(key)) syncPageGroup(next, key);
  if (!isStoredSnapshot(lastStoredJournal)) {
    checkStoredRevision();
    notify("本册已在其他窗口更新。操作未执行，请核对页面后重试");
    return false;
  }
  try {
    if (!mediaHydrated && missingBookMedia) throw new Error("Missing media");
    const payload = prepareJournalWrite(candidate);
    if (payload.pending.size) {
      // Only the original, still visible book may be autosaved after this.
      flushState();
      if (elements.saveState?.dataset.state === "saving") notify("图片或笔迹仍在保存。操作未执行，请稍后重试");
      return false;
    }
    commitJournalWrite(payload);
  } catch (error) {
    setSaveState("error");
    notify(error?.name === "QuotaExceededError"
      ? "本机空间不足，操作未执行。请先导出备份，再重试"
      : "保存失败，操作未执行。请重试或导出备份");
    return false;
  }
  if (key) {
    if (state.entries[key]) Object.assign(state.entries[key], next);
    else state.entries[key] = next;
    if (focus) Object.assign(state, { selectedDate: key, calendarFocusDate: focus });
  }
  state.trash = trash;
  showSavedState(true);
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
  if (initialEditRevision !== knownStoredRevision) {
    initialEdits.clear();
    initialEditRevision = knownStoredRevision;
  }
  if (initialEdits.has(historyKey) || VERSION_FIELDS.every(field => samePageValue(group[field], entry[field]))) return;
  // Drafts and bookmarks stay with the live page; a version cannot restore them.
  if (!hasPageRecord(group, key)) {
    initialEdits.add(historyKey);
    return;
  }
  if (addEntryVersion(entry, versionData(group), "auto")) {
    autoVersionTimes.set(historyKey, now);
    renderPageHistory();
  }
}

function saveEntryVersion() {
  settlePageTurn();
  syncEntryFromForm();
  const key = state.selectedDate;
  const next = copyEntryForChange(currentEntry(), key);
  if (!addEntryVersion(next, versionData(next), "manual")) {
    notify("当前内容和最近一个版本相同");
    return;
  }
  if (!commitPageChange({ key, next })) return;
  renderPageHistory();
  notify("已保存当前版本");
}

function restoreEntryVersion(id) {
  settlePageTurn();
  syncEntryFromForm();
  const key = state.selectedDate;
  const next = copyEntryForChange(currentEntry(), key);
  const snapshot = next.versions.find((version) => version.id === id);
  if (!snapshot) return;
  addEntryVersion(next, versionData(next), "restore");
  Object.assign(next, versionData(snapshot.data));
  if (!commitPageChange({ key, next })) return;
  forgetPageSteps(markHistory);
  forgetPageSteps(markFuture);
  autoVersionTimes.set(pageHistoryKey(), Date.now());
  loadEntryIntoForm();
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
  if (elements.versionCount) {
    elements.versionCount.textContent = versions.length
      ? `${versions.length} 个版本 · 最近留存于 ${formatVersionTime(versions.at(-1).savedAt)}`
      : "修改已有内容时，每 30 分钟自动留存一次。也可随时手动留存。";
  }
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

// Resolve the label within its own scope. A week or month sharing this
// date does not count as a diary spread, and must never be removed with it.
function pageMoveTarget(key, id) {
  const entry = state.entries[key];
  if (!entry) return null;
  const groups = pageGroupsForRead(entry, key);
  const index = groups.findIndex(group => group.id === id);
  if (index < 0) return null;
  const group = groups[index];
  const scope = pageScopeForMode(group.mode);
  const position = scopedGroupIndexes(entry, scope).indexOf(index);
  const label = scope === "day" ? "日记" : LAYOUT_LABELS[group.mode];
  const range = `${label}第 ${pageRangeLabel(position)} 页`;
  return { key, index, group: clonePageValue(group), range };
}

function describeSpread(group) {
  const count = values => Array.isArray(values) ? values.length : 0;
  const left = count(group.marks?.left);
  const right = count(group.marks?.right) + count(group.marks) + count(group.strokes);
  const words = countWords(group.text || plainTextFromHtml(group.html || ""));
  const notes = count(group.fragments) + count(group.bullets);
  const metadata = [
    count(group.tasks) && `${count(group.tasks)} 项待办`,
    notes && `${notes} 条随记`,
    count(group.photos) && `${count(group.photos)} 张照片`,
    count(group.stickers) && `${count(group.stickers)} 件贴纸或图片`,
    count(group.versions) && `${count(group.versions)} 个历史版本`,
    hasEntryDrafts(group) && "未提交的草稿",
    group.bookmarked && "书签",
    hasModuleContent(group) && "版式记录",
    Object.values(group.week || {}).some(Boolean) && "周计划内容",
  ].filter(Boolean);
  return [
    `左页 · ${words} 字，${left} 笔手写`,
    `右页 · ${right} 笔手写${group.ink ? "，含旧手写图层" : ""}`,
    metadata.join("、"),
  ].filter(Boolean).join("\n");
}

function requestPageMove(key, id) {
  settlePageTurn();
  syncEntryFromForm();
  const target = pageMoveTarget(key, id);
  if (!target) return notify("页面已变化，请重新选择");
  const dialog = $("#pageMoveDialog");
  if (dialog.open) return;
  const label = isDefaultDayTitle(target.group.title) ? LAYOUT_LABELS[target.group.mode] : target.group.title;
  $("#pageMoveDate").textContent = `${key.slice(0, 4)}年${shortDateLabel(key)} · ${label || "内页"}`;
  $("#pageMoveTitle").textContent = `移走${target.range}？`;
  $("#pageMoveSummary").textContent = describeSpread(target.group);
  const confirmButton = $("#confirmPageMove");
  confirmButton.disabled = false;
  confirmButton.onclick = () => {
    if (!dialog.open || confirmButton.disabled) return;
    confirmButton.disabled = true;
    dialog.close();
    closeMobilePanel();
    movePageToTrash(target);
  };
  dialog.showModal();
}

function movePageToTrash(target) {
  settlePageTurn();
  syncEntryFromForm();
  const { key, index, group, range } = target;
  const current = pageMoveTarget(key, group.id);
  if (!current || current.index !== index || !samePageValue(current.group, group)) {
    return notify("页面已有变化，已保留。请核对后重新选择");
  }

  const entry = state.entries[key];
  const item = { id: crypto.randomUUID(), deletedAt: new Date().toISOString(), date: key, range, index };
  let next = copyEntryForChange(entry, key);
  if (next.pageGroups.length > 1) {
    item.kind = "group";
    [item.group] = next.pageGroups.splice(index, 1);
    const active = entry.activePageGroup;
    if (index === active) {
      // Prefer another diary over jumping into the associated week or month.
      const peers = scopedGroupIndexes(next, pageScopeForMode(group.mode));
      const days = scopedGroupIndexes(next, "day");
      next.activePageGroup = peers.find(i => i >= index) ?? peers.at(-1) ?? days.at(-1) ?? 0;
      applyPageGroup(next, next.pageGroups[next.activePageGroup], key);
    } else if (index < active) {
      next.activePageGroup--;
    }
  } else {
    item.kind = "entry";
    item.entry = next;
    next = createEntry(key);
    normalizeEntry(next, key);
    item.vacancyId = next.pageGroups[0].id;
  }
  if (!commitPageChange({ key, next, trash: [item, ...state.trash] })) return;
  forgetPageSteps(markHistory, `${key}:${group.id}`);
  forgetPageSteps(markFuture, `${key}:${group.id}`);
  selectedStickerId = null;
  loadEntryIntoForm();
  renderTrash();
  notify(`${range}已移到最近删除`, { label: "撤销", run: () => restoreTrashItem(item.id, true) });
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
  elements.trashMeta.textContent = state.trash.length ? `${state.trash.length} 项` : "空";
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
    row.innerHTML = `<div><strong>${escapeHtml(item.date)} · ${escapeHtml(item.range || group.title || LAYOUT_LABELS[group.mode] || "内页")}</strong><small>${escapeHtml(summary)} · 剩 ${daysLeft} 天</small></div><button type="button" data-trash-action="restore">恢复</button><button type="button" data-trash-action="purge">彻底删除</button>`;
    row.querySelector('[data-trash-action="restore"]').addEventListener("click", () => restoreTrashItem(item.id));
    row.querySelector('[data-trash-action="purge"]').addEventListener("click", () => purgeTrashItem(item.id));
    elements.trashList.append(row);
  });
}

function restoreTrashItem(id, undo = false) {
  settlePageTurn();
  syncEntryFromForm();
  const item = state.trash.find(candidate => candidate.id === id);
  if (!item) return;
  const key = item.date;
  const groups = trashedGroups(item).map(group => clonePageValue(group));
  if (!groups.length) return;
  const entry = state.entries[key];
  if (entry) normalizeEntry(entry, key);
  const current = entry && pageGroupsForRead(entry, key)[0];
  // Replace only the exact untouched placeholder left by this deletion.
  // A different blank page may be an intentional layout, so retain it.
  const vacant = item.vacancyId && current?.id === item.vacancyId && entry.pageGroups.length === 1
    && samePageValue(current, capturePageGroup(createEntry(key), current));
  let next;
  if (!entry || vacant) {
    next = item.kind === "entry" ? clonePageValue(item.entry) : createEntry(key);
    next.pageGroups = groups;
    normalizeEntry(next, key);
  } else {
    next = copyEntryForChange(entry, key);
    const ids = new Set(next.pageGroups.map(group => group.id));
    for (const group of groups) {
      if (ids.has(group.id)) group.id = crypto.randomUUID();
      ids.add(group.id);
    }
    const position = Number.isInteger(item.index)
      ? Math.min(Math.max(0, item.index), next.pageGroups.length) : next.pageGroups.length;
    next.pageGroups.splice(position, 0, ...groups);
    next.activePageGroup = position;
  }
  applyPageGroup(next, next.pageGroups[next.activePageGroup], key);
  const trash = state.trash.filter(candidate => candidate !== item);
  if (!commitPageChange({ key, next, trash, focus: key })) return;
  selectedStickerId = null;
  loadEntryIntoForm();
  renderTrash();
  notify(undo ? "已撤销删除" : `已放回${shortDateLabel(key)}`);
}

function purgeTrashItem(id) {
  const item = state.trash.find(candidate => candidate.id === id);
  if (!item || !confirm(`彻底删除 ${item.date} 的${item.range || "内页"}？之后无法再恢复。`)) return;
  const trash = state.trash.filter(candidate => candidate !== item);
  if (!commitPageChange({ trash })) return;
  renderTrash();
  notify("已彻底删除");
}

function bindHistoryControls() {
  elements.saveVersionButton?.addEventListener("click", saveEntryVersion);
  elements.restoreLastVersionButton?.addEventListener("click", openPageHistory);
  elements.savePageVersionButton?.addEventListener("click", saveEntryVersion);
  // The dialog is shared by the page settings and the independent layout
  // drawer. Keep it outside both panels when one of them becomes inert.
  const dialog = $("#pageMoveDialog");
  document.body.append(dialog);
  dialog.addEventListener("close", () => { if (!dialog.open) $("#confirmPageMove").onclick = null; });
  elements.deleteCurrentPageButton.addEventListener("click", () => {
    const entry = currentEntry();
    requestPageMove(state.selectedDate, entry.pageGroups[entry.activePageGroup].id);
  });
}
