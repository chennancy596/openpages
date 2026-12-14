// The top bar names the date in the app's own format; the native date field differs by
// browser and system language (e.g. 16/10/2026), so it stays underneath as the picker.
function renderTopDate() {
  if (!elements.topDateText) return;
  const key = calendarFocusKey();
  const date = parseDate(key);
  const scope = pageScopeForMode(currentEntry().mode);
  const year = key.slice(0, 4) === todayKey().slice(0, 4) ? "" : `${date.getFullYear()}年`;
  let text = `${year}${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAY_NAMES[date.getDay()].replace("星期", "周")}`;
  if (scope === "month") text = `${date.getFullYear()}年${date.getMonth() + 1}月`;
  const weekStart = scope === "week" ? calendarStorageKey("week", key) : null;
  if (weekStart) text = `${year}${weekRangeText(weekStart)}`;
  elements.topDateText.textContent = text;
  // The full date remains available in the native picker and on the paper.
  const month = date.getMonth() + 1;
  const compact = weekStart ? `${Number(weekStart.slice(5, 7))}/${Number(weekStart.slice(8))}起` :
    scope === "month" ? `${date.getFullYear()}/${month}` : `${month}/${date.getDate()}`;
  elements.topDateText.dataset.compact = compact;
  elements.topDateText.dataset.short = scope === "day" ? `${month}月${date.getDate()}日` : compact;
  elements.topDateText.title = text;
  if (elements.todayButton) {
    const onToday = calendarStorageKey(scope, key) === calendarStorageKey(scope, todayKey());
    elements.todayButton.hidden = onToday;
    if (elements.footerTodayButton) elements.footerTodayButton.hidden = onToday;
  }
}

function goToToday() {
  settlePageTurn();
  const scope = pageScopeForMode(currentEntry().mode);
  navigateToCalendarPage(todayKey(), scope);
}

function formatDateLabel(key) {
  const date = parseDate(key);
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(date);
}

function setView(view) {
  pulsePage();
  elements.body.dataset.view = view;
  const titles = {
    today: "今日手帐",
    planner: "周计划",
    library: "素材库",
    open: "设置与数据",
  };
  elements.pageHeading.textContent = titles[view] || titles.today;
  if (view === "today") renderCalendarScaleNavigation();

  $$("[data-view-target]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.viewTarget === view);
  });

  if (view === "library") openMobilePanel("stickers");
  if (view === "open") openMobilePanel("open");
}

function loadEntryIntoForm() {
  const entry = currentEntry();
  restoreEntryDrafts(entry);
  const focusedDate = calendarFocusKey();
  elements.datePicker.value = focusedDate;
  elements.topDatePicker.value = focusedDate;
  renderTopDate();
  elements.entryTitle.value = entry.title;
  elements.moodSelect.value = entry.mood || "";
  elements.journalEditor.innerHTML = sanitizeEditorHtml(entry.html || "");
  refreshEditorHint();
  // A page with nothing written is truly empty, not an empty paragraph the caret cannot enter.
  if (elements.journalEditor.classList.contains("is-blank")) elements.journalEditor.replaceChildren();
  elements.journalText.value = entry.text || "";
  elements.focusInput.value = entry.focus;
  elements.modeFocusInput.value = entry.focus;
  elements.dateLabel.textContent = formatDateLabel(state.selectedDate);
  renderPageGroupNavigation();
  renderCalendar();
  renderTasks();
  renderHabits();
  renderWeek();
  renderTags();
  renderFragments();
  renderBullets();
  renderPhotos();
  journalHealth.renderMetrics();
  journalHealth.renderHealth();
  renderStamp();
  journalLayouts.renderMode();
  setMobilePage(defaultMobilePage(entry.mode));
  journalAppearance.renderPageAppearance();
  renderDayPageShelf();
  renderLinkedPlans();
  renderOnThisDay();
  journalLayouts.renderCustomTemplates();
  journalStickers.renderStickers();
  scheduleStats();
  reviewPanel.renderSearch();
  journalHealth.renderPlusPanel();
  renderPageHistory();
  renderMood();
  renderDailyPrompt();
  renderToolDock();
  journalInk.restoreInk();
}

// A day entry can also hold the week or month plan that starts on it. Navigation, counts and
// page numbers only cover pages of the kind being shown, so a diary never turns into a plan.
function scopedGroupIndexes(entry, scope) {
  return entry.pageGroups
    .map((group, index) => (pageScopeForMode(group.mode) === scope ? index : -1))
    .filter((index) => index >= 0);
}

// Each page group is a spread of two numbered pages: position 0 is pages 1–2.
function pageRangeLabel(position) {
  return `${position * 2 + 1}–${position * 2 + 2}`;
}

function stepPageGroup(step) {
  const entry = currentEntry();
  const index = entry.activePageGroup || 0;
  const scoped = scopedGroupIndexes(entry, pageScopeForMode(entry.pageGroups[index]?.mode || entry.mode));
  const target = scoped[scoped.indexOf(index) + step];
  if (target !== undefined) selectPageGroup(target);
}

// CJK characters count one each, other scripts count by word, as in most Chinese editors.
function countWords(text) {
  const cjk = /[\u3400-\u9fff\uf900-\ufaff]/g;
  const characters = (text.match(cjk) || []).length;
  const words = (text.replace(cjk, " ").match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;
  return characters + words;
}

function renderSpreadScope(scope = pageScopeForMode(currentEntry().mode)) {
  if (!elements.spreadScopeLabel) return;
  const date = parseDate(state.selectedDate);
  const label = scope === "month" ? `${date.getMonth() + 1}月计划` : scope === "week" ? "本周计划" : `${date.getMonth() + 1}月${date.getDate()}日`;
  const words = countWords(currentEntry().text || "");
  // On phones the top bar already shows the date, so the footer keeps only the count there.
  elements.spreadScopeLabel.innerHTML = `<span class="spread-scope__date">${escapeHtml(label)}</span>${words ? `<span class="spread-scope__words">${words} 字</span>` : ""}`;
}

function renderPageGroupNavigation() {
  const entry = currentEntry();
  const index = entry.activePageGroup || 0;
  const mode = entry.pageGroups[index]?.mode || entry.mode || "daily";
  const scope = pageScopeForMode(mode);
  const scoped = scopedGroupIndexes(entry, scope);
  const position = Math.max(0, scoped.indexOf(index));
  const total = Math.max(1, scoped.length);
  const leftPage = position * 2 + 1;
  const rightPage = leftPage + 1;
  renderSpreadScope(scope);
  if (elements.spreadPosition) {
    const label = LAYOUT_LABELS[mode] || MODE_COPY[mode]?.editorLabel || "自由内页";
    elements.spreadPosition.textContent = `${pageRangeLabel(position)} / ${total * 2} 页`;
    elements.spreadPosition.title = label;
  }

  if (elements.leftPageNumber) elements.leftPageNumber.textContent = String(leftPage).padStart(3, "0");
  if (elements.rightPageNumber) elements.rightPageNumber.textContent = String(rightPage).padStart(3, "0");
  if (elements.prevSpreadButton) elements.prevSpreadButton.disabled = position === 0;
  if (elements.nextSpreadButton) elements.nextSpreadButton.disabled = position >= total - 1;
  if (elements.addSpreadButton) {
    // Plans are one spread per week or month; adding pages belongs to diary days.
    elements.addSpreadButton.hidden = scope !== "day";
    elements.addSpreadButton.disabled = false;
    elements.addSpreadButton.setAttribute("aria-label", `在后面续两页，当前第 ${pageRangeLabel(position)} 页，共 ${total * 2} 页`);
  }
  if (elements.bookmarkPageButton) {
    const label = entry.bookmarked ? "移除当前内页书签" : "为当前内页添加书签";
    elements.bookmarkPageButton.setAttribute("aria-pressed", String(Boolean(entry.bookmarked)));
    elements.bookmarkPageButton.setAttribute("aria-label", label);
    elements.bookmarkPageButton.title = label;
    elements.bookmarkPageButton.disabled = pageTurnInProgress;
  }
}

function togglePageBookmark() {
  currentEntry().bookmarked = !currentEntry().bookmarked;
  persistState();
  renderPageGroupNavigation();
  reviewPanel.renderSearch();
  scheduleStats();
  notify(currentEntry().bookmarked ? "已夹入书签" : "已移除书签");
}

function linkedPlansForDate(key) {
  const links = [];
  for (const scale of ["week", "month"]) {
    const sourceKey = calendarStorageKey(scale, key);
    const source = state.entries[sourceKey];
    if (!source) continue;
    pageGroupsForRead(source, sourceKey).forEach((group, index) => {
      if (pageScopeForMode(group.mode) !== scale) return;
      const text = scale === "week" ? group.week?.[key] : group.modules?.monthly?.priorities;
      if (String(text || "").trim()) links.push({ key: sourceKey, index, scale, text: String(text) });
    });
  }
  return links;
}

function renderLinkedPlans() {
  if (!elements.linkedPlans) return;
  const originKey = state.selectedDate;
  const links = pageScopeForMode(currentEntry().mode) === "day" ? linkedPlansForDate(state.selectedDate) : [];
  elements.linkedPlans.hidden = !links.length;
  elements.linkedPlansMeta.textContent = links.length ? `${links.length} 条` : "";
  elements.linkedPlansList.replaceChildren();
  links.forEach(({ key, index, scale, text }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = `<small>${scale === "week" ? "周计划 · 当天安排" : "月计划 · 本月重点"}</small><span>${escapeHtml(text)}</span><svg aria-hidden="true"><use href="#icon-redo"></use></svg>`;
    button.title = scale === "week" ? "打开原周计划" : "打开原月计划";
    button.addEventListener("click", () => openPageGroupForDate(key, index, { focusDate: originKey }));
    elements.linkedPlansList.append(button);
  });
}

// Day One style "On this day": earlier years' day pages for the same date, only when they have content.
function onThisDayPages(key) {
  const selected = parseDate(key);
  const pages = [];
  for (let offset = 1; offset <= 10; offset += 1) {
    const date = new Date(selected);
    date.setFullYear(selected.getFullYear() - offset);
    if (date.getDate() !== selected.getDate()) continue;
    const pastKey = toDateKey(date);
    const entry = state.entries[pastKey];
    if (!entry) continue;
    const index = pageGroupsForRead(entry, pastKey).findIndex((group) => pageScopeForMode(group.mode) === "day" && hasUserContent(group, pastKey));
    if (index < 0) continue;
    const group = entry.pageGroups[index];
    const text = plainTextFromHtml(group.html || "").trim() || group.text?.trim() || group.focus?.trim() || "";
    const excerpt = text.replace(/\s+/g, " ").slice(0, 80) || (group.photos?.length ? `${group.photos.length} 张照片` : group.strokes?.length ? "手写记录" : "");
    pages.push({ key: pastKey, index, years: offset, title: group.title || "", excerpt });
  }
  return pages;
}

function renderOnThisDay() {
  if (!elements.onThisDay) return;
  const pages = pageScopeForMode(currentEntry().mode) === "day" ? onThisDayPages(state.selectedDate) : [];
  elements.onThisDay.hidden = !pages.length;
  elements.onThisDayMeta.textContent = pages.length ? `${pages.length} 年` : "";
  elements.onThisDayList.replaceChildren();
  pages.forEach(({ key, index, years, title, excerpt }) => {
    const button = document.createElement("button");
    button.type = "button";
    const then = parseDate(key);
    button.innerHTML = `<small>${years} 年前 · ${then.getFullYear()}年 ${WEEKDAY_NAMES[then.getDay()]}</small><span>${escapeHtml(excerpt || title || "打开那一天")}</span><svg aria-hidden="true"><use href="#icon-redo"></use></svg>`;
    button.title = `打开${shortDateLabel(key)}的日页`;
    button.addEventListener("click", () => {
      elements.onThisDay.open = false;
      openPageGroupForDate(key, index);
    });
    elements.onThisDayList.append(button);
  });
}

function renderDayPageShelf() {
  if (!elements.dayPageShelfList || !elements.dayPageShelfMeta) return;
  const key = calendarStorageKey("day", calendarFocusKey());
  const date = parseDate(key);
  const entry = state.entries[key];
  elements.dayPageShelfList.replaceChildren();
  if (elements.recordPageCategory) {
    elements.recordPageCategory.textContent = `追加到 ${date.getMonth() + 1}月${date.getDate()}日`;
  }
  if (!entry) {
    elements.dayPageShelfMeta.textContent = `${date.getMonth() + 1}月${date.getDate()}日 · 还没有内页`;
    const empty = document.createElement("span");
    empty.className = "day-page-shelf__empty";
    empty.textContent = "还没有记录内页";
    elements.dayPageShelfList.append(empty);
    return;
  }

  normalizeEntry(entry, key);
  const dayPages = entry.pageGroups
    .map((group, index) => ({ group, index }))
    .filter(({ group }) => pageScopeForMode(group.mode) === "day");
  elements.dayPageShelfMeta.textContent = `${date.getMonth() + 1}月${date.getDate()}日 · 共 ${dayPages.length * 2} 页`;
  dayPages.forEach(({ group, index }, shelfIndex) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day-page-shelf__item";
    button.classList.toggle("is-active", key === state.selectedDate && index === (entry.activePageGroup || 0));
    const label = LAYOUT_LABELS[group.mode] || MODE_COPY[group.mode]?.editorLabel || "自由内页";
    button.innerHTML = `<span>${pageRangeLabel(shelfIndex)}</span><strong>${escapeHtml(label)}</strong>`;
    button.setAttribute("aria-label", `打开${shortDateLabel(key)}的${label}`);
    button.addEventListener("click", () => openPageGroupForDate(key, index));
    elements.dayPageShelfList.append(button);
  });
}

function renderStamp() {
  const entry = currentEntry();
  const stampMap = {
    sunny: "晴",
    calm: "静",
    busy: "忙",
    tired: "休",
    spark: "灵",
    low: "雨",
    tense: "紧",
  };
  elements.dailyStampIcon.textContent = entry.stamp || stampMap[entry.mood] || "印";
  elements.dailyStampButton.classList.toggle("is-stamped", Boolean(entry.stamp));
}

function applyDailyStamp() {
  const entry = currentEntry();
  const options = ["晴", "静", "书", "行", "休", "灵", "毕"];
  const current = options.indexOf(entry.stamp);
  entry.stamp = options[(current + 1) % options.length];
  renderStamp();
  scheduleStats();
  notify(`已盖今日印章：${entry.stamp}`);
  persistState();
}

function migrateOpenTasks() {
  const entry = currentEntry();
  const openTasks = entry.tasks.filter(isPendingTask);
  if (!openTasks.length) {
    elements.workflowNote.textContent = "今天没有未完成任务。";
    notify("今天没有需要迁移的任务");
    return;
  }
  const next = parseDate(state.selectedDate);
  next.setDate(next.getDate() + 1);
  const nextKey = toDateKey(next);
  // The active spread tomorrow may be a plan. Add tasks to its diary
  // without changing the page the writer has selected for that date.
  const { entry: tomorrow, index } = ensureCalendarPage(nextKey, "day", { dailyOnly: true });
  const target = tomorrow.pageGroups[index];
  const known = new Set(tomorrow.pageGroups.filter(group => group.mode === "daily")
    .flatMap(group => group.tasks.filter(isUserTask).map(task => task.text)));
  const added = [];
  for (const task of openTasks) {
    if (known.has(task.text)) continue;
    known.add(task.text);
    added.push({ id: crypto.randomUUID(), text: task.text, done: false, migratedFrom: state.selectedDate });
  }
  if (!added.length) {
    elements.workflowNote.textContent = "明天的日页里已经有这些任务了。";
    return notify("任务已在明天的日页里");
  }
  target.tasks.push(...added);
  if (index === tomorrow.activePageGroup) tomorrow.tasks = clonePageValue(target.tasks);
  dirtyEntryKeys.add(nextKey);
  entry.fragments.unshift({
    id: crypto.randomUUID(),
    text: `${added.length} 个未完成待办已复制到${shortDateLabel(nextKey)}`,
    createdAt: new Date().toISOString(),
  });
  elements.workflowNote.textContent = `已把 ${added.length} 个待办复制到${shortDateLabel(nextKey)}。`;
  renderFragments();
  renderCalendar();
  const targetId = target.id;
  notify(`已复制 ${added.length} 个待办到明天`, {
    label: "查看明天",
    run() {
      // The destination can move while this action is visible.
      const groups = state.entries[nextKey]?.pageGroups;
      const position = groups?.findIndex(group => group.id === targetId) ?? -1;
      if (position < 0) return notify("明天的日页已更改，请在回看中查找");
      const task = pendingTarget(groups[position], added[0].id);
      openReviewPage(nextKey, position, task);
    },
  });
  persistState();
}

function calendarFocusKey() {
  return state.calendarFocusDate || state.selectedDate || todayKey();
}

function calendarStorageKey(scale, focusKey = calendarFocusKey()) {
  const date = parseDate(focusKey);
  if (scale === "month") {
    date.setDate(1);
    return toDateKey(date);
  }
  if (scale === "week") return toDateKey(startOfWeek(date));
  return toDateKey(date);
}

function createCalendarPage(key, mode, appearance = {}) {
  const fresh = createEntry(key);
  fresh.mode = mode;
  journalLayouts.fillEntryFromTemplate(fresh, modePreset(mode));
  const date = parseDate(key);
  if (mode === "monthly") fresh.title = `${date.getFullYear()}年${date.getMonth() + 1}月 · 月计划`;
  if (mode === "weekly") fresh.title = defaultWeekTitle(key);
  if (mode === "daily") fresh.title = defaultDayTitle(key);
  fresh.pageStyle = mode === "monthly" ? "grid" : mode === "weekly" ? "line" : appearance.pageStyle || state.pageStyle || "dot";
  fresh.pagePalette = appearance.pagePalette || "shiro";
  fresh.pageAccent = appearance.pageAccent || PAGE_PALETTES[fresh.pagePalette] || PAGE_PALETTES.shiro;
  fresh.pageIllustration = appearance.pageIllustration || state.pageIllustration || "botanical";
  return fresh;
}

function ensureCalendarPage(key, scale, { dailyOnly = false } = {}) {
  const mode = { month: "monthly", week: "weekly", day: "daily" }[scale] || "daily";
  const existing = state.entries[key];
  if (!existing) {
    const appearance = state.entries[state.selectedDate] || {};
    const fresh = createCalendarPage(key, mode, appearance);
    state.entries[key] = fresh;
    normalizeEntry(fresh, key);
    return { entry: fresh, index: 0 };
  }

  normalizeEntry(existing, key);
  syncPageGroup(existing, key);
  let index = findPageGroupForScale(existing, scale, key);
  // Reading and travel layouts count as day pages but hide the task list.
  if (dailyOnly && existing.pageGroups[index]?.mode !== "daily") {
    index = findLastPageGroupIndex(existing, group => group.mode === "daily");
  }
  if (index < 0) {
    const fresh = createCalendarPage(key, mode, existing);
    existing.pageGroups.push(capturePageGroup(fresh));
    index = existing.pageGroups.length - 1;
  }
  return { entry: existing, index };
}

function openPageGroupForDate(key, index, options = {}) {
  settlePageTurn();
  if (!key) return;
  syncEntryFromForm();
  const entry = state.entries[key];
  if (!entry) return;
  normalizeEntry(entry, key);
  const target = Math.min(Math.max(index, 0), entry.pageGroups.length - 1);
  state.calendarFocusDate = options.focusDate || key;
  showCalendarSpread(key, entry, target);
  closeMobilePanel();
}

function navigateToCalendarPage(focusKey, scale = "day") {
  settlePageTurn();
  if (!focusKey) return;
  syncEntryFromForm();
  state.calendarFocusDate = focusKey;
  const key = calendarStorageKey(scale, focusKey);
  const { entry, index } = ensureCalendarPage(key, scale);
  showCalendarSpread(key, entry, index);
}

function showCalendarSpread(key, entry, index) {
  if (key !== state.selectedDate) {
    entry.activePageGroup = index;
    applyPageGroup(entry, entry.pageGroups[index], key);
    selectDate(key);
  } else if (entry.activePageGroup !== index) {
    selectPageGroup(index);
  } else {
    applyPageGroup(entry, entry.pageGroups[index], key);
    loadEntryIntoForm();
    persistState();
  }
}

function openCalendarScale(scale) {
  navigateToCalendarPage(calendarFocusKey(), scale);
}

function renderCalendarScaleNavigation(mode = currentEntry().mode) {
  const scale = pageScopeForMode(mode);
  elements.calendarScaleButtons.forEach((button) => {
    const active = button.dataset.calendarScale === scale;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const labels = {
    month: ["上个月", "下个月", "月计划"],
    week: ["上一周", "下一周", "周计划"],
    day: ["前一天", "后一天", "今日手帐"],
  }[scale];
  elements.prevDayButton.title = labels[0];
  elements.prevDayButton.setAttribute("aria-label", labels[0]);
  elements.nextDayButton.title = labels[1];
  elements.nextDayButton.setAttribute("aria-label", labels[1]);
  if (elements.body.dataset.view === "today") elements.pageHeading.textContent = labels[2];
}

function renderCalendar() {
  const focusKey = calendarFocusKey();
  const selected = parseDate(focusKey);
  const year = selected.getFullYear();
  const month = selected.getMonth();
  elements.miniMonthTitle.textContent = `${year}.${String(month + 1).padStart(2, "0")}`;
  elements.miniDays.innerHTML = "";

  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - offset);

  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = toDateKey(date);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = date.getDate();
    button.classList.toggle("is-current", key === focusKey);
    button.classList.toggle("has-entry", Boolean(state.entries[key] && hasMeaningfulContent(state.entries[key], key)));
    button.classList.toggle("is-muted", date.getMonth() !== month);
    button.addEventListener("click", () => {
      navigateToCalendarPage(key, "day");
    });
    elements.miniDays.append(button);
  }
}

function renderWeek() {
  const entry = currentEntry();
  const start = startOfWeek(parseDate(state.selectedDate));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const focusKey = calendarFocusKey();
  if (elements.weekRangeLabel) {
    elements.weekRangeLabel.textContent = weekRangeText(toDateKey(start));
  }
  elements.weekGrid.innerHTML = "";

  WEEKDAYS.forEach((weekday, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = toDateKey(date);
    const card = document.createElement("div");
    card.className = "week-day";
    if (key === focusKey) card.classList.add("is-current");
    // Planner convention: Saturday in blue, Sunday in red.
    if (date.getDay() === 6) card.classList.add("is-saturday");
    if (date.getDay() === 0) card.classList.add("is-sunday");
    const dayEntry = state.entries[key];
    let linkedPageCount = 0;
    let linkedExcerpt = "";
    let firstLinked = null;
    if (dayEntry) {
      const groups = pageGroupsForRead(dayEntry, key);
      card.classList.toggle("has-entry", groups.some(group => hasUserContent(group, key)));
      const linkedPages = groups
        .map((group, pageIndex) => ({ group, pageIndex }))
        .filter(({ group }) => pageScopeForMode(group.mode) === "day" && hasUserContent(group, key));
      linkedPageCount = linkedPages.length;
      firstLinked = linkedPages[0];
      linkedExcerpt = firstLinked ? pageGroupExcerpt(firstLinked.group) : "";
    }

    const title = document.createElement("button");
    title.type = "button";
    title.className = "week-day__date";
    title.setAttribute("aria-label", `打开${shortDateLabel(key)}的日页`);
    const dayLabel = document.createElement("span");
    dayLabel.textContent = weekday;
    const dateLabel = document.createElement("small");
    // The day of the month, large; the month is in the page's head.
    dateLabel.textContent = String(date.getDate());
    title.append(dayLabel, dateLabel);
    title.addEventListener("click", () => navigateToCalendarPage(key, "day"));

    const textarea = document.createElement("textarea");
    textarea.rows = 1;
    textarea.setAttribute("aria-label", `${shortDateLabel(key)}的安排`);
    textarea.placeholder = "安排、约定或留白";
    textarea.value = entry.week[key] || "";
    textarea.addEventListener("input", () => {
      entry.week[key] = textarea.value;
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
      persistState();
      scheduleStats();
      reviewPanel.renderSearch();
    });
    requestAnimationFrame(() => {
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
    });

    card.append(title, textarea);
    if (linkedPageCount) {
      const linked = document.createElement("button");
      linked.type = "button";
      linked.className = "week-day__linked";
      linked.innerHTML = "日记 ›";
      linked.title = linkedExcerpt ? `当天记录：${linkedExcerpt}` : "打开当天内页";
      linked.setAttribute("aria-label", `打开${shortDateLabel(key)}的日记${linkedExcerpt ? `：${linkedExcerpt}` : ""}`);
      linked.addEventListener("click", () => openPageGroupForDate(key, firstLinked.pageIndex));
      card.append(linked);
    }
    elements.weekGrid.append(card);
  });
}

function bindCalendarControls() {
  elements.openCoverButton?.addEventListener("click", openNotebook);
  $$("[data-view-target]").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.viewTarget));
  });

  elements.datePicker.addEventListener("change", () => {
    if (!elements.datePicker.value) return;
    navigateToCalendarPage(elements.datePicker.value, "day");
  });
  // Clicking anywhere on the date opens the calendar, not just the small native icon.
  elements.topDatePicker.addEventListener("click", () => {
    try {
      elements.topDatePicker.showPicker?.();
    } catch {
      // Without showPicker the browser's own date field handles the click.
    }
  });
  elements.saveDetails?.addEventListener("toggle", () => {
    if (elements.saveDetails.open) renderStorageInfo();
  });
  elements.todayButton?.addEventListener("click", goToToday);
  elements.footerTodayButton?.addEventListener("click", goToToday);
  elements.topDatePicker.addEventListener("change", () => {
    if (!elements.topDatePicker.value) return;
    navigateToCalendarPage(elements.topDatePicker.value, "day");
  });
  elements.calendarScaleButtons.forEach((button) => {
    button.addEventListener("click", () => openCalendarScale(button.dataset.calendarScale));
  });
  elements.prevDayButton.addEventListener("click", () => shiftDate(-1));
  elements.nextDayButton.addEventListener("click", () => shiftDate(1));
  elements.prevSpreadButton.addEventListener("click", () => stepPageGroup(-1));
  elements.nextSpreadButton.addEventListener("click", () => stepPageGroup(1));
  elements.addSpreadButton.addEventListener("click", addPageGroup);
  elements.dailyStampButton.addEventListener("click", applyDailyStamp);
  elements.migrateTasksButton.addEventListener("click", migrateOpenTasks);
}
