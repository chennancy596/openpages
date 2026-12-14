const BACKUP_REMINDER_DAYS = 30;

// How the app is running decides how safe the stored journal is.
function runtimeContext() {
  const ua = navigator.userAgent;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/Chrome|Chromium|Edg|CriOS|FxiOS/.test(ua);
  const native = Boolean(journalHealth.getNativeHealthBridge()?.isNative);
  return { standalone, isIOS, isSafari, native };
}

function formatMegabytes(bytes) {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

async function renderStorageInfo() {
  const context = runtimeContext();
  if (elements.storageWhere) {
    elements.storageWhere.textContent = context.native ? "手机应用 · 本机"
      : context.standalone ? "已安装的开页 · 本机"
      : context.isSafari ? "Safari 网页 · 本机（7 天不打开可能被清理，建议添加到主屏幕）"
      : "当前浏览器 · 本机";
  }
  if (!elements.storageUsage) return;
  let textChars = 0;
  try {
    textChars = (localStorage.getItem(STORAGE_KEY) || "").length;
  } catch {
    // Storage blocked: shown as unknown below.
  }
  // Photos and handwriting are measured in their own store; the browser's estimate also counts the app's offline cache.
  let media = 0;
  if (mediaStoreAvailable) {
    try {
      await mediaTransaction("readonly", (store) => {
        const request = store.openCursor();
        request.addEventListener("success", () => {
          const cursor = request.result;
          if (!cursor) return;
          media += typeof cursor.value === "string" ? cursor.value.length : JSON.stringify(cursor.value).length;
          cursor.continue();
        });
      });
    } catch {
      media = 0;
    }
  }
  const share = Math.round((textChars / 5_000_000) * 100);
  elements.storageUsage.textContent = `文字 ${formatMegabytes(textChars)}（上限约 5 MB，已用 ${share}%）${media > 50_000 ? ` · 图片与手写 ${formatMegabytes(media)}` : ""}`;
}

// localStorage holds about 5 million characters; warn well before a save could fail.
function warnIfStorageNearlyFull(chars) {
  if (chars < LOCAL_STORAGE_SOFT_LIMIT) return;
  try {
    if (sessionStorage.getItem("openpages.storage-warned")) return;
    sessionStorage.setItem("openpages.storage-warned", "1");
  } catch {
    // sessionStorage blocked: the warning may repeat.
  }
  window.setTimeout(() => notify("文字记录已接近浏览器上限，请先导出一份备份", { label: "导出", run: exportData }), 400);
}

// A quiet reminder for readers using Safari on an iPhone or iPad.
function remindHomeScreenIfNeeded() {
  const context = runtimeContext();
  if (!context.isIOS || !context.isSafari || context.standalone || context.native) return;
  try {
    const last = Number(localStorage.getItem("openpages.hint.homescreen") || 0);
    if (Date.now() - last < 7 * 86_400_000) return;
  } catch {
    return;
  }
  journalJobs.delay("home-reminder", 2400, () => {
    if (!canShowHint()) return;
    try { localStorage.setItem("openpages.hint.homescreen", String(Date.now())); } catch { return; }
    notify("请定期导出备份，以免浏览器清理本机记录", {
      label: "添加到主屏幕",
      run: () => window.setTimeout(() => notify("点 Safari 的「分享」，选「添加到主屏幕」，从桌面图标打开"), 120),
    });
    elements.actionToast.classList.add("is-hint");
  });
}

function renderAbout() {
  if (elements.aboutVersion) elements.aboutVersion.textContent = `v${APP_VERSION}`;
  if (elements.aboutVersionValue) elements.aboutVersionValue.textContent = APP_VERSION;
  if (elements.feedbackLink) {
    elements.feedbackLink.hidden = !FEEDBACK_URL;
    if (FEEDBACK_URL) elements.feedbackLink.href = FEEDBACK_URL;
  }
  [elements.supportLink, elements.sidebarSupportLink].forEach((link) => {
    if (!link) return;
    link.hidden = !SUPPORT_URL;
    if (SUPPORT_URL) link.href = SUPPORT_URL;
  });
}

function renderBackupStatus() {
  const date = new Date(state.lastExportedAt || "");
  const valid = Number.isFinite(date.getTime());
  if (elements.lastBackupTime) elements.lastBackupTime.textContent = valid
    ? date.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" })
    : "还没有导出过";
  const summary = $("#backupSummary");
  if (summary) summary.textContent = valid ? `上次 ${date.toLocaleDateString("zh-CN")}` : "尚未备份";
}

// A gentle once-per-session nudge, only when there is enough written to be worth protecting.
function remindBackupIfDue() {
  const written = Object.entries(state.entries).filter(([key, entry]) => hasMeaningfulContent(entry, key)).length;
  if (written < 7) return;
  const previousExport = state.lastExportedAt;
  const last = Date.parse(previousExport || "");
  const days = Number.isNaN(last) ? Infinity : (Date.now() - last) / 86_400_000;
  if (days < BACKUP_REMINDER_DAYS) return;
  try {
    if (sessionStorage.getItem("openpages.backup-reminded")) return;
  } catch {
    // sessionStorage blocked: still show the reminder once for this page load.
  }
  journalJobs.delay("backup-reminder", 1600, () => {
    if (!canShowHint() || state.lastExportedAt !== previousExport) return;
    try { sessionStorage.setItem("openpages.backup-reminded", "1"); } catch { /* Storage is optional. */ }
    notify(Number.isFinite(days)
      ? `已有 ${Math.floor(days)} 天没有导出备份，可在底部保存详情中导出`
      : `已写下 ${written} 天，建议导出一份备份`);
  });
}

function backupBook() {
  if (!bookId) return { number: "01", name: "我的手帐" };
  try {
    const books = localBooks();
    const index = books.findIndex(book => book.id === bookId);
    if (index >= 0) return { number: String(index + 2).padStart(2, "0"), name: books[index].name };
  } catch { /* A damaged bookshelf must not prevent an emergency export. */ }
  return { number: "", name: "当前手帐" };
}

function backupLabel(source) {
  if (typeof source?.name !== "string") return "旧备份，未标注本名";
  const number = typeof source.number === "string" && /^\d{2,6}$/.test(source.number) ? `第 ${source.number} 册` : "";
  const name = source.name.replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069「」]/g, "").trim().slice(0, 48);
  return `${number}「${name || "未命名手帐"}」`;
}

function backupRange(entries) {
  const keys = Object.keys(entries).sort();
  if (!keys.length) return "无日期";
  return keys.length === 1 ? keys[0] : `${keys[0]} 至 ${keys.at(-1)}`;
}

function backupConfirmation(data) {
  const date = new Date(data.backupSource?.partialAt || data.lastExportedAt || "");
  const time = Number.isFinite(date.getTime()) ? date.toLocaleString("zh-CN", { hour12: false }) : "未标注";
  return [
    ...(data.backupSource?.partialAt ? ["这是一份部分备份，缺少部分图片或手写。建议新建手帐后再导入。"] : []),
    `备份来自${backupLabel(data.backupSource)}`,
    `导出时间　${time}`,
    `备份范围　${backupRange(data.entries)}`,
    `将替换　${backupLabel(backupBook())}`,
    `本机范围　${backupRange(state.entries)}`,
    "日期范围含空白页。整本恢复会覆盖本册现有内容，其他手帐不变。建议先备份本册。确认恢复？",
  ].join("\n");
}

function exportData() {
  settlePageTurn();
  syncEntryFromForm();
  syncAllPageGroups();
  const source = backupBook();
  const now = new Date();
  // Filenames can appear on a lock screen. Keep private names inside the file.
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(value => String(value).padStart(2, "0")).join("");
  const filename = `openpages-${source.number ? "第" + source.number + "册" : "本册"}-${toDateKey(now)}-${time}.json`;
  const lastExportedAt = now.toISOString();
  const snapshot = { ...state, lastExportedAt, backupSource: source, exportedFrom: `OpenPages ${APP_VERSION}` };
  const partial = missingBookMedia || collectMediaRefs(snapshot).size > 0;
  try {
    if (partial) {
      if (!confirm("有图片或手写没有读全，当前只能导出可用的文字和素材。保留以前的完整备份，另存一份部分备份？")) return;
      // Strip device-local pointers only from the downloadable copy.
      const copy = JSON.parse(JSON.stringify(snapshot, (key, value) =>
        isMediaRef(value, key) ? (STROKE_FIELDS.has(key) ? [] : "") : value));
      // The file can be renamed. Preserve the warning inside it, and keep
      // the time of the last *complete* export separate from this attempt.
      copy.backupSource.partialAt = lastExportedAt;
      copy.lastExportedAt = state.lastExportedAt;
      downloadJson(copy, filename.replace(".json", "-部分备份.json"));
      return notify("已导出部分备份，缺失的图片或手写未包含。请保留原备份");
    }
    downloadJson(snapshot, filename);
  } catch {
    return notify("备份文件生成失败，请检查设备空间，重试后再关闭页面");
  }
  state.lastExportedAt = lastExportedAt;
  persistState();
  renderBackupStatus();
  notify(source.number ? `已导出第 ${source.number} 册完整备份` : "已导出完整备份");
}

function builtInTemplatePack() {
  return Object.entries(modePresets()).map(([id, template]) => ({
    id,
    name: template.title,
    mode: id,
    source: "builtin",
    title: template.title,
    focus: template.focus,
    text: template.text,
    tags: [...template.tags],
    tasks: [...template.tasks],
    fragments: [...template.fragments],
    bullets: (template.bullets || []).map((bullet) => ({ type: bullet.type, text: bullet.text })),
    metrics: { ...template.metrics },
  }));
}

function exportTemplatePack() {
  syncEntryFromForm();
  const custom = (state.customTemplates || []).map((template) => ({
    id: template.id,
    name: template.name,
    mode: template.mode || "daily",
    source: "custom",
    title: template.title || template.name,
    focus: template.focus || "",
    text: template.text || "",
    tags: [...(template.tags || [])],
    tasks: [...(template.tasks || [])],
    fragments: [...(template.fragments || [])],
    bullets: (template.bullets || []).map((bullet) => ({ type: bullet.type || "note", text: bullet.text })),
    metrics: { ...(template.metrics || { energy: 3, stress: 2, sleep: 7 }) },
  }));
  downloadJson(
    {
      openpagesTemplatePack: TEMPLATE_PACK_VERSION,
      appVersion: APP_VERSION,
      name: "OpenPages starter template pack",
      exportedAt: new Date().toISOString(),
      templates: [...builtInTemplatePack(), ...custom],
    },
    "openpages-template-pack.json"
  );
  notify("已导出模板包");
}

function normalizeImportedTemplate(template) {
  const name = String(template.name || template.title || "导入模板").trim().slice(0, 40);
  return {
    id: crypto.randomUUID(),
    name,
    mode: template.mode || "daily",
    title: template.title || name,
    focus: template.focus || "",
    text: template.text || "",
    tags: Array.isArray(template.tags) ? template.tags.map(String).slice(0, 12) : [],
    tasks: Array.isArray(template.tasks) ? template.tasks.map(String).slice(0, 20) : [],
    fragments: Array.isArray(template.fragments) ? template.fragments.map(String).slice(0, 20) : [],
    bullets: Array.isArray(template.bullets)
      ? template.bullets
          .filter((bullet) => bullet && bullet.text)
          .slice(0, 40)
          .map((bullet) => ({ type: bullet.type || "note", text: String(bullet.text) }))
      : [],
    photos: [],
    metrics: template.metrics || { energy: 3, stress: 2, sleep: 7 },
    importedAt: new Date().toISOString(),
  };
}

function importTemplatePack(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const imported = JSON.parse(String(reader.result));
      if (imported?.date && imported.entry) return restoreBackup(imported);
      const templates = Array.isArray(imported) ? imported : imported.templates;
      if (!Array.isArray(templates)) throw new Error("bad template pack");
      state.customTemplates = state.customTemplates || [];
      const normalized = templates.map(normalizeImportedTemplate);
      state.customTemplates = [...normalized, ...state.customTemplates].slice(0, 48);
      journalLayouts.renderCustomTemplates();
      persistState();
      notify(`已导入 ${normalized.length} 个模板`);
    } catch {
      notify("这个文件不是开页的模板包，没有导入任何内容");
    }
  });
  reader.readAsText(file);
}

function validBackupDate(key) {
  return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) && toDateKey(parseDate(key)) === key;
}

// A date map must never be an array. Its date properties would disappear
// during JSON.stringify, even though a subsequent save appears to succeed.
function validateBackup(data, singleDay) {
  const check = ok => { if (!ok) throw new Error("Invalid journal format"); };
  check(isRecord(data));
  // A portable backup must contain the original data, never another device's IDs.
  check(collectMediaRefs(data).size === 0);
  if (singleDay) check(validBackupDate(data.date) && data.entry?.mode);
  else {
    check(data.version === 1 && isRecord(data.entries));
    for (const key of ["selectedDate", "calendarFocusDate"]) {
      if (data[key] != null) check(validBackupDate(data[key]));
    }
    if (data.health != null) check(isRecord(data.health) && isRecord(data.health.summaries ?? {}));
    for (const key of ["customTemplates", "trash"]) {
      if (data[key] != null) check(Array.isArray(data[key]) && data[key].every(isRecord));
    }
  }
  const entries = singleDay ? { [data.date]: data.entry } : data.entries;
  for (const [key, entry] of Object.entries(entries)) {
    check(validBackupDate(key) && isRecord(entry) && Array.isArray(entry.pageGroups ?? []));
    for (const page of [entry, ...(entry.pageGroups ?? [])]) {
      check(isRecord(page));
      for (const field of ["mode", "title", "text", "html", "focus"]) {
        if (field in page) check(typeof page[field] === "string");
      }
      for (const field of ["tasks", "stickers", "photos", "bullets", "fragments", "versions"]) {
        if (field in page) check(Array.isArray(page[field]) && page[field].every(isRecord));
      }
      if ("tags" in page) check(Array.isArray(page.tags) && page.tags.every(tag => typeof tag === "string"));
      if (Array.isArray(page.marks)) page.marks = { left: [], right: page.marks };
      for (const field of ["week", "drafts", "marks", "modules"]) {
        if (field in page) check(isRecord(page[field]));
      }
      for (const strokes of [page.strokes, page.marks?.left, page.marks?.right]) {
        if (strokes != null) check(Array.isArray(strokes) && strokes.every(isRecord));
      }
    }
    normalizeEntry(entry, key);
    // Spread IDs join drafts, history and edits from different windows.
    const ids = entry.pageGroups.map(page => page.id);
    check(new Set(ids).size === ids.length);
  }
}

function renderRestoredBook() {
  journalAppearance.applyGlobalSettings();
  loadEntryIntoForm();
  renderPackShelf();
  renderRibbon();
  renderTrash();
  renderBackupStatus();
}

async function restoreBackup(data) {
  const singleDay = data?.date != null && data?.entry != null;
  try {
    validateBackup(data, singleDay);
    if (!singleDay) normalizeState(data);
  } catch {
    return notify("备份格式不完整，未改动本册。请检查文件后再试");
  }
  settlePageTurn();
  syncEntryFromForm();
  if (hasPendingChanges && !flushState()) return notify("本册还没保存好，请保存成功后再导入");
  const original = state;
  const baseline = lastStoredJournal;
  if (!isStoredSnapshot(baseline)) return notify("本机手帐已变更或无法读取，请核对当前记录后再导入");
  if (singleDay) {
    if (missingBookMedia) return notify("本册的图片或手写尚未读全，请刷新重试，或新建手帐再导入日页");
    const existing = original.entries[data.date];
    if (existing && pageGroupsForRead(existing, data.date).some(page => page.versions.length || hasUserContent(page, data.date))) {
      return notify("这天已有记录或历史版本，请新建一本手帐再导入日页");
    }
  }
  const message = singleDay ? `把 ${data.date} 的手帐页导入${backupLabel(backupBook())}？不导入健康数据，其他日期不变。` :
    backupConfirmation(data);
  if (!confirm(message)) return;
  const partial = Boolean(data.backupSource?.partialAt);
  delete data.backupSource;
  const candidate = singleDay
    ? { ...original, entries: { ...original.entries, [data.date]: data.entry }, selectedDate: data.date, calendarFocusDate: data.date }
    : data;
  candidate.unlockedPacks = [...new Set([...(candidate.unlockedPacks || []), ...(original.unlockedPacks || []), ...readStoredPacks()])];

  // Stage media first. Keep the original book visible and its stored references
  // intact until the IndexedDB transaction completes and the text fits on disk.
  const oldSelection = selectedStickerId;
  try {
    const { pending } = serializeStateForStorage(candidate);
    if (pending.size) await storeMediaBatch(pending);
    if (state !== original || hasPendingChanges || lastStoredJournal !== baseline || !isStoredSnapshot(baseline)) {
      scheduleMediaCleanup();
      return notify("导入期间手帐有新的改动，已暂停导入。请核对后重试");
    }
    state = candidate;
    selectedStickerId = null;
    renderRestoredBook();
    commitJournalWrite(prepareJournalWrite());
  } catch {
    if (state === candidate) {
      state = original;
      selectedStickerId = oldSelection;
      renderRestoredBook();
      setSaveState(original.lastSavedAt ? "saved" : "ready");
    }
    scheduleMediaCleanup();
    return notify("未能导入，原手帐已保留。请检查文件和本机存储空间");
  }
  showSavedState(true);
  if (!singleDay) {
    markHistory.length = markFuture.length = 0;

    autoVersionTimes.clear();
  }
  syncUnlockedPacks();
  if (partial) return notify("已导入部分备份，缺少的图片或手写未恢复");
  notify(singleDay ? "已导入日页并保存到本机" : "已恢复整本手帐并保存到本机");
}

async function importData(file) {
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return notify("无法读取这份备份，本册没有改动");
  }
  return restoreBackup(data);
}

function bindBackupControls() {
  elements.exportTemplatePackButton.addEventListener("click", exportTemplatePack);
  bindFileInput(elements.templatePackInput, importTemplatePack);

  elements.exportButton.addEventListener("click", exportData);
  bindFileInput(elements.importInput, importData);
}
