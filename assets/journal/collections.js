// Built-in templates give a page its structure (layout, fields, paper and prompts), never content:
// no pre-written text, focus line, tags, tasks or notes, so an unused page stays an empty page.
// The guidance they used to write into the page lives in each mode's placeholder and prompts.
const MODE_TITLES = Object.freeze({
  daily: "一日一页",
  bullet: "子弹笔记",
  weekly: "周计划",
  memory: "记忆拼贴",
  mood: "情绪追踪",
  monthly: "月计划",
  reading: "阅读手帐",
  travel: "旅行手帐",
  fiveyear: "同日五年",
});

// Each template owns its lists. Changes to one page must never seed the next.
function modePreset(mode) {
  if (!Object.hasOwn(MODE_TITLES, mode)) return null;
  return {
    title: MODE_TITLES[mode], focus: "", text: "",
    tags: [], tasks: [], fragments: [], bullets: [], photos: [],
    metrics: defaultMetrics(),
  };
}

function modePresets() {
  return Object.fromEntries(Object.keys(MODE_TITLES).map(mode => [mode, modePreset(mode)]));
}

const journalLayouts = (() => {
  function applyModeTemplate(mode, template) {
    settlePageTurn();
    const usesBuiltIn = !template;
    template = template || modePreset(mode);
    if (!template) return;
    if (usesBuiltIn && CALENDAR_PAGE_MODES.has(mode)) {
      openCalendarScale(mode === "monthly" ? "month" : "week");
      return;
    }
    if (usesBuiltIn && pageScopeForMode(mode) === "day") {
      // A day page is titled by its date; the layout name is shown wherever the page is listed.
      template = { ...template, title: defaultDayTitle(calendarStorageKey("day", calendarFocusKey())) };
    }
    syncEntryFromForm();
    const sourceAppearance = currentEntry();
    const targetKey = calendarStorageKey("day", calendarFocusKey());
    if (!state.entries[targetKey]) state.entries[targetKey] = createEntry(targetKey);
    const entry = state.entries[targetKey];
    normalizeEntry(entry, targetKey);
    syncPageGroup(entry, targetKey);

    const activeIndex = entry.activePageGroup || 0;
    const activeGroup = entry.pageGroups[activeIndex];
    if (
      usesBuiltIn &&
      targetKey === state.selectedDate &&
      pageScopeForMode(activeGroup?.mode) === "day" &&
      (activeGroup?.mode || "daily") === mode
    ) {
      setView("today");
      closeMobilePanel();
      notify(`${LAYOUT_LABELS[mode] || template.title}已经在当前页`);
      return;
    }

    let index = entry.pageGroups.findIndex(
      (group) => pageScopeForMode(group.mode) === "day" && !hasUserContent(group, targetKey),
    );
    const fresh = createEntry(targetKey);
    fresh.mode = mode;
    const suggestedAppearance = usesBuiltIn ? TEMPLATE_APPEARANCES[mode] || {} : {};
    fresh.pageStyle = suggestedAppearance.pageStyle || sourceAppearance.pageStyle || state.pageStyle || "dot";
    fresh.pagePalette = suggestedAppearance.pagePalette || sourceAppearance.pagePalette || "shiro";
    fresh.pageAccent = suggestedAppearance.pagePalette
      ? PAGE_PALETTES[fresh.pagePalette]
      : sourceAppearance.pageAccent || PAGE_PALETTES[fresh.pagePalette] || PAGE_PALETTES.shiro;
    fresh.pageIllustration = suggestedAppearance.pageIllustration || sourceAppearance.pageIllustration || state.pageIllustration || "botanical";
    fillEntryFromTemplate(fresh, template);

    const appended = index < 0;
    const previousId = activeGroup.id;
    if (appended) {
      entry.pageGroups.push(capturePageGroup(fresh));
      index = entry.pageGroups.length - 1;
    } else {
      entry.pageGroups[index] = capturePageGroup(fresh, entry.pageGroups[index]);
    }
    entry.activePageGroup = index;
    applyPageGroup(entry, entry.pageGroups[index], targetKey);
    state.calendarFocusDate = targetKey;

    if (targetKey === state.selectedDate) {
      loadEntryIntoForm();
      setView("today");
      persistState();
      flushState();
    } else {
      selectDate(targetKey);
    }
    closeMobilePanel();
    // Say what happened: a written page is never replaced, so the layout arrives as new pages after it.
    const label = usesBuiltIn ? LAYOUT_LABELS[mode] || MODE_TITLES[mode] : template.name || template.title;
    const day = parseDate(targetKey);
    const where = targetKey === todayKey() ? "" : `${day.getMonth() + 1}月${day.getDate()}日 · `;
    if (!appended) {
      notify(`${where}这一页已换成「${label}」`);
      return;
    }
    const added = entry.pageGroups[index];
    const snapshot = JSON.stringify(added);
    notify(`${where}已在后面续两页「${label}」`, {
      label: "撤销",
      run: () => undoAddedSpread(targetKey, added.id, previousId, snapshot),
    });
  }

  // A toast can outlive the entry object (another window can replace it).
  // Only remove the exact, untouched spread created by this action.
  function undoAddedSpread(key, addedId, previousId, snapshot) {
    settlePageTurn();
    syncEntryFromForm();
    const entry = state.entries[key];
    if (!entry || entry.pageGroups.length < 2) return;
    const groups = pageGroupsForRead(entry, key);
    const index = groups.findIndex(group => group.id === addedId);
    if (index < 0) return;
    if (JSON.stringify(groups[index]) !== snapshot) {
      return notify("续页已有改动，已为你保留");
    }
    const current = groups[entry.activePageGroup].id;
    const nextId = current === addedId ? previousId : current;
    syncPageGroup(entry, key);
    entry.pageGroups.splice(index, 1);
    entry.activePageGroup = Math.max(0, entry.pageGroups.findIndex(group => group.id === nextId));
    applyPageGroup(entry, entry.pageGroups[entry.activePageGroup], key);
    dirtyEntryKeys.add(key);
    if (key === state.selectedDate) loadEntryIntoForm();
    persistState();
    notify("已撤销");
  }

  function starterPresets() {
    return {
      travel: {
        label: "旅行记录",
        text: "今日路线：\n\n计划之外：\n\n想带回生活：",
        tags: ["旅行"],
      },
      mood: {
        label: "身心记录",
        text: "此刻的身体感受：\n\n今天的触发点：\n\n让我安定下来的片刻：",
        tags: ["身心"],
      },
    };
  }

  function applyStarterTemplate(name) {
    settlePageTurn();
    const starter = starterPresets()[name];
    if (!starter) return;
    syncEntryFromForm();
    const targetKey = calendarStorageKey("day", calendarFocusKey());
    const { entry, index } = ensureCalendarPage(targetKey, "day");
    entry.activePageGroup = index;
    applyPageGroup(entry, entry.pageGroups[index], targetKey);
    const currentText = plainTextFromHtml(entry.html || entry.text || "").trim();
    const firstPrompt = starter.text.split("\n")[0];

    if (!currentText) {
      entry.text = starter.text;
      entry.html = textToHtml(starter.text);
    } else if (!currentText.includes(firstPrompt)) {
      entry.text = `${currentText}\n\n${starter.text}`;
      const currentHtml = entry.html?.trim() || textToHtml(currentText);
      entry.html = `${currentHtml}<hr>${textToHtml(starter.text)}`;
    }
    starter.tags.forEach((tag) => {
      if (!entry.tags.includes(tag)) entry.tags.push(tag);
    });
    syncPageGroup(entry, targetKey);
    state.calendarFocusDate = targetKey;
    if (targetKey === state.selectedDate) {
      loadEntryIntoForm();
      setView("today");
      persistState();
      flushState();
    } else {
      selectDate(targetKey);
    }
    closeMobilePanel();
    notify(`已在${shortDateLabel(targetKey)}加入${starter.label}`);
  }

  function fillEntryFromTemplate(entry, template) {
    entry.title = template.title;
    entry.focus = template.focus;
    entry.text = template.text;
    entry.html = template.html || textToHtml(template.text);
    entry.tags = [...template.tags];
    entry.tasks = template.tasks.map((text) => ({ id: crypto.randomUUID(), text, done: false }));
    entry.fragments = template.fragments.map((text) => ({
      id: crypto.randomUUID(),
      text,
      createdAt: new Date().toISOString(),
    }));
    entry.bullets = (template.bullets || []).map((bullet) => ({
      id: crypto.randomUUID(),
      type: bullet.type || "note",
      text: bullet.text,
      done: false,
      createdAt: new Date().toISOString(),
    }));
    entry.photos = clonePageValue(template.photos || []);
    entry.metrics = template.metrics ? { ...template.metrics } : defaultMetrics();
  }

  function textToHtml(text) {
    return text
      .split(/\n{2,}/)
      .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
      .join("");
  }

  function renderMode() {
    const entry = currentEntry();
    const mode = entry.mode || "daily";
    const copy = MODE_COPY[mode] || MODE_COPY.daily;
    const isBulletMode = mode === "bullet";
    const isCollectionMode = ["monthly", "reading", "travel", "fiveyear"].includes(mode);
    if (elements.pageExtras) {
      elements.pageExtras.open = ["bullet", "memory", "mood"].includes(mode);
    }
    elements.journalSpread.dataset.mode = mode;
    elements.body.dataset.editorTemplate = mode;
    journalJobs.frame("editor-rules", snapEditorToRules);
    journalJobs.frame("page-marks", renderMarks);
    if (elements.entryModeLabel) elements.entryModeLabel.textContent = copy.eyebrow;
    if (elements.rightPageModeLabel) elements.rightPageModeLabel.textContent = copy.rightEyebrow;
    // The right page is titled by what it is for; the date already heads the left page.
    const rightTitle = $(".paper-page--right .ink-page-title");
    if (rightTitle) rightTitle.textContent = mode === "daily" ? "自由手写" : LAYOUT_LABELS[mode] || copy.rightEyebrow;
    if (elements.editorLabel) elements.editorLabel.textContent = copy.editorLabel;
    if (elements.modeFocus) {
      elements.modeFocus.hidden = !copy.focusLabel;
      elements.modeFocus.setAttribute("aria-hidden", String(!copy.focusLabel));
      elements.modeFocusLabel.textContent = copy.focusLabel || "本页主题";
      const focusPlaceholders = {
        weekly: "这一周最重要的方向",
        memory: "为这一页取一个场景主题",
        mood: "此刻最需要照顾的感受",
        monthly: "这个月想围绕什么生活",
        reading: "这本书正在回应什么",
        travel: "这段旅程要去哪里",
        fiveyear: "留给明年今天的一句话",
      };
      elements.modeFocusInput.placeholder = focusPlaceholders[mode] || "本页最想留下的主题";
    }
    if (elements.bulletKey) {
      elements.bulletKey.hidden = !isBulletMode;
      elements.bulletKey.setAttribute("aria-hidden", String(!isBulletMode));
    }
    if (elements.bulletIndexNote) {
      elements.bulletIndexNote.hidden = !isBulletMode;
      elements.bulletIndexNote.setAttribute("aria-hidden", String(!isBulletMode));
    }
    const visibility = [
      [elements.moodSelect?.closest(".mood-select"), copy.showMood],
      [$(".tag-panel"), copy.showTags],
      [elements.editorToolbar, copy.showToolbar],
    ];
    visibility.forEach(([node, visible]) => {
      if (!node) return;
      node.hidden = !visible;
      node.setAttribute("aria-hidden", String(!visible));
    });
    if (elements.tagInput) elements.tagInput.placeholder = copy.tagPlaceholder || "输入标签";
    const promptRow = $(".prompt-row");
    const promptButtons = $$(".prompt-row button");
    promptRow.hidden = !copy.prompts.length;
    promptRow.setAttribute("aria-hidden", String(!copy.prompts.length));
    if (elements.entryContext) {
      const showContext = Boolean(copy.prompts.length || copy.showTags || copy.showMood);
      const summary = elements.entryContext.querySelector("summary > span");
      if (summary) summary.textContent = copy.showMood && copy.showTags ? "心情与标签" : copy.showMood ? "心情与提示" : "标签与提示";
      elements.entryContext.hidden = !showContext;
      elements.entryContext.setAttribute("aria-hidden", String(!showContext));
      if (!showContext) elements.entryContext.open = false;
      renderEntryContextMeta();
    }
    promptButtons.forEach((button, index) => {
      const prompt = copy.prompts[index];
      button.hidden = !prompt;
      if (!prompt) return;
      button.textContent = prompt[0];
      button.dataset.prompt = prompt[1];
    });
    if (elements.journalEditor) {
      elements.journalEditor.dataset.placeholder = copy.placeholder;
      elements.journalEditor.setAttribute("aria-label", copy.editorLabel);
    }
    elements.mobilePageButtons.forEach((button) => {
      const isRightPage = button.dataset.mobilePageTarget === "ink";
      button.textContent = isRightPage ? copy.mobileRight : copy.mobileLeft;
    });
    $$("[data-mode-template]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.modeTemplate === mode);
    });
    if (elements.collectionView) {
      elements.collectionView.hidden = !isCollectionMode;
      elements.collectionView.setAttribute("aria-hidden", String(!isCollectionMode));
      renderCollectionView(mode);
    }
    renderCalendarScaleNavigation(mode);
    revealPageMotif();
  }

  function modeModuleDefaults(mode) {
    const defaults = {
      // `days` holds the few words typed in a day's box on the month's calendar, by date key.
      monthly: { priorities: "", memo: "", days: {} },
      reading: { book: "", author: "", progress: 0, rating: 0, quote: "", reflection: "" },
      travel: { destination: "", route: "", budget: "", packing: "", keepsake: "" },
      fiveyear: { line: "" },
    };
    return { ...(defaults[mode] || {}) };
  }

  function currentModeModule(mode) {
    const entry = currentEntry();
    entry.modules = entry.modules || {};
    entry.modules[mode] = { ...modeModuleDefaults(mode), ...(entry.modules[mode] || {}) };
    return entry.modules[mode];
  }

  function moduleValue(value) {
    return escapeHtml(String(value ?? ""));
  }

  function renderCollectionView(mode) {
    const root = elements.collectionView;
    if (!root) return;
    if (!["monthly", "reading", "travel", "fiveyear"].includes(mode)) {
      root.replaceChildren();
      return;
    }
    const data = currentModeModule(mode);
    if (mode === "monthly") renderMonthlyCollection(root, data);
    if (mode === "reading") renderReadingCollection(root, data);
    if (mode === "travel") renderTravelCollection(root, data);
    if (mode === "fiveyear") renderFiveYearCollection(root, data);
    // Text areas on these pages grow with their text, like the week's; there is no corner grip.
    requestAnimationFrame(() => root.querySelectorAll("textarea:not([data-day-note])").forEach(fitTextareaToText));
  }

  function fitTextareaToText(textarea) {
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }

  function renderMonthlyCollection(root, data) {
    const selected = parseDate(state.selectedDate);
    const focusKey = calendarFocusKey();
    const year = selected.getFullYear();
    const month = selected.getMonth();
    const first = new Date(year, month, 1);
    const start = new Date(year, month, 1 - ((first.getDay() + 6) % 7));
    // A month as planners print it (and as digital planners link it): a box for each day, its number
    // small in the corner, which opens the day's page; the rest of the box is for writing, typed here
    // or by hand on the page's writing layer. Only as many weeks as the month needs.
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const weeks = Math.ceil((((first.getDay() + 6) % 7) + daysInMonth) / 7);
    const notes = data.days && typeof data.days === "object" ? data.days : {};
    const today = todayKey();
    const cells = [];
    for (let index = 0; index < weeks * 7; index += 1) {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      const key = toDateKey(date);
      const inMonth = date.getMonth() === month;
      const candidate = state.entries[key];
      if (candidate) normalizeEntry(candidate, key);
      const saved = candidate && hasMeaningfulContent(candidate, key);
      const weekday = (date.getDay() + 6) % 7;
      const classes = ["month-cell", inMonth ? "" : "is-muted", key === today ? "is-today" : "", key === focusKey ? "is-current" : "", saved ? "has-entry" : "", weekday === 5 ? "is-saturday" : "", weekday === 6 ? "is-sunday" : ""].filter(Boolean).join(" ");
      const dayLabel = `${date.getFullYear()}年${defaultDayTitle(key)}`;
      const note = inMonth
        ? `<textarea class="month-cell__note" data-day-note="${key}" rows="2" aria-label="${dayLabel}的备注">${moduleValue(notes[key] || "")}</textarea>`
        : "";
      cells.push(`<div class="${classes}" style="--weekday:${weekday}"><button type="button" class="month-cell__date" data-collection-date="${key}" ${key === today ? 'aria-current="date"' : ""} aria-label="打开${dayLabel}的日页">${date.getDate()}</button>${note}</div>`);
    }
    root.innerHTML = `
      <div class="collection-heading"><div><span>${headingEyebrow("monthly")}</span><h3>${year}.${String(month + 1).padStart(2, "0")}</h3></div><small>点日期翻日页<br>点格内写备注</small></div>
      <div class="month-board" role="group" aria-label="${year}年${month + 1}月月历" style="--weeks: ${weeks}">
        <div class="month-board__weekdays" aria-hidden="true"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span class="is-saturday">六</span><span class="is-sunday">日</span></div>
        <div class="month-board__cells">${cells.join("")}</div>
      </div>
      <div class="collection-fields collection-fields--split">
        <label><span>本月重点 · 最多三件</span><textarea data-module-field="priorities" placeholder="只留下真正重要的事，也可以空着">${moduleValue(data.priorities)}</textarea></label>
        <label><span>无日期备忘</span><textarea data-module-field="memo" placeholder="不确定哪天做的事，先放在这里">${moduleValue(data.memo)}</textarea></label>
      </div>`;
    const board = root.querySelector(".month-board");
    board.addEventListener("focusin", event => {
      if (!event.target.matches("[data-day-note]")) return;
      fitTextareaToText(event.target);
      event.target.scrollIntoView({ block: "center", behavior: "instant" });
    });
    board.addEventListener("focusout", event => {
      if (!event.target.matches("[data-day-note]")) return;
      event.target.style.removeProperty("height");
      event.target.scrollTop = 0;
    });
    board.addEventListener("keydown", event => {
      if (event.key !== "Escape" || event.isComposing || !event.target.matches("[data-day-note]")) return;
      event.preventDefault();
      event.target.previousElementSibling.focus({ preventScroll: true });
    });
  }

  // A right page is headed like the left one: a small label in English over its title.
  function headingEyebrow(mode) {
    return (MODE_COPY[mode]?.rightEyebrow || "").replace(/&/g, "&amp;");
  }

  function renderReadingCollection(root, data) {
    const rating = Number(data.rating) || 0;
    root.innerHTML = `
      <div class="collection-heading"><div><span>${headingEyebrow("reading")}</span><h3>${moduleValue(data.book) || "阅读札记"}</h3></div></div>
      <div class="collection-fields collection-fields--book">
        <label><span>书名</span><input data-module-field="book" value="${moduleValue(data.book)}" placeholder="正在读什么" /></label>
        <label><span>作者</span><input data-module-field="author" value="${moduleValue(data.author)}" placeholder="作者 / 译者" /></label>
      </div>
      <label class="collection-progress"><span>阅读进度 <output>${Number(data.progress) || 0}%</output></span><input type="range" min="0" max="100" step="5" value="${Number(data.progress) || 0}" data-module-field="progress" /></label>
      <div class="collection-rating" role="group" aria-label="阅读评分"><span>读后余韵</span>${[1, 2, 3, 4, 5].map((value) => `<button type="button" data-reading-rating="${value}" class="${value <= rating ? "is-active" : ""}" aria-label="${value}分">${value <= rating ? "●" : "○"}</button>`).join("")}</div>
      <div class="collection-fields collection-fields--split">
        <label><span>摘录</span><textarea data-module-field="quote">${moduleValue(data.quote)}</textarea></label>
        <label><span>读后感</span><textarea data-module-field="reflection">${moduleValue(data.reflection)}</textarea></label>
      </div>`;
  }

  function renderTravelCollection(root, data) {
    root.innerHTML = `
      <div class="collection-heading"><div><span>${headingEyebrow("travel")}</span><h3>${moduleValue(data.destination) || "旅途采集"}</h3></div></div>
      <div class="collection-fields collection-fields--book">
        <label><span>目的地</span><input data-module-field="destination" value="${moduleValue(data.destination)}" placeholder="城市 / 山 / 海" /></label>
        <label><span>预算</span><input data-module-field="budget" value="${moduleValue(data.budget)}" placeholder="可留空" /></label>
      </div>
      <div class="travel-route-mark" aria-hidden="true"><i></i><i></i><i></i><span></span></div>
      <div class="collection-fields collection-fields--split">
        <label><span>路线与预约</span><textarea data-module-field="route" placeholder="车次、住处、想去但不强求的地方">${moduleValue(data.route)}</textarea></label>
        <label><span>行李清单</span><textarea data-module-field="packing">${moduleValue(data.packing)}</textarea></label>
      </div>
      <label class="collection-wide-field"><span>旅行见闻</span><textarea data-module-field="keepsake">${moduleValue(data.keepsake)}</textarea></label>`;
  }

  function renderFiveYearCollection(root, data) {
    const selected = parseDate(state.selectedDate);
    const rows = [];
    for (let offset = 4; offset >= 0; offset -= 1) {
      const date = new Date(selected);
      date.setFullYear(selected.getFullYear() - offset);
      const key = toDateKey(date);
      const entry = state.entries[key];
      let excerpt = "这一年还没有写下什么";
      if (entry) {
        normalizeEntry(entry, key);
        const group = pageGroupsForRead(entry, key).find((candidate) => hasUserContent(candidate, key));
        const text = group && (plainTextFromHtml(group.html || "").trim() || group.text?.trim() || group.focus?.trim());
        if (text) excerpt = text.replace(/\s+/g, " ").slice(0, 72);
      }
      rows.push(`<button type="button" class="fiveyear-row ${key === state.selectedDate ? "is-current" : ""}" data-collection-date="${key}"><strong>${date.getFullYear()}</strong><span>${moduleValue(excerpt)}</span></button>`);
    }
    root.innerHTML = `
      <div class="collection-heading"><div><span>${headingEyebrow("fiveyear")}</span><h3>${selected.getMonth() + 1}月${selected.getDate()}日</h3></div></div>
      <div class="fiveyear-list">${rows.join("")}</div>
      <label class="collection-wide-field"><span>这一年的一句话</span><input data-module-field="line" value="${moduleValue(data.line)}" placeholder="一句就够了" /></label>`;
  }

  function handleCollectionInput(event) {
    const dayNote = event.target.closest("[data-day-note]");
    if (dayNote) {
      const module = currentModeModule("monthly");
      module.days = { ...(module.days || {}) };
      if (dayNote.value.trim()) module.days[dayNote.dataset.dayNote] = dayNote.value;
      else delete module.days[dayNote.dataset.dayNote];
      if (document.activeElement === dayNote) fitTextareaToText(dayNote);
      persistState();
      return;
    }
    const field = event.target.closest("[data-module-field]");
    if (!field) return;
    const mode = currentEntry().mode;
    currentModeModule(mode)[field.dataset.moduleField] = field.value;
    if (field instanceof HTMLTextAreaElement) fitTextareaToText(field);
    if (field.type === "range") field.closest("label")?.querySelector("output")?.replaceChildren(`${field.value}%`);
    persistState();
  }

  function handleCollectionClick(event) {
    const dateButton = event.target.closest("[data-collection-date]");
    if (dateButton) {
      navigateToCalendarPage(dateButton.dataset.collectionDate, "day");
      return;
    }
    const ratingButton = event.target.closest("[data-reading-rating]");
    if (!ratingButton) return;
    currentModeModule("reading").rating = Number(ratingButton.dataset.readingRating);
    renderCollectionView("reading");
    persistState();
  }

  function saveCustomTemplate() {
    const entry = currentEntry();
    const name = prompt("给这个自定义模板取个名字");
    if (!name) return;
    state.customTemplates = state.customTemplates || [];
    state.customTemplates.unshift({
      id: crypto.randomUUID(),
      name: name.trim(),
      mode: entry.mode || "daily",
      title: entry.title,
      focus: entry.focus,
      text: entry.text,
      tags: [...entry.tags],
      tasks: entry.tasks.map((task) => task.text),
      fragments: entry.fragments.map((fragment) => fragment.text),
      bullets: entry.bullets.map((bullet) => ({ type: bullet.type, text: bullet.text })),
      photos: [],
      metrics: { ...entry.metrics },
      createdAt: new Date().toISOString(),
    });
    renderCustomTemplates();
    persistState();
  }

  // Saved templates sit beside the built-in ones (not inside 更多), all of them, each removable.
  function renderCustomTemplates() {
    state.customTemplates = state.customTemplates || [];
    elements.customTemplateList.replaceChildren();
    if (elements.myTemplates) elements.myTemplates.hidden = !state.customTemplates.length;
    if (elements.myTemplatesMeta) elements.myTemplatesMeta.textContent = state.customTemplates.length ? `${state.customTemplates.length} 个` : "";
    state.customTemplates.forEach((template, position) => {
      const row = document.createElement("div");
      row.className = "custom-template";
      const apply = document.createElement("button");
      apply.type = "button";
      apply.className = "custom-template__apply";
      const tags = (template.tags || []).map((tag) => `#${tag}`).join(" ");
      apply.innerHTML = `<strong>${escapeHtml(template.name || template.title || "未命名模板")}</strong><span>${escapeHtml([LAYOUT_LABELS[template.mode] || "自由双页", tags].filter(Boolean).join(" · "))}</span>`;
      apply.addEventListener("click", () => applyModeTemplate(template.mode || "daily", template));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "custom-template__remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `删除模板「${template.name || template.title || "未命名模板"}」`);
      remove.addEventListener("click", () => {
        state.customTemplates = state.customTemplates.filter((candidate) => candidate !== template);
        renderCustomTemplates();
        persistState();
        notify(`已删除模板「${template.name || template.title || "未命名模板"}」`, {
          label: "撤销",
          run: () => {
            state.customTemplates.splice(Math.min(position, state.customTemplates.length), 0, template);
            renderCustomTemplates();
            persistState();
          },
        });
      });
      row.append(apply, remove);
      elements.customTemplateList.append(row);
    });
  }

  function bindCollectionControls() {
    elements.collectionView?.addEventListener("input", handleCollectionInput);
    elements.collectionView?.addEventListener("change", handleCollectionInput);
    elements.collectionView?.addEventListener("click", handleCollectionClick);
    document.addEventListener("click", (event) => {
      const calendarJump = event.target.closest("[data-calendar-scale-jump]");
      if (calendarJump) {
        openCalendarScale(calendarJump.dataset.calendarScaleJump);
        return;
      }
      const layoutButton = event.target.closest("[data-mode-template]");
      if (layoutButton) {
        applyModeTemplate(layoutButton.dataset.modeTemplate);
        closeMobilePanel();
        return;
      }
      const starterButton = event.target.closest("[data-starter-template]");
      if (starterButton) {
        applyStarterTemplate(starterButton.dataset.starterTemplate);
        closeMobilePanel();
      }
    });
    elements.saveTemplateButton.addEventListener("click", saveCustomTemplate);
  }

  return {
    applyModeTemplate, bindCollectionControls, fillEntryFromTemplate, fitTextareaToText,
    renderCustomTemplates, renderMode, renderMonthlyCollection,
  };
})();
