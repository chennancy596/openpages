// Sidebar counts and recent pages are not needed within the same frame as a page change.
function scheduleStats() {
  journalJobs.idle("stats", renderStats, 400, 60);
}

function renderStats() {
  let days = 0;
  let pages = 0;
  let fragments = 0;
  const recent = [];
  for (const [key, entry] of Object.entries(state.entries)) {
    const groups = pageGroupsForRead(entry, key);
    let written = false;
    let primary = -1;
    for (const [index, group] of groups.entries()) {
      if (!hasUserContent(group, key)) continue;
      written = true;
      if (pageScopeForMode(group.mode) === "day" && (primary < 0 || index === entry.activePageGroup)) {
        primary = index;
      }
    }
    if (!written) continue;
    days++;
    pages += groups.length * 2;
    for (const group of groups) fragments += group.fragments.length;
    if (primary >= 0) recent.push({ key, index: primary, group: groups[primary] });
  }
  elements.entryCount.textContent = String(pages);
  elements.fragmentCount.textContent = String(fragments);
  elements.streakDays.textContent = String(days);
  const example = $("#promptSampleButton");
  if (example) example.hidden = days > 0;
  renderRecentPages(recent.sort((a, b) => b.key.localeCompare(a.key)).slice(0, 6));
}

function renderRecentPages(recent) {
  if (!elements.recentPages) return;
  elements.recentPages.replaceChildren();
  if (!recent.length) {
    const empty = document.createElement("p");
    empty.className = "recent-empty";
    empty.textContent = "还没有写过的页。";
    elements.recentPages.append(empty);
    return;
  }

  recent.forEach(({ key, index, group: primary }) => {
    const entry = state.entries[key];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "recent-page";
    const target = reviewTarget(primary);
    const excerpt = pageGroupExcerpt(primary, target);
    const subtitle = primary.title && !isDefaultDayTitle(primary.title) ? primary.title : (excerpt.length > 28 ? `${excerpt.slice(0, 27)}…` : excerpt) || primary.title || "未命名日页";
    const sameYear = key.slice(0, 4) === todayKey().slice(0, 4);
    const dayPageCount = scopedGroupIndexes(entry, "day").length * 2;
    button.innerHTML = `<strong>${sameYear ? "" : `${key.slice(0, 4)}年`}${escapeHtml(formatDateLabel(key))}</strong><span>${escapeHtml(subtitle)}${dayPageCount > 2 ? ` · 共 ${dayPageCount} 页` : ""}</span>`;
    button.addEventListener("click", () => openReviewPage(key, index, target));
    elements.recentPages.append(button);
  });
}

function moduleTexts(value, path = "") {
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      moduleTexts(child, /^\d{4}-\d{2}-\d{2}$/.test(key) ? key + " " : path));
  }
  const text = String(value ?? "").trim();
  return text && value !== false && value !== 0 ? [path + text] : [];
}

function hasModuleContent(entry) {
  return moduleTexts(entry.modules).length > 0;
}

function hasUserContent(entry, key = state.selectedDate) {
  const hasCustomTasks = entry.tasks.some(isUserTask);
  return Boolean(
    hasEntryDrafts(entry) ||
    (entry.text || "").trim() ||
      (entry.html || "").replace(/<[^>]*>/g, "").trim() ||
      (entry.focus || "").trim() ||
      entry.mood ||
      (pageScopeForMode(entry.mode) === "day" && entry.title?.trim() && !isDefaultDayTitle(entry.title) && entry.title !== MODE_TITLES[entry.mode]) ||
      Object.values(entry.marks || {}).some((list) => list?.length) ||
      Object.values(entry.habits || {}).some(Boolean) ||
      (entry.metrics && (entry.metrics.energy !== 3 || entry.metrics.stress !== 2 || entry.metrics.sleep !== 7)) ||
      entry.ink ||
      entry.strokes.length ||
      entry.tags.length ||
      entry.fragments.length ||
      entry.bullets.length ||
      entry.photos.length ||
      entry.stamp ||
      entry.bookmarked ||
      Object.values(entry.week || {}).some((text) => String(text || "").trim()) ||
      Boolean(state.health?.summaries?.[key]) ||
      entry.stickers.length ||
      hasModuleContent(entry) ||
      hasCustomTasks
  );
}

function hasMeaningfulContent(entry, key = state.selectedDate) {
  return pageGroupsForRead(entry, key).some((group) => hasUserContent(group, key));
}

function journalPageIndex() {
  return Object.entries(state.entries)
    .sort(([a], [b]) => b.localeCompare(a))
    .flatMap(([key, entry]) => pageGroupsForRead(entry, key)
      .map((group, index) => ({ key, group, index }))
      .filter(({ group }) => hasUserContent(group, key)));
}

function searchablePageText(group, key) {
  return [
    key, LAYOUT_LABELS[group.mode], group.title,
    group.text || (group.html && plainTextFromHtml(group.html)), group.focus,
    ...(group.tags || []),
    ...(group.fragments || []).map((item) => item.text),
    ...(group.bullets || []).map((item) => item.text),
    ...(group.tasks || []).filter(isUserTask).map((item) => item.text),
    ...(group.photos || []).map((item) => `${item.name || ""} ${item.caption || ""}`),
    ...Object.entries(group.week || {}).flat(),
    ...moduleTexts(group.modules),
  ].filter(Boolean).join(" ");
}

function filterJournalPages(pages, filters, textCache) {
  const { query = "", scope = "all", type = "all", progress = "all", tag = "", start = "", end = "" } = filters;
  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return pages.filter(page => {
    const { key, group } = page;
    if (scope === "bookmarks" && !group.bookmarked) return false;
    if (type !== "all" && group.mode !== type) return false;
    if (progress === "drafts" && !hasEntryDrafts(group)) return false;
    if (progress === "pending" && !pendingTarget(group)) return false;
    if (tag && !(group.tags || []).includes(tag)) return false;
    // Calendar pages span a period; a date filter should include overlapping weeks/months.
    if (end && key > end) return false;
    if (start && key < start) {
      if (!CALENDAR_PAGE_MODES.has(group.mode)) return false;
      const last = parseDate(key);
      if (group.mode === "weekly") last.setDate(last.getDate() + 6);
      else last.setMonth(last.getMonth() + 1, 0);
      if (toDateKey(last) < start) return false;
    }
    if (!terms.length) return true;
    let text = textCache?.get(page);
    if (text === undefined) {
      text = searchablePageText(group, key).toLocaleLowerCase();
      textCache?.set(page, text);
    }
    return terms.every((term) => text.includes(term));
  });
}

// Pick an actionable target in the same order as the visible controls.
function pendingTarget(group, taskId) {
  const bullets = group.mode === "bullet";
  const rows = bullets ? (group.bullets || []) : (group.tasks || []).filter(isUserTask);
  const index = rows.findIndex(item => !item.done && (!bullets || item.type === "task") && (!taskId || item.id === taskId));
  if (index < 0) return null;
  const selector = bullets ? "#bulletList li" : "#taskList li";
  return { selector, index, label: "未完成待办", text: rows[index].text, kind: "pending" };
}

function draftTarget(group) {
  const field = firstDraftField(group);
  if (!field) return null;
  const name = { task: "待办", tag: "页签", fragment: "便签", bullet: "速记" }[field];
  return { selector: `#${field}Input`, label: name + "草稿", text: "有未提交的草稿", index: 0, kind: "draft" };
}

// A spread contains two leaves, and several fields are under disclosures.
// Keep the excerpt and the destination together, even for an unfiltered bookmark.
function reviewTarget(group, query = "", tag = "", progress = "all") {
  if (progress === "drafts") return draftTarget(group);
  if (progress === "pending") return pendingTarget(group);
  const fields = [];
  const add = (selector, label, value, index = 0) => {
    const text = String(value || "").trim();
    if (text) fields.push({ selector, label, text, index });
  };
  add("#journalEditor", "正文", group.text || plainTextFromHtml(group.html || ""));
  add(MODE_COPY[group.mode]?.focusLabel ? "#modeFocusInput" : "#focusInput", "重点", group.focus);
  (group.fragments || []).forEach((item, i) => add("#fragmentList li", "便签", item.text, i));
  (group.tasks || []).filter(isUserTask)
    .forEach((item, i) => add("#taskList li", "待办", item.text, i));
  (group.bullets || []).forEach((item, i) => add("#bulletList li", "速记", item.text, i));
  (group.photos || []).forEach((item, i) => add("#photoGrid figure", "照片", [item.caption, item.name].filter(Boolean).join(" "), i));
  (group.tags || []).forEach((value, i) => add("#tagList .tag-pill", "页签", value, i));
  if (group.mode === "weekly") {
    for (const [key, text] of Object.entries(group.week || {})) {
      add("#weekGrid textarea", "周计划", text, (parseDate(key).getDay() + 6) % 7);
    }
  }
  for (const [field, value] of Object.entries(group.modules?.[group.mode] || {})) {
    if (field === "days") {
      for (const [day, note] of Object.entries(value || {})) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(day)) add(`#collectionView [data-day-note="${day}"]`, "月历", note);
      }
    } else if (/^[a-z]+$/i.test(field) && !["progress", "rating"].includes(field)) {
      add(`#collectionView [data-module-field="${field}"]`, LAYOUT_LABELS[group.mode], value);
    }
  }
  if (!isDefaultDayTitle(group.title)) add("#entryTitle", "标题", group.title);
  for (const term of query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)) {
    const hit = fields.find(field => field.text.toLocaleLowerCase().includes(term));
    if (hit) return { ...hit, term };
  }
  if (tag) return fields.find(field => field.label === "页签" && field.text === tag);
  if (fields.length) return fields[0];
  // Drafts stay out of excerpts and keyword searches; offer a way back to the unfinished field.
  const draft = draftTarget(group);
  if (draft) return draft;
  if (group.ink || group.strokes?.length || group.marks?.right?.length) return { selector: ".paper-page--right", label: "手写", text: "右页手写", index: 0 };
  if (group.marks?.left?.length) return { selector: ".paper-page--left", label: "手写", text: "左页手写", index: 0 };
  return null;
}

function openReviewPage(key, index, target, keyboard = false) {
  openPageGroupForDate(key, index);
  if (!target || state.selectedDate !== key || currentEntry().activePageGroup !== index) return;
  const item = $$(target.selector, elements.journalSpread)[target.index];
  const paper = item?.closest(".paper-page");
  if (!paper) return;
  const side = paper.classList.contains("paper-page--right") ? "ink" : "write";
  setMobilePage(side);
  const details = item.closest("details");
  if (details) details.open = true;
  // Keyboard activation resumes the field. Taps leave the virtual keyboard
  // closed until the user touches the input itself.
  requestAnimationFrame(() => {
    if (state.selectedDate !== key || currentEntry().activePageGroup !== index || !item.getClientRects().length) return;
    if (keyboard && target.kind === "draft") item.focus({ preventScroll: true });
    if (keyboard && target.kind === "pending") item.querySelector("input, button")?.focus({ preventScroll: true });
    if (item !== elements.journalEditor) {
      if (item.matches("[data-day-note]") && item.scrollHeight > item.clientHeight) {
        item.classList.add("is-revealed");
        journalLayouts.fitTextareaToText(item);
        const hidePreview = () => {
          item.classList.remove("is-revealed");
          item.style.removeProperty("height");
          document.removeEventListener("pointerdown", hidePreview, true);
          document.removeEventListener("focusin", hidePreview, true);
        };
        document.addEventListener("pointerdown", hidePreview, true);
        document.addEventListener("focusin", hidePreview, true);
      }
      item.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      return;
    }
    paper.scrollTop = 0;
    if (!target.term) return;
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const offset = node.data.toLocaleLowerCase().indexOf(target.term);
      if (offset < 0) continue;
      const range = document.createRange();
      range.setStart(node, Math.min(offset, node.length));
      range.collapse(true);
      const box = range.getBoundingClientRect();
      if (box.height) paper.scrollTop += box.top - paper.getBoundingClientRect().top - paper.clientHeight / 3;
      break;
    }
  });
}

function reviewExcerpt(group, key, query, target = reviewTarget(group, query)) {
  if (!query || target?.kind === "draft") return escapeHtml(pageGroupExcerpt(group, target));
  const source = (target?.term || target?.kind === "pending") ? target.text : searchablePageText(group, key);
  const term = query.split(/\s+/).find((word) => word && source.toLocaleLowerCase().includes(word.toLocaleLowerCase()));
  if (!term) return escapeHtml(pageGroupExcerpt(group, target));
  const index = source.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
  const start = Math.max(0, index - 24);
  const end = Math.min(source.length, index + term.length + 60);
  return `${start ? "…" : ""}${escapeHtml(source.slice(start, index))}<mark>${escapeHtml(source.slice(index, index + term.length))}</mark>${escapeHtml(source.slice(index + term.length, end))}${end < source.length ? "…" : ""}`;
}

function pageGroupExcerpt(group, target = reviewTarget(group)) {
  const value = target?.text || (group.bookmarked ? "已夹书签" : "打开当天内页");
  return value.replace(/\s+/g, " ").slice(0, 34);
}

// Keep one search snapshot per open drawer. A journal change replaces
// the snapshot, whereas typing and filter changes reuse its lazy text cache.
function buildReviewIndex() {
  const pages = journalPageIndex();
  const tags = new Set(pages.flatMap(({ group }) => group.tags));
  const text = new Map();
  return { tags, filter: filters => filterJournalPages(pages, filters, text) };
}

const reviewPanel = (() => {
  let reviewScope = "all";
  let reviewLimit = 20;
  let reviewFilterSignature = "";

  let reviewIndex = null;
  function releaseReviewIndex() {
    reviewIndex = null;
  }

  function renderSearch({ force = false } = {}) {
    releaseReviewIndex();
    const dock = elements.rightDock;
    if (!force && !(dock?.classList.contains("is-open") && dock.dataset.mobilePanel === "review")) return;
    reviewIndex = buildReviewIndex();
    const tag = elements.reviewTagFilter.value;
    const tags = [...reviewIndex.tags].sort((a, b) => a.localeCompare(b, "zh-CN"));
    elements.reviewTagFilter.innerHTML = `<option value="">全部页签</option>${tags.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("")}`;
    elements.reviewTagFilter.value = reviewIndex.tags.has(tag) ? tag : "";
    applyReviewFilters();
  }

  function applyReviewFilters() {
    if (!reviewIndex) return;
    const tag = elements.reviewTagFilter.value;
    const filters = {
      query: elements.searchInput.value.trim(), scope: reviewScope,
      type: elements.reviewTypeFilter.value, progress: elements.reviewProgressFilter.value, tag,
      start: elements.reviewStartDate.value, end: elements.reviewEndDate.value,
    };
    const signature = JSON.stringify(filters);
    if (signature !== reviewFilterSignature) reviewLimit = 20;
    reviewFilterSignature = signature;
    const invalidRange = filters.start && filters.end && filters.start > filters.end;
    elements.reviewEndDate.setCustomValidity(invalidRange ? "结束日期不能早于开始日期" : "");
    const matches = invalidRange ? [] : reviewIndex.filter(filters);
    const criteria = [
      filters.type !== "all" && LAYOUT_LABELS[filters.type],
      filters.progress !== "all" && elements.reviewProgressFilter.selectedOptions[0].textContent,
      filters.tag && `#${filters.tag}`,
      filters.start && filters.end ? `${filters.start} 至 ${filters.end}` :
        filters.start ? `从 ${filters.start} 起` : filters.end && `截至 ${filters.end}`,
    ].filter(Boolean);
    const hasFilters = criteria.length > 0 || Boolean(filters.query) || reviewScope !== "all";
    elements.reviewFilterToggle.classList.toggle("has-filters", criteria.length > 0);
    elements.reviewDateLabel.hidden = !criteria.length || !elements.reviewFilters.hidden;
    elements.reviewDateLabel.textContent = criteria.join(" · ");
    elements.reviewSummary.textContent = invalidRange ? "结束日期不能早于开始日期" : `共 ${matches.length} 条${matches.length > reviewLimit ? ` · 已显示 ${reviewLimit} 条` : ""}`;
    elements.reviewResetButton.hidden = !hasFilters;
    elements.reviewMoreButton.hidden = matches.length <= reviewLimit;
    elements.searchResults.replaceChildren();
    if (!matches.length) {
      const emptyBookmarks = reviewScope === "bookmarks" && !filters.query && !criteria.length;
      const progressOnly = reviewScope === "all" && !filters.query && criteria.length === 1;
      const message = invalidRange ? "请调整日期范围。" :
        emptyBookmarks ? "还没有书签。在页脚点一下书签，就能在这里找到那一页。" :
        progressOnly && filters.progress === "drafts" ? "没有未提交的草稿。" :
        progressOnly && filters.progress === "pending" ? "没有未完成的待办。" :
        hasFilters ? "没有符合条件的内页。" : "还没有写过的页。";
      appendEmptyState(elements.searchResults, message, "p");
      return;
    }
    matches.slice(0, reviewLimit).forEach(({ key, group, index }) => {
      const date = parseDate(key);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "review-page";
      const label = LAYOUT_LABELS[group.mode] || "自由内页";
      // A shared filter tag says nothing about which of the matching pages to open.
      const summary = reviewTarget(group, filters.query, filters.query ? filters.tag : "", filters.progress);
      // The date column already says which day it is; the meta line adds what the column cannot.
      const sameYear = key.slice(0, 4) === todayKey().slice(0, 4);
      const scope = pageScopeForMode(group.mode);
      const positions = scopedGroupIndexes(state.entries[key], scope);
      const position = Math.max(0, positions.indexOf(index));
      const meta = [
        !sameYear && `${date.getFullYear()}年`,
        scope === "day" && WEEKDAY_NAMES[date.getDay()],
        group.mode === "daily" ? summary?.label || "日记" : label,
        positions.length > 1 && `第 ${pageRangeLabel(position)} 页`,
      ].filter(Boolean).join(" · ");
      const title = isDefaultDayTitle(group.title) || summary?.label === "标题" ? "" : group.title || "";
      button.innerHTML = `
        <span class="review-page__date" aria-hidden="true"><small>${date.getMonth() + 1}月</small><strong>${String(date.getDate()).padStart(2, "0")}</strong></span>
        <span class="review-page__body">
          ${title ? `<strong class="review-page__title">${escapeHtml(title)}</strong>` : ""}
          <span class="review-page__excerpt">${reviewExcerpt(group, key, filters.query, summary)}</span>
          <small class="review-page__meta">${escapeHtml(meta)}</small>
        </span>
        ${group.bookmarked ? '<svg class="review-page__bookmark" aria-label="已夹书签"><use href="#icon-bookmark"></use></svg>' : ""}`;
      const pageDate = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
      const preview = button.querySelector(".review-page__excerpt").textContent;
      button.setAttribute("aria-label", [pageDate, label, `第 ${pageRangeLabel(position)} 页`, summary?.label, title, preview, group.bookmarked && "已夹书签"].filter(Boolean).join("，"));
      button.addEventListener("click", event => openReviewPage(key, index, summary, event.detail === 0));
      elements.searchResults.append(button);
    });
  }

  function setReviewScope(scope) {
    reviewScope = scope;
    $$("[data-review-scope]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.reviewScope === scope)));
    applyReviewFilters();
  }

  function setReviewFiltersOpen(open) {
    elements.reviewFilters.hidden = !open;
    elements.reviewFilterToggle.setAttribute("aria-expanded", String(open));
    elements.reviewDateLabel.hidden = open || !elements.reviewDateLabel.textContent;
  }

  function resetReviewFilters() {
    elements.searchInput.value = "";
    elements.reviewTypeFilter.value = "all";
    elements.reviewProgressFilter.value = "all";
    elements.reviewTagFilter.value = "";
    elements.reviewStartDate.value = "";
    elements.reviewEndDate.value = "";
    setReviewFiltersOpen(false);
    setReviewScope("all");
    elements.reviewFilterToggle.focus({ preventScroll: true });
  }

  function bindReviewControls() {
    Object.entries(LAYOUT_LABELS).forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      elements.reviewTypeFilter.append(option);
    });
    elements.bookmarkPageButton.addEventListener("click", togglePageBookmark);
    $$("[data-review-scope]").forEach((button) => button.addEventListener("click", () => setReviewScope(button.dataset.reviewScope)));
    elements.reviewFilters.addEventListener("change", applyReviewFilters);
    elements.reviewFilterToggle.addEventListener("click", () => setReviewFiltersOpen(elements.reviewFilters.hidden));
    elements.reviewFilters.addEventListener("keydown", event => {
      if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
      event.preventDefault();
      setReviewFiltersOpen(false);
      elements.reviewFilterToggle.focus({ preventScroll: true });
    });
    elements.reviewResetButton.addEventListener("click", resetReviewFilters);
    elements.reviewMoreButton.addEventListener("click", () => {
      const previousCount = elements.searchResults.children.length;
      reviewLimit += 20;
      applyReviewFilters();
      elements.searchResults.children[previousCount]?.focus();
    });
    let composing = false;
    elements.searchInput.addEventListener("compositionstart", () => { composing = true; });
    elements.searchInput.addEventListener("compositionend", () => {
      composing = false;
      applyReviewFilters();
    });
    elements.searchInput.addEventListener("input", event => {
      if (!composing && !event.isComposing) applyReviewFilters();
    });
    elements.searchInput.addEventListener("keydown", event => {
      if (!composing) handleReviewKey(event);
    });
    elements.searchResults.addEventListener("keydown", handleReviewKey);
  }

  function handleReviewKey(event) {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const { searchInput, searchResults, reviewMoreButton } = elements;
    const fromInput = event.target === searchInput;
    if (fromInput && event.key === "Escape" && searchInput.value) {
      event.preventDefault();
      searchInput.value = "";
      applyReviewFilters();
      return;
    }
    if (fromInput && event.key === "Enter") {
      event.preventDefault();
      searchResults.querySelector("button")?.click();
      return;
    }
    if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
    const down = event.key === "ArrowDown";
    if (fromInput && !down) return;
    const next = fromInput ? searchResults.firstElementChild :
      down ? event.target.nextElementSibling : event.target.previousElementSibling;
    if (next && !next.matches("button")) return;
    event.preventDefault();
    if (next) next.focus();
    else if (!down) searchInput.focus();
    else if (!reviewMoreButton.hidden) reviewMoreButton.click();
  }

  return {
    bindReviewControls, releaseReviewIndex, renderSearch,
  };
})();
