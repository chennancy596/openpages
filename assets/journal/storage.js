const dirtyEntryKeys = new Set();
// Draft edits are tracked per spread until the next durable write.
const pendingDraftEdits = new Map();
let draftConflict = false;
let pageConflict = false;
let hasPendingChanges = false;

function normalizeState(saved) {
  saved.customTemplates = saved.customTemplates || [];
  // Older imports could store [] here. Array properties keyed by dates
  // disappear in JSON, causing every subsequent edit to vanish on reload.
  if (!isRecord(saved.entries)) saved.entries = {};
  saved.selectedDate = saved.selectedDate || todayKey();
  saved.calendarFocusDate = saved.calendarFocusDate || saved.selectedDate;
  saved.health ??= normalizeStoredHealth(null);
  saved.inkPalette = saved.inkPalette || "stationery";
  saved.inkColor = saved.inkColor || INK_PALETTES.stationery.colors[0];
  saved.inkSize = Number(saved.inkSize) || 4;
  saved.inkBrush = saved.inkBrush === "gel" || Object.hasOwn(INK_BRUSHES, saved.inkBrush) ? saved.inkBrush : "fountain";
  saved.inkSmoothing = Number.isFinite(saved.inkSmoothing) ? saved.inkSmoothing : 30;
  saved.customInkColors = Array.isArray(saved.customInkColors) ? saved.customInkColors : [];
  saved.theme = saved.theme || "daylight";
  saved.pageStyle = saved.pageStyle || "dot";
  saved.pageIllustration = saved.pageIllustration || "botanical";
  saved.coverTheme = saved.coverTheme || "olive";
  saved.coverStyle = saved.coverStyle === "binder" ? "binder" : "tn";
  saved.customCoverColor = saved.customCoverColor || "#4f5b50";
  saved.paperTone = saved.paperTone || "washi";
  // The faint printed illustrations behind the writing used to be on by default; they crowd the
  // page, so they now show only for someone who turned them on in the settings.
  saved.decorativePrints = saved.decorativePrintsChosen ? saved.decorativePrints !== false : false;
  // "daily" used to be the default and was saved with every journal; only a choice made in the
  // settings (coverDisplayChosen) is kept, so everyone else now opens the notebook by hand each time.
  if (saved.coverDisplay === "daily" && !saved.coverDisplayChosen) saved.coverDisplay = "always";
  saved.coverDisplay = ["daily", "always", "never"].includes(saved.coverDisplay) ? saved.coverDisplay : "always";
  saved.trash = Array.isArray(saved.trash) ? saved.trash : [];
  ensureListIds(saved.trash);
  ensureListIds(saved.customTemplates);
  saved.unlockedPacks = Array.isArray(saved.unlockedPacks) ? saved.unlockedPacks.filter((id) => typeof id === "string") : [];
  saved.ribbon = saved.ribbon && typeof saved.ribbon === "object" ? saved.ribbon : {};
  saved.ribbon.style = typeof saved.ribbon.style === "string" ? saved.ribbon.style : "theme";
  saved.ribbon.charm = typeof saved.ribbon.charm === "string" ? saved.ribbon.charm : "cut";
  saved.binding = saved.binding && typeof saved.binding === "object" ? saved.binding : {};
  saved.binding.kind = saved.binding.kind === "rings" ? "rings" : "sewn";
  saved.binding.finish = typeof saved.binding.finish === "string" ? saved.binding.finish : "silver";
  return saved;
}

// A failed read is not a new notebook. Keep the original key untouched even
// when a second local copy would exceed the browser quota.
let journalReadBlocked = false;

function readStoredBook(raw, allowLegacy = false) {
  const saved = JSON.parse(raw);
  if (saved?.version !== 1) throw new Error("Unknown journal version");
  if (allowLegacy && (saved.entries == null || (Array.isArray(saved.entries) && !saved.entries.length))) {
    saved.entries = {};
  }
  if (!isRecord(saved.entries)) throw new Error("Invalid journal entries");
  // Local data predates the backup schema and can contain media IDs. Do not
  // coerce broken dates or discard a malformed spread in a different month.
  for (const key of ["selectedDate", "calendarFocusDate"]) {
    if (saved[key] != null && !validBackupDate(saved[key])) throw new Error("Invalid date");
  }
  for (const [date, day] of Object.entries(saved.entries)) {
    if (!validBackupDate(date) || !isRecord(day)) throw new Error("Invalid stored day");
    const groups = day.pageGroups ?? [];
    if (!Array.isArray(groups)) throw new Error("Invalid stored spreads");
    const ids = new Set();
    for (const group of groups) {
      if (!group?.id) continue;
      if (ids.has(group.id)) throw new Error("Ambiguous stored spread IDs");
      ids.add(group.id);
    }
    for (const page of [day, ...groups]) {
      if (!isRecord(page) || ["text", "html", "title"].some(key => page[key] != null && typeof page[key] !== "string")) {
        throw new Error("Unreadable page text");
      }
      for (const field of PAGE_ITEM_LISTS) ensureListIds(page[field]);
      ensureListIds(page.versions);
    }
    const active = Number(day.activePageGroup ?? 0);
    if (!Number.isInteger(active) || active < 0 || active >= Math.max(1, groups.length)) {
      throw new Error("Invalid stored spread selection");
    }
    restoreMissingPageFields(day, groups[active]);
  }
  // A few older imports stored decimal strings. Migrate only known numeric
  // fields in the detached copy. New imports have stricter type checks.
  const summaries = saved.health?.summaries;
  if (isRecord(summaries)) {
    for (const summary of Object.values(summaries)) {
      if (!isRecord(summary)) continue;
      for (const key of ["sleepHours", "steps", "activeEnergy", "distance", "heartRateAvg"]) {
        const value = summary[key];
        if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())) summary[key] = Number(value);
      }
    }
  }
  saved.health = normalizeStoredHealth(saved.health);
  return saved;
}

function loadState() {
  journalReadBlocked = false;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const saved = normalizeState(readStoredBook(raw, true));
      lastStoredJournal = raw;
      return saved;
    }
  } catch {
    journalReadBlocked = true;
  }

  return {
    version: 1,
    selectedDate: todayKey(),
    calendarFocusDate: todayKey(),
    theme: "daylight",
    pageStyle: "dot",
    pageIllustration: "botanical",
    customTemplates: [],
    inkPalette: "stationery",
    inkColor: INK_PALETTES.stationery.colors[0],
    inkSize: 4,
    inkBrush: "fountain",
    inkSmoothing: 30,
    customInkColors: [],
    coverTheme: "olive",
    customCoverColor: "#4f5b50",
    paperTone: "washi",
    decorativePrints: false,
    coverDisplay: "always",
    health: { summaries: {}, source: "", connection: null },
    trash: [],
    entries: {},
  };
}

function persistState() {
  autoSaveVersionBeforeEdit();
  syncCurrentPageGroup();
  dirtyEntryKeys.add(state.selectedDate);
  scheduleStateWrite();
}

function scheduleStateWrite() {
  hasPendingChanges = true;
  if (elements.saveState?.dataset.state !== "saving") setSaveState("saving");
  journalJobs.delay("autosave", 180, () => {
    journalJobs.idle("autosave", commitPendingState, 800, 0);
  });
  // Bound the wait even if the writer never pauses between keystrokes.
  if (!journalJobs.has("save-deadline")) journalJobs.delay("save-deadline", 2000, commitPendingState);
}

function commitPendingState() {
  if (hasPendingChanges) flushState();
}

// Compare the same representation even when one tab has hydrated its photos.
// Draft inputs are merged by field below and have their own conflict handling.
function pageContentKey(page) {
  const { drafts, versions, ...content } = page;
  return serializeStateForStorage(content).json;
}

// A deletion must also account for new drafts and manual versions.
function spreadChanged(before, after) {
  return serializeStateForStorage(before).json !== serializeStateForStorage(after).json;
}

function mergeSharedSpread(prior, group, incoming, copies) {
  if (!prior) return group;
  const before = pageContentKey(prior);
  const ours = pageContentKey(group);
  const theirs = pageContentKey(incoming);
  if (ours !== before && theirs !== before && theirs !== ours) {
    // Both tabs edited this spread. Preserve two intact versions, including ink.
    copies.push(capturePageGroup(incoming));
    pageConflict = true;
    return group;
  }
  const [chosen, other] = ours === before ? [incoming, group] : [group, incoming];
  // Preserve new manual snapshots without reviving deleted or expired ones.
  const known = new Set([...(prior.versions || []), ...chosen.versions].map(version => version.id));
  const added = other.versions.filter(version => !known.has(version.id));
  if (added.length) chosen.versions = pruneVersions([...chosen.versions, ...added]);
  return chosen;
}

function mergeWindowDrafts(date, group, incoming, changes, copies) {
  const merged = { ...incoming.drafts };
  const conflicts = {};
  for (const field of changes?.fields || []) {
    const ours = group.drafts[field];
    const theirs = merged[field];
    if (theirs && theirs !== ours && theirs !== changes.base[field]) {
      conflicts[field] = theirs;
      if (field === "bullet") conflicts.bulletType = merged.bulletType;
    }
    if (ours) merged[field] = ours;
    else delete merged[field];
    if (field === "bullet") {
      if (ours) merged.bulletType = group.drafts.bulletType;
      else delete merged.bulletType;
    }
  }
  if (hasEntryDrafts({ drafts: conflicts })) {
    const copy = { ...createEntry(date), mode: group.mode, drafts: conflicts, title: "另一个窗口的草稿" };
    copies.push(capturePageGroup(copy));
    draftConflict = true;
  }
  return merged;
}

function mergeWindowPages(date, local, remote, draftOnly, base) {
  if (!local || (!remote && !base)) return local || remote;
  if (remote) normalizeEntry(remote, date);
  normalizeEntry(local, date);
  syncPageGroup(local, date);
  const target = draftOnly ? (remote || { pageGroups: [] }) : local;
  const selectedId = local.pageGroups[local.activePageGroup].id;
  const incomingById = new Map(remote?.pageGroups.map(page => [page.id, page]));
  const baseline = new Map((base?.pageGroups || []).map(page => [page.id, page]));
  const retained = [];
  const copies = [];
  for (const group of local.pageGroups) {
    const changes = pendingDraftEdits.get(date + ":" + group.id);
    const incoming = incomingById.get(group.id);
    const prior = baseline.get(group.id);
    if (!incoming) {
      if (draftOnly && changes && hasEntryDrafts(group)) {
        // The other window deleted the spread or started with a different blank page.
        // Retain just the new draft, never revive deleted writing.
        const fresh = { ...createEntry(date), mode: group.mode, drafts: group.drafts };
        target.pageGroups.push(capturePageGroup(fresh, group));
      }
      // Honor a deletion from another tab unless this tab had unsaved content.
      if (!draftOnly && (!prior || changes || spreadChanged(prior, group))) retained.push(group);
      continue;
    }
    incomingById.delete(group.id);
    const chosen = draftOnly ? incoming : mergeSharedSpread(prior, group, incoming, copies);
    chosen.drafts = mergeWindowDrafts(date, group, incoming, changes, copies);
    retained.push(chosen);
  }
  if (!draftOnly) {
    for (const other of incomingById.values()) {
      const prior = baseline.get(other.id);
      if (prior && !spreadChanged(prior, other)) continue;
      // A new or independently changed spread belongs to the other writer,
      // even when it has only a heading, paper choice or blank continuation.
      retained.push(other);
    }
    target.pageGroups = retained.length ? retained : remote?.pageGroups || [];
  }
  target.pageGroups.push(...copies);
  if (!target.pageGroups.length) return null;
  const index = target.pageGroups.findIndex(group => group.id === selectedId);
  target.activePageGroup = index === -1 ? 0 : index;
  applyPageGroup(target, target.pageGroups[target.activePageGroup], date);
  return target;
}

// Trash items and saved templates are immutable. Keep additions on either
// side, without resurrecting a removed item from a stale window.
function mergeSavedItems(base, local, remote) {
  const previous = new Set(base.map(item => item.id));
  const current = new Set(local.map(item => item.id));
  const incoming = new Set(remote.map(item => item.id));
  return [
    ...local.filter(item => !previous.has(item.id) && !incoming.has(item.id)),
    ...remote.filter(item => !previous.has(item.id) || current.has(item.id)),
  ];
}

// Independently edited preferences survive when another tab only updated
// the text. A stale copy of a setting cannot overwrite a newer preference.
function mergeBookPreferences(base, local, remote) {
  for (const key of [
    "ribbon", "binding", "theme", "paperTone", "coverStyle", "coverTheme", "customCoverColor",
    "coverDisplay", "coverDisplayChosen", "decorativePrints", "decorativePrintsChosen", "pageStyle",
    "pageIllustration", "inkPalette", "inkColor", "inkSize", "inkBrush", "inkSmoothing",
    "customInkColors",
  ]) {
    const before = JSON.stringify(base[key]);
    if (local[key] !== undefined && JSON.stringify(local[key]) !== before && JSON.stringify(remote[key]) === before) {
      remote[key] = local[key];
    }
  }
}

// Another window (tab, installed PWA) of the same origin saved the journal.
// This window adopts the stored journal but keeps the pages it has unsaved edits for,
// so neither window silently overwrites what the other wrote.
// `saved` must already be parsed; `refs` are the media references it held on disk.
function adoptExternalState(saved, refs, { keepEdited = false, raw } = {}) {
  normalizeState(saved);
  const key = state.selectedDate;
  const localEntry = state.entries[key];
  const visibleGroup = entry => entry?.pageGroups?.[entry.activePageGroup || 0];
  const previous = visibleGroup(localEntry);
  if (keepEdited) {
    const base = parseStoredJournal(lastStoredJournal);
    const draftDates = new Set([...pendingDraftEdits.values()].map(edit => edit.date));
    new Set([...dirtyEntryKeys, ...draftDates, key]).forEach((dirtyKey) => {
      if (!state.entries[dirtyKey]) return;
      const draftOnly = draftDates.has(dirtyKey) && !dirtyEntryKeys.has(dirtyKey);
      const merged = mergeWindowPages(dirtyKey, state.entries[dirtyKey], saved.entries[dirtyKey], draftOnly, base?.entries[dirtyKey]);
      if (merged) saved.entries[dirtyKey] = merged;
      else delete saved.entries[dirtyKey];
    });
    const prior = normalizeState(base || {});
    saved.trash = mergeSavedItems(prior.trash, state.trash, saved.trash);
    if (prior.restoreId === saved.restoreId) {
      saved.customTemplates = mergeSavedItems(prior.customTemplates, state.customTemplates, saved.customTemplates);
    }
    mergeBookPreferences(prior, state, saved);
  } else if (localEntry && saved.entries[key]) {
    const remoteEntry = saved.entries[key];
    normalizeEntry(remoteEntry, key);
    const index = remoteEntry.pageGroups.findIndex(group => group.id === previous?.id);
    if (index !== remoteEntry.activePageGroup && index !== -1) {
      remoteEntry.activePageGroup = index;
      applyPageGroup(remoteEntry, remoteEntry.pageGroups[index], key);
    }
  }
  saved.selectedDate = state.selectedDate;
  saved.calendarFocusDate = state.calendarFocusDate;
  saved.unlockedPacks = [...new Set([...(saved.unlockedPacks || []), ...(state.unlockedPacks || [])])];
  const next = visibleGroup(saved.entries[key]);
  const currentPageChanged = previous !== next && JSON.stringify(previous) !== JSON.stringify(next);
  state = saved;
  if (keepEdited && !currentPageChanged && state.entries[key]) restoreEntryDrafts(state.entries[key]);
  knownStoredRevision = saved.lastSavedAt || null;
  lastStoredJournal = raw;
  recordMediaCommit(refs, { external: true });
  return currentPageChanged;
}

function parseStoredJournal(raw) {
  try {
    return readStoredBook(raw);
  } catch {
    return null;
  }
}

function handleExternalStorageChange(event) {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  if (event.newValue !== lastStoredJournal) syncExternalState(event.newValue);
  // The prepared stand-in pages would show the old content.
  discardPreparedBook();
}

// Timestamps identify when a save happened, not which tab wrote it. Two
// windows may have advanced the same clock tick from the same baseline.
function isStoredSnapshot(raw) {
  try {
    return localStorage.getItem(STORAGE_KEY) === raw;
  } catch {
    return false;
  }
}

async function syncExternalState(raw) {
  const saved = parseStoredJournal(raw);
  if (!saved) return;
  const refs = collectMediaRefs(saved);
  // Media is loaded before the swap, so this window never renders or re-saves bare references.
  const missing = refs.size ? await resolveMediaInto(saved, refs) : new Set();
  // Skip if this version is already known, or a newer save replaced it while media was loading.
  if (raw === lastStoredJournal || !isStoredSnapshot(raw)) return;
  if (!missing || missing.size) {
    if (hasPendingChanges) setSaveState("error");
    notify("另一窗口的图片或手写没有读全，请先导出本窗口的内容，再重试保存");
    return;
  }
  endMark();
  syncEntryFromForm();
  const editing = hasPendingChanges || pageTurnInProgress;
  const oldPacks = (state.unlockedPacks || []).join();
  const currentPageChanged = adoptExternalState(saved, refs, { keepEdited: editing, raw });
  if (oldPacks !== state.unlockedPacks.join()) {
    renderPackShelf();
    renderRibbon();
  }
  // Edits still pending here are written on top of the adopted journal.
  if (editing) {
    if (pendingDraftEdits.size) scheduleStateWrite();
    else persistState();
  }
  journalAppearance.applyGlobalSettings();
  if (currentPageChanged) {
    loadEntryIntoForm();
    notify("另一个窗口更新了这一页，已显示最新内容");
  } else {
    renderPageGroupNavigation();
    renderCalendar();
    scheduleStats();
    reviewPanel.renderSearch();
    renderPageHistory();
  }
  renderTrash();
  renderBackupStatus();
}

// A window frozen in the background can miss storage events; check again when it returns.
function checkStoredRevision() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw && raw !== lastStoredJournal) syncExternalState(raw);
  } catch {
    // Unreadable storage: keep the in-memory journal.
  }
}

// Both a regular edit and a confirmed import cross the same durable boundary.
// A replacement must never fall through to the ordinary multi-window merger.
function prepareJournalWrite(snapshot = state) {
  for (const key of new Set([...dirtyEntryKeys, snapshot.selectedDate])) {
    syncPageGroup(snapshot.entries[key], key);
  }
  const previousTime = Date.parse(knownStoredRevision);
  const savedAt = new Date(Math.max(Date.now(), Number.isFinite(previousTime) ? previousTime + 1 : 0)).toISOString();
  return { ...serializeStateForStorage({ ...snapshot, lastSavedAt: savedAt }), savedAt };
}

function commitJournalWrite(payload) {
  if (journalReadBlocked || payload.pending.size || !isStoredSnapshot(lastStoredJournal)) throw new Error("Journal changed during save");
  localStorage.setItem(STORAGE_KEY, payload.json);
  lastStoredJournal = payload.json;
  state.lastSavedAt = knownStoredRevision = payload.savedAt;
  const updateRecent = dirtyEntryKeys.size > 0;
  dirtyEntryKeys.clear();
  pendingDraftEdits.clear();
  hasPendingChanges = false;
  recordMediaCommit(payload.refs);
  return updateRecent;
}

function showSavedState(updateRecent) {
  setSaveState("saved");
  if (updateRecent && elements.recentPages) scheduleStats();
  warnIfStorageNearlyFull(lastStoredJournal.length);
}

function flushState(manual = false) {
  if (journalReadBlocked) return false;
  journalJobs.cancel("autosave");
  journalJobs.cancel("save-deadline");
  if (!mediaHydrated && missingBookMedia) {
    hasPendingChanges = true;
    setSaveState("error");
    notify("图片和手写暂时读取失败，已保留本机原稿。请先导出可用内容，再刷新页面");
    return false;
  }
  let updateRecent;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== lastStoredJournal) {
      const stored = parseStoredJournal(raw);
      if (!stored) throw new Error("Storage cleared or unreadable");
      // Defer a stale write until the other tab's drawings are safe to render.
      // The canvas would otherwise replace unresolved stroke IDs with [].
      const media = collectMediaRefs(stored);
      if (media.size) {
        hasPendingChanges = true;
        setSaveState("saving");
        syncExternalState(raw);
        return false;
      }
      const pageChanged = adoptExternalState(stored, media, { keepEdited: true, raw });
      if (pageChanged) loadEntryIntoForm();
      renderCalendar();
      scheduleStats();
      renderTrash();
    }
    const payload = prepareJournalWrite();
    if (payload.pending.size) {
      // Media goes to IndexedDB first; the text save follows once it is stored.
      hasPendingChanges = true;
      setSaveState("saving");
      writePendingMedia(payload.pending);
      return false;
    }
    updateRecent = commitJournalWrite(payload);
  } catch (error) {
    hasPendingChanges = true;
    setSaveState("error");
    notify(error?.name === "QuotaExceededError" ? "本地空间不足，请先导出备份并删除大图" : "保存失败，请先导出备份");
    return false;
  }
  showSavedState(updateRecent);
  if (pageConflict) notify("两个窗口同时修改了同一页，另一份内容已保留在当天的续页");
  else if (draftConflict) notify("两处同时编辑，另一份草稿已保存在同日续页");
  else if (manual === true) notify(hasEntryDrafts(state.entries[state.selectedDate])
    ? "已保存到本机，输入框里的草稿还没有添加"
    : "全部改动已保存到本机");
  draftConflict = false;
  pageConflict = false;
  return true;
}

function saveStatusText(stateName) {
  switch (stateName) {
    case "ready": {
      // Only a first load needs to distinguish a blank notebook from existing pages.
      const written = Object.entries(state.entries).some(([key, entry]) => !entry.sample && hasMeaningfulContent(entry, key));
      return written ? "已载入本机记录" : "新手帐 · 保存在本机";
    }
    case "saving": return "正在保存…";
    case "saved": return "已保存到本机";
    case "error": return "保存失败 · 未写入";
    default: return "等待记录";
  }
}

function setSaveState(stateName) {
  if (!mediaHydrated && missingBookMedia) stateName = "error";
  const text = saveStatusText(stateName);
  elements.saveState.dataset.state = stateName;
  elements.saveState.dataset.short = { saving: "存入中", saved: "已存", error: "未存" }[stateName] || "本机";
  elements.saveDetails?.querySelector("summary")?.setAttribute("aria-label", text + "，查看保存详情");
  elements.saveState.textContent = text;
  elements.saveState.setAttribute("aria-label", text);
  elements.saveState.title = text;
  if (elements.saveNowButton) elements.saveNowButton.textContent = stateName === "error" ? "重试保存" : "保存";
  if (elements.lastSavedTime) {
    const date = new Date(state.lastSavedAt || "");
    elements.lastSavedTime.textContent = Number.isNaN(date.getTime()) ? "暂无时间记录" : date.toLocaleString("zh-CN", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  }
  if (elements.saveDetailsNote) elements.saveDetailsNote.textContent = stateName === "error"
    ? (!mediaHydrated && missingBookMedia
      ? "图片或手写暂时无法读取。为保护原稿，已暂停保存。请先导出可用内容，再刷新页面。"
      : "最新改动尚未写入本机。请重试或导出备份，暂时不要关闭页面。")
    : "清除浏览器数据会移除本机记录。整本备份包含未提交的草稿，请妥善保管。";
}

function saveNow() {
  settlePageTurn();
  syncEntryFromForm();
  return flushState(true);
}

function handleSaveShortcut(event) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing || event.key.toLowerCase() !== "s") return;
  event.preventDefault();
  saveNow();
}

function handleBeforeUnload(event) {
  if (!hasPendingChanges || flushState()) return;
  event.preventDefault();
  event.returnValue = "";
}

function bindStorageEvents() {
  const saveBeforeLeaving = () => {
    settlePageTurn();
    commitPendingState();
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveBeforeLeaving();
    if (document.visibilityState === "visible") checkStoredRevision();
  });
  window.addEventListener("pagehide", saveBeforeLeaving);
  window.addEventListener("storage", handleExternalStorageChange);
  window.addEventListener("pageshow", (event) => { if (event.persisted) checkStoredRevision(); });
  window.addEventListener("beforeunload", handleBeforeUnload);
}
