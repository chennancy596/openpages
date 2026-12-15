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

// A click only starts a download. Record verification separately from both the
// journal and the imported file, which cannot certify its own successful export.
let latestBackup = null;
const receiptKey = () => `openpages.backup-check.${bookId || "first"}`;

function readBackupReceipt() {
  try {
    const value = JSON.parse(localStorage.getItem(receiptKey()));
    if (value && value.restoreId === state.restoreId &&
        Number.isFinite(Date.parse(value.verifiedAt)) && Number.isFinite(Date.parse(value.generatedAt))) return value;
  } catch { /* Read-only browsing or unavailable storage. */ }
  return null;
}

function renderBackupStatus() {
  const verified = readBackupReceipt();
  const when = verified ? new Date(verified.verifiedAt).toLocaleDateString("zh-CN") : "";
  if (elements.lastBackupTime) elements.lastBackupTime.textContent = when || "尚未校验";
  const summary = $("#backupSummary");
  if (summary) summary.textContent = state.partialBackupAt ? "源自部分备份" : when ? `上次校验 ${when}` : "尚未校验";
  const dates = $("#backupDates");
  if (dates && !verified) dates.textContent = "可核对文件结构、日期和内容数量。选回本次生成的整本文件，还能比对文件内容。";
  if (dates && state.partialBackupAt) dates.textContent = "本册恢复自部分备份，有图片或手写缺失。请保留原始备份。";
  else if (dates && verified) {
    const stamp = value => new Date(value).toLocaleString("zh-CN", { hour12: false });
    dates.textContent = `上次校验的文件生成于 ${stamp(verified.generatedAt)}，校验于 ${stamp(verified.verifiedAt)}。`;
  }
}

async function backupDigest(text) {
  try {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}

function backupInventory(entries) {
  let texts = 0, photos = 0, strokes = 0, drafts = 0, spreads = 0;
  for (const [date, entry] of Object.entries(entries)) {
    for (const page of pageGroupsForRead(entry, date)) {
      spreads++;
      if (page.text || page.html) texts++;
      drafts += Object.values(page.drafts).filter(Boolean).length;
      photos += page.photos.filter(photo => photo.src).length + page.stickers.filter(item => item.photo).length;
      strokes += page.strokes.length + (page.marks?.left?.length || 0) + (page.marks?.right?.length || 0);
    }
  }
  return `${backupRange(entries)} · ${spreads} 组，含正文 ${texts} 组、草稿 ${drafts} 项、照片 ${photos} 张、笔画 ${strokes} 笔（不计历史和最近删除）。`;
}

async function verifyBackup(file) {
  if (!file) return;
  try {
    const raw = await file.text();
    const data = JSON.parse(raw);
    validateBackup(data, false);
    const counts = backupInventory(data.entries);
    if (data.backupSource?.partialAt || data.partialBackupAt) return reportBackup(`部分备份可读，有媒体缺失。${counts}`);
    const receipt = latestBackup;
    const digest = receipt && await receipt.digest;
    if (!digest || digest !== await backupDigest(raw) || latestBackup !== receipt || receipt.restoreId !== state.restoreId) {
      return reportBackup(`文件结构可读，未与本次导出核对一致。${counts}`);
    }
    try {
      localStorage.setItem(receiptKey(), JSON.stringify({
        restoreId: state.restoreId, generatedAt: receipt.generatedAt, verifiedAt: new Date().toISOString(),
      }));
    } catch {
      return reportBackup(`与本次生成的文件一致，但无法保存校验时间。${counts}`);
    }
    renderBackupStatus();
    return reportBackup(`校验一致。${counts}`);
  } catch (error) {
    return backupReadError(error);
  }
}

// A gentle once-per-session nudge, only when there is enough written to be worth protecting.
function remindBackupIfDue() {
  const written = Object.entries(state.entries).filter(([key, entry]) => hasMeaningfulContent(entry, key)).length;
  if (written < 7) return;
  const previousExport = readBackupReceipt()?.generatedAt;
  const last = Date.parse(previousExport || "");
  const days = Number.isNaN(last) ? Infinity : (Date.now() - last) / 86_400_000;
  if (days < BACKUP_REMINDER_DAYS) return;
  try {
    if (sessionStorage.getItem("openpages.backup-reminded")) return;
  } catch {
    // sessionStorage blocked: still show the reminder once for this page load.
  }
  journalJobs.delay("backup-reminder", 1600, () => {
    if (!canShowHint() || readBackupReceipt()?.generatedAt !== previousExport) return;
    try { sessionStorage.setItem("openpages.backup-reminded", "1"); } catch { /* Storage is optional. */ }
    notify(Number.isFinite(days)
      ? `已有 ${Math.floor(days)} 天没有校验备份，可在底部保存详情中导出`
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

function backupConfirmation(data, copy) {
  const partialAt = data.backupSource?.partialAt || data.partialBackupAt;
  const date = new Date(partialAt || data.lastExportedAt || "");
  const time = Number.isFinite(date.getTime()) ? date.toLocaleString("zh-CN", { hour12: false }) : "未标注";
  return [
    ...(partialAt ? ["这是一份部分备份，缺少部分图片或手写。建议恢复至新手帐。"] : []),
    `备份来自${backupLabel(data.backupSource)}`,
    `导出时间　${time}`,
    `备份范围　${backupRange(data.entries)}`,
    ...(copy ? ["将恢复到新手帐，原册保持不变。确认新建？"] : [
      `将替换　${backupLabel(backupBook())}`,
      `本机范围　${backupRange(state.entries)}`,
      "日期范围含空白页。整本恢复会覆盖本册现有内容，恢复前会在书架留存原册副本。确认恢复？",
    ]),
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
  const partial = state.partialBackupAt || missingBookMedia || collectMediaRefs(snapshot).size > 0;
  try {
    if (partial) {
      const reason = state.partialBackupAt ? "本册恢复自部分备份，有图片或手写缺失。" : "有图片或手写没有读全。";
      if (!confirm(`${reason}保留以前的完整备份，另存一份部分备份？`)) return;
      // Strip device-local pointers only from the downloadable copy.
      const copy = JSON.parse(JSON.stringify(snapshot, (key, value) =>
        isMediaRef(value, key) ? (STROKE_FIELDS.has(key) ? [] : "") : value));
      // The file can be renamed. Preserve the warning inside it, and keep
      // the time of the last *complete* export separate from this attempt.
      copy.backupSource.partialAt = lastExportedAt;
      copy.lastExportedAt = state.lastExportedAt;
      downloadJson(copy, filename.replace(".json", "-部分备份.json"));
      return reportBackup("已生成部分备份，请在下载中确认。缺失的图片或手写未包含，请保留原备份");
    }
    const json = downloadJson(snapshot, filename);
    latestBackup = { restoreId: state.restoreId, generatedAt: lastExportedAt, digest: backupDigest(json) };
  } catch {
    return reportBackup("备份文件生成失败，请检查设备空间，重试后再关闭页面");
  }
  reportBackup(`已生成备份（${now.toLocaleTimeString("zh-CN", { hour12: false })}），请在下载中确认。可在本次打开期间选择文件校验。`);
}

// Never spread a saved template into a shareable file. The public shape is a
// small allow-list; even a private template's name can identify its subject.
function sharedTemplate(template, withContent) {
  const mode = Object.hasOwn(MODE_TITLES, template.mode) ? template.mode : "daily";
  if (!withContent) return { source: "builtin", mode, name: MODE_TITLES[mode] };
  const metrics = template.metrics || {};
  return {
    source: "custom", mode, name: template.name, title: template.title,
    focus: template.focus, text: template.text, tags: template.tags, tasks: template.tasks,
    fragments: template.fragments,
    bullets: template.bullets?.map(({ type, text }) => ({ type, text })),
    metrics: { energy: metrics.energy, stress: metrics.stress, sleep: metrics.sleep },
  };
}

function exportTemplatePack() {
  const dialog = $("#templateExportDialog");
  const choices = $("#templateChoices");
  const contents = $("#templateWithContent");
  const preview = $("#templatePreview");
  const download = $("#downloadTemplates");
  const summary = $("#templateExportSummary");
  const mode = currentEntry().mode;
  const layouts = Object.entries(MODE_TITLES).map(([mode, name]) => ({ mode, name }));
  const templates = [...layouts, ...(state.customTemplates || [])];
  const boxes = templates.map((template, index) => {
    const layout = index < layouts.length;
    const current = layout && template.mode === mode;
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = current;
    label.append(box, `${current ? "当前版式 · " : layout ? "" : "我的模板 · "}${template.name}`);
    choices.append(label);
    return box;
  });
  const pack = {
    openpagesTemplatePack: TEMPLATE_PACK_VERSION, appVersion: APP_VERSION,
    name: "OpenPages template pack", exportedAt: new Date().toISOString(),
  };
  function refresh() {
    const selected = templates.filter((_, i) => boxes[i].checked);
    const hasCustom = boxes.slice(layouts.length).some(box => box.checked);
    contents.disabled = !hasCustom;
    const include = hasCustom && contents.checked;
    pack.templates = selected.map(template => sharedTemplate(template, include && !layouts.includes(template)));
    preview.textContent = JSON.stringify(pack, null, 2);
    download.disabled = !selected.length;
    summary.textContent = `已选 ${selected.length} 份 · ${include ? "含个人内容，请核对预览" : "仅版式，无私人内容"}`;
  }
  choices.onchange = () => {
    contents.checked = false;
    refresh();
  };
  contents.onchange = refresh;
  download.onclick = () => {
    try {
      downloadJson(pack, "openpages-template-pack.json");
      dialog.close();
      notify("已生成模板包，请在下载中确认");
    } catch {
      summary.textContent = "生成失败，请检查设备空间后重试";
    }
  };
  dialog.onclose = () => {
    choices.replaceChildren();
    preview.textContent = "";
    contents.checked = false;
    choices.onchange = contents.onchange = download.onclick = dialog.onclose = null;
  };
  refresh();
  dialog.showModal();
}

function normalizeImportedTemplate(template) {
  validateBackupPage(template, "模板", { template: true });
  const name = String(template.name || template.title || "导入模板").trim().slice(0, 40);
  return {
    id: crypto.randomUUID(),
    name,
    mode: Object.hasOwn(MODE_TITLES, template.mode) ? template.mode : "daily",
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
    metrics: { ...defaultMetrics(), ...template.metrics },
    importedAt: new Date().toISOString(),
  };
}

// Health and template imports replace one detached value. Do not report
// success until the same durable boundary as a normal save has been crossed.
function commitImportedField(field, previous, next) {
  if (missingBookMedia || (hasPendingChanges && !flushState()) ||
      state[field] !== previous || !isStoredSnapshot(lastStoredJournal)) return false;
  state[field] = next;
  try {
    commitJournalWrite(prepareJournalWrite());
  } catch {
    state[field] = previous;
    return false;
  }
  showSavedState(false);
  return true;
}

async function importTemplatePack(file) {
  if (!file) return;
  const book = state;
  const report = message => {
    const status = $("#templateImportStatus");
    if (status) status.textContent = message;
    notify(message);
  };
  let normalized;
  try {
    const imported = JSON.parse(await file.text());
    if (book !== state) return report("手帐已切换，请重新选择文件");
    if (imported?.date && imported.entry) return restoreBackup(imported);
    const templates = Array.isArray(imported) ? imported : imported.templates;
    if (!Array.isArray(templates) || !templates.length) throw new Error("empty template pack");
    if (templates.length + state.customTemplates.length > 48) {
      return report("导入后将超过 48 份模板，未改动现有模板。请分批选择导出");
    }
    normalized = templates.map(normalizeImportedTemplate);
  } catch {
    return report("模板包格式不完整，没有导入任何内容");
  }
  const previous = state.customTemplates;
  if (!commitImportedField("customTemplates", previous, [...normalized, ...previous])) {
    return report("未能保存导入的模板。请检查本机空间及其他窗口，原有模板已保留");
  }
  journalLayouts.renderCustomTemplates();
  report(`已导入 ${normalized.length} 个模板`);
}

function reportBackup(message) {
  const status = $("#backupStatus");
  if (status) status.textContent = message;
  notify(message);
}

function backupReadError(error) {
  const path = error instanceof BackupFormatError ? `（${error.message.slice(0, 100)}）` : "";
  return reportBackup(`备份格式不完整${path}，未改动本册。请检查文件后再试`);
}

function renderRestoredBook() {
  journalAppearance.applyGlobalSettings();
  loadEntryIntoForm();
  renderPackShelf();
  renderRibbon();
  renderTrash();
  renderBackupStatus();
}

// A legacy import replaces the entire date. Only accept an exact, solitary
// default diary, with matching live and saved copies. Never infer permission
// to replace a page from the looser search/index content test.
function canImportDay(book, key) {
  const entry = book.entries[key];
  if (book.health?.summaries?.[key]) return false;
  if (!entry) return true;
  const { pageGroups, activePageGroup, lastPageGroupByScope, ...live } = entry;
  if (activePageGroup !== 0 || pageGroups?.length !== 1) return false;
  const [page] = pageGroups;
  // The paper picker also updates book defaults. Compare with factory
  // defaults so a just-customized sheet cannot pass as untouched.
  const blank = createEntry(key, {});
  return samePageValue(live, blank)
    && samePageValue(lastPageGroupByScope, { day: page.id })
    && samePageValue(page, capturePageGroup(blank, page));
}

async function restoreBackup(data, target) {
  const singleDay = data?.date != null && data?.entry != null;
  try {
    validateBackup(data, singleDay);
    if (!singleDay) normalizeState(data);
  } catch (error) {
    return backupReadError(error);
  }
  settlePageTurn();
  syncEntryFromForm();
  if (hasPendingChanges && !flushState()) return reportBackup("本册还没保存好，请保存成功后再导入");
  const original = state;
  const baseline = lastStoredJournal;
  if (!isStoredSnapshot(baseline)) return reportBackup("本机手帐已变更或无法读取，请核对当前记录后再导入");
  if (singleDay) {
    if (missingBookMedia) return reportBackup("本册的图片或手写尚未读全，请刷新重试，或新建手帐再导入日页");
    if (!canImportDay(original, data.date)) {
      return reportBackup(`${data.date} 已有记录、计划或自定义页面，原页已保留。请新建一本手帐再导入日页`);
    }
  }
  const copy = !singleDay && target !== "current";
  const message = singleDay ? `把 ${data.date} 的手帐页导入${backupLabel(backupBook())}？不导入健康数据，其他日期不变。` :
    backupConfirmation(data, copy);
  if (!confirm(message)) return reportBackup("已取消导入，原册不变");
  const partial = data.backupSource?.partialAt || data.partialBackupAt;
  const sourceName = data.backupSource?.name;
  delete data.backupSource;
  const candidate = singleDay
    ? { ...original, entries: { ...original.entries, [data.date]: data.entry }, selectedDate: data.date, calendarFocusDate: data.date }
    : data;
  if (!singleDay) {
    candidate.restoreId = crypto.randomUUID();
    if (partial) candidate.partialBackupAt = partial;
  }
  candidate.unlockedPacks = [...new Set([...(candidate.unlockedPacks || []), ...(original.unlockedPacks || []), ...readStoredPacks()])];

  // Each book owns a different media database. Fork from hydrated data with
  // inline media, never the compact localStorage record of the source book.
  if (copy) {
    try {
      const book = journalNotebooks.restoreCopy(typeof sourceName === "string" ? sourceName : "导入手帐", JSON.stringify(candidate));
      reportBackup(`${partial ? "部分备份" : "备份"}已恢复到新册「${book.name}」，原册保留在书架`);
      journalNotebooks.visit(book.id);
    } catch {
      reportBackup("无法新建手帐，请检查本机存储空间和书架。原册未被替换");
    }
    return;
  }

  // Stage media first. Keep the original book visible and its stored references
  // intact until the IndexedDB transaction completes and the text fits on disk.
  const oldSelection = selectedStickerId;
  try {
    const { pending } = serializeStateForStorage(candidate);
    if (pending.size) await storeMediaBatch(pending);
    if (state !== original || hasPendingChanges || lastStoredJournal !== baseline || !isStoredSnapshot(baseline)) {
      scheduleMediaCleanup();
      return reportBackup("导入期间手帐有新的改动，已暂停导入。请核对后重试");
    }
    if (!singleDay) {
      if (missingBookMedia || collectMediaRefs(original).size) {
        scheduleMediaCleanup();
        return reportBackup("原册有图片或手写未读全，无法留存副本。请选择恢复到新手帐");
      }
      try {
        journalNotebooks.restoreCopy(`恢复前 · ${backupBook().name}`, JSON.stringify(original));
      } catch {
        scheduleMediaCleanup();
        return reportBackup("无法留存原册副本，请检查本机存储空间。原手帐已保留");
      }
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
    return reportBackup("未能导入，原手帐已保留。请检查文件和本机存储空间");
  }
  showSavedState(true);
  if (!singleDay) {
    latestBackup = null;
    markHistory.length = markFuture.length = 0;
    autoVersionTimes.clear();
  }
  syncUnlockedPacks();
  if (partial) return reportBackup("已导入部分备份，缺少的图片或手写未恢复");
  reportBackup(singleDay ? "已导入日页并保存到本机" : "已恢复整本手帐并保存到本机");
}

async function importData(file) {
  if (!file) return;
  const book = state;
  const select = $("#backupTarget");
  const target = select?.value;
  // Explicit overwrite is a one-time choice; a second import defaults to a copy.
  if (select) select.value = "copy";
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return reportBackup("无法读取这份备份，本册没有改动");
  }
  if (state !== book) return reportBackup("手帐已切换或更新，请重新选择文件");
  return restoreBackup(data, target);
}

function bindBackupControls() {
  elements.exportTemplatePackButton.addEventListener("click", exportTemplatePack);
  bindFileInput(elements.templatePackInput, importTemplatePack);

  elements.exportButton.addEventListener("click", exportData);
  bindFileInput(elements.importInput, importData);
  elements.importInput.addEventListener("cancel", () => { $("#backupTarget").value = "copy"; });
  bindFileInput($("#verifyBackupInput"), verifyBackup);
}
