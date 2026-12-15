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
  function generatedHeading(title, mode) {
    return !title || isDefaultDayTitle(title) || title === MODE_TITLES[mode]
      || (mode === "monthly" && /^\d{4}年\d{1,2}月 · 月计划$/.test(title))
      || (mode === "weekly" && /^\d{1,2}月\d{1,2}日–(?:\d{1,2}月)?\d{1,2}日 · 周计划$/.test(title));
  }

  function applyModeTemplate(mode, template, { append = false } = {}) {
    settlePageTurn();
    if (!Object.hasOwn(MODE_TITLES, mode)) return notify("这个版式还不支持，原页已保留");
    if (activeTool !== "type") setTool("type");
    const scope = pageScopeForMode(mode);
    if (!template && scope !== "day") {
      openCalendarScale(scope);
      closeMobilePanel();
      return;
    }
    syncEntryFromForm();
    const source = currentEntry();
    const focusKey = calendarFocusKey();
    const key = calendarStorageKey(scope, focusKey);
    const label = template ? template.name || template.title : LAYOUT_LABELS[mode];
    if (!append && !template && key === state.selectedDate && source.mode === mode) {
      closeMobilePanel();
      return notify(`${label}已经在当前页`);
    }

    // A blank continuation belongs to the writer. Never silently replace an
    // earlier empty spread, a saved version, or a plan sharing the same date.
    const existing = state.entries[key];
    const entries = existing ? { [key]: copyEntryForChange(existing, key) } : {};
    const { entry, index: candidate } = ensureCalendarPage(key, scope, { entries });
    const active = entry.activePageGroup;
    let index = pageScopeForMode(entry.mode) === scope ? active : candidate;
    const group = entry.pageGroups[index];
    const protectedPage = append || group.bookmarked || group.versions.length || Object.keys(group.drafts).length
      || hasPageRecord(group, key);
    if (protectedPage && scope !== "day") {
      closeMobilePanel();
      return notify(`${LAYOUT_LABELS[mode]}已有记录，已保留原页`);
    }
    const preset = !append && !template && TEMPLATE_APPEARANCES[mode];
    const appearance = preset ? { ...preset, pageAccent: PAGE_PALETTES[preset.pagePalette] } : source;
    const fresh = createCalendarPage(key, mode, appearance);
    if (append) {
      const number = scopedGroupIndexes(entry, "day").length + 1;
      fresh.title = `${shortDateLabel(key)} · 续页 ${number}`;
    }
    if (template) {
      // Rebase automatic headings from the source template onto this date.
      const title = generatedHeading(template.title, mode) ? fresh.title : template.title;
      fillEntryFromTemplate(fresh, { ...template, title });
    }

    const previousId = entry.pageGroups[active].id;
    if (protectedPage) {
      index = entry.pageGroups.length;
      entry.pageGroups.push(capturePageGroup(fresh));
    } else {
      entry.pageGroups[index] = capturePageGroup(fresh, group);
    }
    entry.activePageGroup = index;
    applyPageGroup(entry, entry.pageGroups[index], key);
    closeMobilePanel();
    if (!commitPageChange({ key, next: entry, focus: focusKey })) return;
    selectedStickerId = null;
    loadEntryIntoForm();
    setView("today");

    const where = key === todayKey() ? "" : `${shortDateLabel(key)} · `;
    if (!protectedPage) return notify(`${where}这一页已换成「${label}」`);
    const added = entry.pageGroups[index];
    const snapshot = clonePageValue(added);
    notify(`${where}已在后面续两页「${label}」`, {
      label: "撤销",
      run: () => undoAddedSpread(key, added.id, previousId, snapshot),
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
    if (!samePageValue(groups[index], snapshot)) {
      return notify("续页已有改动，已为你保留");
    }
    const current = groups[entry.activePageGroup].id;
    const nextId = current === addedId ? previousId : current;
    const next = copyEntryForChange(entry, key);
    next.pageGroups.splice(index, 1);
    next.activePageGroup = Math.max(0, next.pageGroups.findIndex(group => group.id === nextId));
    applyPageGroup(next, next.pageGroups[next.activePageGroup], key);
    if (!commitPageChange({ key, next })) return;
    if (key === state.selectedDate) loadEntryIntoForm();
    notify("已撤销");
  }

  function fillEntryFromTemplate(entry, template) {
    entry.title = template.title;
    entry.focus = template.focus;
    entry.text = template.text;
    entry.html = template.html || textToHtml(template.text);
    // Loading a blank editor removes its placeholder paragraph. Use that same
    // representation here, including when reading an older saved template.
    if (!entry.text && entry.html === "<p></p>") entry.html = "";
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
    if (!text) return "";
    return text
      .split(/\n{2,}/)
      .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
      .join("");
  }

  const collectionRenderers = {
    monthly: renderMonthlyCollection, reading: renderReadingCollection,
    travel: renderTravelCollection, fiveyear: renderFiveYearCollection,
  };

  function renderMode() {
    const entry = currentEntry();
    const mode = entry.mode || "daily";
    const copy = MODE_COPY[mode] || MODE_COPY.daily;
    const isBulletMode = mode === "bullet";
    const isCollectionMode = Object.hasOwn(collectionRenderers, mode);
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
      const active = button.dataset.modeTemplate === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (elements.collectionView) {
      elements.collectionView.hidden = !isCollectionMode;
      elements.collectionView.setAttribute("aria-hidden", String(!isCollectionMode));
      renderCollectionView(mode);
    }
    renderCalendarScaleNavigation(mode);
    revealPageMotif();
  }

  function currentModeModule(mode) {
    const entry = currentEntry();
    if (!isRecord(entry.modules[mode])) entry.modules[mode] = {};
    return entry.modules[mode];
  }

  function moduleValue(value) {
    return escapeHtml(String(value ?? ""));
  }

  function renderCollectionView(mode) {
    const root = elements.collectionView;
    if (!root) return;
    if (!Object.hasOwn(collectionRenderers, mode)) {
      root.replaceChildren();
      return;
    }
    // Displaying an empty template should not manufacture stored fields.
    const data = currentEntry().modules[mode] || {};
    collectionRenderers[mode](root, data);
    journalJobs.frame("collection-fields", () => {
      root.querySelectorAll("textarea:not([data-day-note])").forEach(fitTextareaToText);
    });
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
      const saved = writtenDayPage(key);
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
      <div class="collection-rating" role="group" aria-label="阅读评分"><span>读后余韵</span>${[1, 2, 3, 4, 5].map((value) => `<button type="button" data-reading-rating="${value}" class="${value <= rating ? "is-active" : ""}" aria-label="${value}分" aria-pressed="${value === rating}">${value <= rating ? "●" : "○"}</button>`).join("")}</div>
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
      const year = selected.getFullYear() - offset;
      const key = anniversaryKey(selected, offset);
      if (!key) {
        rows.push(`<button type="button" class="fiveyear-row" disabled><strong>${year}</strong><span>这一年没有 2 月 29 日</span></button>`);
        continue;
      }
      const record = writtenDayPage(key, true);
      const excerpt = record ? dayExcerpt(record.group).slice(0, 72) : "这一年还没有写下什么";
      const target = record ? ` data-collection-index="${record.index}"` : "";
      rows.push(`<button type="button" class="fiveyear-row ${offset === 0 ? "is-current" : ""}" data-collection-date="${key}"${target}><strong>${year}</strong><span>${moduleValue(excerpt)}</span></button>`);
    }
    root.innerHTML = `
      <div class="collection-heading"><div><span>${headingEyebrow("fiveyear")}</span><h3>${selected.getMonth() + 1}月${selected.getDate()}日</h3></div></div>
      <div class="fiveyear-list">${rows.join("")}</div>
      <label class="collection-wide-field"><span>这一年的一句话</span><input data-module-field="line" value="${moduleValue(data.line)}" placeholder="一句就够了" /></label>`;
  }

  function handleCollectionInput(event) {
    const field = event.target;
    const mode = currentEntry().mode;
    if (!Object.hasOwn(collectionRenderers, mode)) return;
    if (field.dataset.dayNote) {
      if (mode !== "monthly") return;
      const month = currentModeModule(mode);
      if (!isRecord(month.days)) month.days = {};
      if (field.value.trim()) month.days[field.dataset.dayNote] = field.value;
      else delete month.days[field.dataset.dayNote];
      if (document.activeElement === field) fitTextareaToText(field);
    } else {
      const name = field.dataset.moduleField;
      if (!name) return;
      const value = field.type === "range" ? Number(field.value) : field.value;
      currentModeModule(mode)[name] = value;
      if (field.type === "textarea") fitTextareaToText(field);
      if (field.type === "range") field.closest("label")?.querySelector("output")?.replaceChildren(`${value}%`);
      const root = elements.collectionView;
      if (name === "book" || name === "destination") {
        root.querySelector(".collection-heading h3").textContent = value.trim() || LAYOUT_LABELS[mode];
      } else if (name === "line") {
        const row = root.querySelector(".fiveyear-row.is-current");
        row.querySelector("span").textContent = value.trim().slice(0, 72) || "这一年还没有写下什么";
        row.dataset.collectionIndex = String(currentEntry().activePageGroup);
      }
    }
    persistState();
  }

  function handleCollectionClick(event) {
    const dateButton = event.target.closest("[data-collection-date]");
    if (dateButton) {
      const { collectionDate, collectionIndex } = dateButton.dataset;
      if (collectionIndex !== undefined) openPageGroupForDate(collectionDate, Number(collectionIndex));
      else navigateToCalendarPage(collectionDate, "day");
      return;
    }
    const ratingButton = event.target.closest("[data-reading-rating]");
    if (!ratingButton || currentEntry().mode !== "reading") return;
    const book = currentModeModule("reading");
    const score = Number(ratingButton.dataset.readingRating);
    book.rating = Number(book.rating) === score ? 0 : score;
    // Keep focus and the current scroll position. Press again to clear.
    elements.collectionView.querySelectorAll("[data-reading-rating]").forEach(button => {
      const value = Number(button.dataset.readingRating);
      const active = value <= book.rating;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(value === book.rating));
      button.textContent = active ? "●" : "○";
    });
    persistState();
  }

  function saveCustomTemplate() {
    settlePageTurn();
    syncEntryFromForm();
    const entry = currentEntry();
    const name = prompt("给这个自定义模板取个名字")?.trim();
    if (!name) return;
    state.customTemplates = state.customTemplates || [];
    state.customTemplates.unshift({
      id: crypto.randomUUID(),
      name,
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
    elements.collectionView?.addEventListener("click", handleCollectionClick);
    document.addEventListener("click", (event) => {
      const calendarJump = event.target.closest("[data-calendar-scale-jump]");
      if (calendarJump) {
        openCalendarScale(calendarJump.dataset.calendarScaleJump);
        return;
      }
      const layoutButton = event.target.closest("[data-mode-template]");
      if (layoutButton) applyModeTemplate(layoutButton.dataset.modeTemplate);
    });
    elements.saveTemplateButton.addEventListener("click", saveCustomTemplate);
  }

  return {
    applyModeTemplate, bindCollectionControls, fillEntryFromTemplate, fitTextareaToText,
    renderCustomTemplates, renderMode, renderMonthlyCollection, renderFiveYearCollection,
  };
})();
