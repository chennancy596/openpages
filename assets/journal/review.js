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

function hasUserContent(entry, key = state.selectedDate, summaries = state.health?.summaries) {
  return Boolean(
    hasEntryDrafts(entry) ||
    (entry.text || "").trim() ||
    (entry.html || "").replace(/<[^>]*>/g, "").trim() ||
    (entry.focus || "").trim() ||
    entry.mood ||
    (entry.title?.trim() && entry.title !== MODE_TITLES[entry.mode] &&
      (CALENDAR_PAGE_MODES.has(entry.mode) ? entry.title !== defaultPageTitle(key, entry.mode) : !isDefaultDayTitle(entry.title))) ||
    inkSide(entry) ||
    Object.values(entry.habits || {}).some(Boolean) ||
    (entry.metrics && (entry.metrics.energy !== 3 || entry.metrics.stress !== 2 || entry.metrics.sleep !== 7)) ||
    entry.tags.length ||
    entry.fragments.length ||
    entry.bullets.length ||
    entry.photos.length ||
    entry.stamp ||
    entry.bookmarked ||
    Object.values(entry.week || {}).some((text) => String(text || "").trim()) ||
    Boolean(summaries?.[key]) ||
    entry.stickers.length ||
    hasModuleContent(entry) ||
    entry.tasks.some(isUserTask)
  );
}

function hasMeaningfulContent(entry, key = state.selectedDate) {
  return pageGroupsForRead(entry, key).some((group) => hasUserContent(group, key));
}

// Modern strokes can be on either leaf. Older imports may have a single
// marks array, a freehand drawing, or a raster image on the right page.
function inkSide(group) {
  const { marks } = group;
  if (group.ink || group.strokes?.length || marks?.right?.length || (Array.isArray(marks) && marks.length)) return "right";
  return marks?.left?.length ? "left" : null;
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

// Search has no dependency on drawer controls. A snapshot owns all derived
// data for the time the drawer is open. Rebuilding it drops the text cache.
const {
  journalPageIndex, filterJournalPages, buildReviewIndex, pendingTarget,
  reviewTarget, reviewExcerpt, pageGroupExcerpt, findReviewTerm,
} = (() => {
  function journalPageIndex(entries = state.entries, summaries = state.health?.summaries) {
    const pages = [];
    for (const key of Object.keys(entries).sort().reverse()) {
      const groups = pageGroupsForRead(entries[key], key);
      const counts = { day: 0, week: 0, month: 0 };
      const first = pages.length;
      for (const [index, group] of groups.entries()) {
        const scope = pageScopeForMode(group.mode);
        // Even an unwritten spread takes up two page numbers.
        const position = counts[scope]++;
        if (hasUserContent(group, key, summaries)) pages.push({ key, group, index, scope, position });
      }
      for (let i = first; i < pages.length; i++) pages[i].total = counts[pages[i].scope];
    }
    return pages;
  }

  // Use the same spelling for filtering, result targeting and highlighting.
  // Users often mix full-width letters and numbers with ASCII on a Chinese IME.
  function fold(text) {
    return text.normalize("NFKC").toLowerCase();
  }

  function termsFor(query = "") {
    return [...new Set(fold(query).split(/\s+/).filter(Boolean))];
  }

  let segmenter;
  function findReviewTerm(text, terms) {
    if (!terms.length || !text) return null;
    const folded = fold(text);
    for (const term of terms) {
      const start = folded.indexOf(term);
      if (start < 0) continue;
      const end = start + term.length;
      if (folded.length === text.length) return { term, start, end };
      // Compatibility forms such as ﬁ or e + combining accent can change
      // length. Preserve the source spelling and cut only on grapheme edges.
      if (!Intl.Segmenter) return null;
      segmenter ??= new Intl.Segmenter();
      let offset = 0;
      let from;
      for (const { segment, index } of segmenter.segment(text)) {
        offset += fold(segment).length;
        if (from === undefined && offset > start) from = index;
        if (offset >= end) return { term, start: from, end: index + segment.length };
      }
    }
    return null;
  }

  function overlaps(key, mode, start, end) {
    if (end && key > end) return false;
    if (!start || key >= start) return true;
    if (!CALENDAR_PAGE_MODES.has(mode)) return false;
    const last = parseDate(key);
    if (mode === "weekly") last.setDate(last.getDate() + 6);
    else last.setMonth(last.getMonth() + 1, 0);
    return toDateKey(last) >= start;
  }

  function isPhotoSticker(item) {
    return item.type === "photo" && Boolean(item.photo);
  }

  function filterJournalPages(pages, filters, cache, terms = termsFor(filters.query)) {
    const { scope = "all", type = "all", progress, media, tag, start, end } = filters;
    if (start && end && start > end) return [];
    return pages.filter(page => {
      const { key, group } = page;
      if (scope === "bookmarks" && !group.bookmarked) return false;
      if (type !== "all" && group.mode !== type) return false;
      if (tag && !group.tags?.includes(tag)) return false;
      if (!overlaps(key, group.mode, start, end)) return false;
      if (media === "photos" && !group.photos?.length && !group.stickers?.some(isPhotoSticker)) return false;
      if (media === "ink" && !inkSide(group)) return false;
      if (progress === "drafts" && !hasEntryDrafts(group)) return false;
      if (progress === "pending" && !pendingTarget(group)) return false;
      if (!terms.length) return true;
      let text = cache?.get(page);
      if (!text) {
        const source = searchablePageText(group, key);
        text = { source, folded: fold(source) };
        cache?.set(page, text);
      }
      return terms.every(term => text.folded.includes(term));
    });
  }

  function buildReviewIndex(entries = state.entries, summaries = state.health?.summaries) {
    const pages = journalPageIndex(entries, summaries);
    const tags = new Set();
    for (const { group } of pages) for (const tag of group.tags) tags.add(tag);
    const cache = new Map();
    const fields = new WeakMap();
    const filter = (filters, terms) => filterJournalPages(pages, filters, cache, terms);
    function search(filters) {
      const terms = termsFor(filters.query);
      const matches = filter(filters, terms);
      function describe(page) {
        const { key, group } = page;
        const target = targetFor(group, terms, terms.length ? filters.tag : "", filters.progress, filters.media, fields);
        const excerpt = excerptFor(group, key, terms, target, cache.get(page)?.source);
        return { target, excerpt };
      }
      return { matches, describe };
    }
    return { tags, filter, search };
  }

  // This order mirrors the fields visible on the paper. A progress filter
  // resumes work first, then a media filter selects the requested leaf.
  function pendingTarget(group, taskId, terms = []) {
    const bullets = group.mode === "bullet";
    const rows = bullets ? (group.bullets || []) : (group.tasks || []).filter(isUserTask);
    const selector = bullets ? "#bulletList li" : "#taskList li";
    let first = null;
    for (const [index, item] of rows.entries()) {
      if (item.done || (bullets && item.type !== "task") || (taskId && item.id !== taskId)) continue;
      const target = { selector, index, label: "未完成待办", text: item.text, kind: "pending" };
      if (!terms.length) return target;
      const hit = findReviewTerm(item.text, terms);
      if (hit) return { ...target, ...hit };
      first ??= target;
    }
    return first;
  }

  function draftTarget(group) {
    const field = firstDraftField(group);
    if (!field) return null;
    const name = { task: "待办", tag: "页签", fragment: "便签", bullet: "速记" }[field];
    return { selector: "#" + field + "Input", label: name + "草稿", text: "有未提交的草稿", index: 0, kind: "draft" };
  }

  function leafTarget(side, label, text) {
    return { selector: ".paper-page--" + side, label, text, index: 0, kind: "media" };
  }

  function writingTarget(group) {
    const side = inkSide(group);
    if (!side) return null;
    return leafTarget(side, "手写", side === "right" ? "右页手写" : "左页手写");
  }

  function photoText(photo, i) {
    return [photo.caption, photo.name].filter(Boolean).join(" ") || "照片 " + (i + 1);
  }

  function photoTarget(group, terms) {
    const photos = group.photos || [];
    let first = null;
    for (const [index, photo] of photos.entries()) {
      const text = photoText(photo, index);
      const target = { selector: "#photoGrid figure", label: "照片", text, index, kind: "media" };
      const hit = findReviewTerm(text, terms);
      if (hit) return { ...target, ...hit };
      first ??= target;
      if (!terms.length) break;
    }
    if (first) return first;
    const stickers = group.stickers?.filter(isPhotoSticker);
    if (!stickers?.length) return null;
    // Placed photos live in one shared layer, outside both paper elements.
    return leafTarget(stickers[0].side === "right" ? "right" : "left", "照片", stickers.length + " 张照片");
  }

  function reviewTarget(group, query = "", tag = "", progress = "all", media = "all") {
    return targetFor(group, termsFor(query), tag, progress, media);
  }

  function pageFields(group) {
    const fields = [];
    const add = (selector, label, value, index = 0) => {
      const text = String(value || "").trim();
      if (text) fields.push({ selector, label, text, index });
    };
    add("#journalEditor", "正文", group.text || (group.html && plainTextFromHtml(group.html)));
    add(MODE_COPY[group.mode]?.focusLabel ? "#modeFocusInput" : "#focusInput", "重点", group.focus);
    (group.fragments || []).forEach((item, i) => add("#fragmentList li", "便签", item.text, i));
    (group.tasks || []).filter(isUserTask)
      .forEach((item, i) => add("#taskList li", "待办", item.text, i));
    (group.bullets || []).forEach((item, i) => add("#bulletList li", "速记", item.text, i));
    (group.photos || []).forEach((item, i) => add("#photoGrid figure", "照片", photoText(item, i), i));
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
    return fields;
  }

  function targetFor(group, terms, tag, progress, media, cache) {
    if (progress === "drafts") return draftTarget(group);
    if (progress === "pending") return pendingTarget(group, null, terms);
    if (media === "photos") return photoTarget(group, terms);
    if (media === "ink") return writingTarget(group);
    let fields = cache?.get(group);
    if (!fields) {
      fields = pageFields(group);
      cache?.set(group, fields);
    }
    if (terms.length) {
      for (const field of fields) {
        const hit = findReviewTerm(field.text, terms);
        if (hit) return { ...field, ...hit };
      }
    }
    if (tag) {
      const hit = fields.find(field => field.label === "页签" && field.text === tag);
      if (hit) return hit;
    }
    return fields[0] || draftTarget(group) || writingTarget(group) || photoTarget(group, terms);
  }

  function reviewExcerpt(group, key, query, target = reviewTarget(group, query)) {
    return excerptFor(group, key, termsFor(query), target);
  }

  function excerptFor(group, key, terms, target, cachedSource) {
    const plain = () => escapeHtml(pageGroupExcerpt(group, target));
    if (!terms.length || target?.kind === "draft") return plain();
    const pinned = target?.kind === "pending" || target?.kind === "media";
    if (pinned && !target.term) return plain();
    const source = target?.term ? target.text : cachedSource ?? searchablePageText(group, key);
    const hit = target?.term ? target : findReviewTerm(source, terms);
    if (!hit) return plain();
    const start = Math.max(0, hit.start - 24);
    const end = Math.min(source.length, hit.end + 60);
    const before = escapeHtml(source.slice(start, hit.start));
    const match = escapeHtml(source.slice(hit.start, hit.end));
    const after = escapeHtml(source.slice(hit.end, end));
    return (start ? "…" : "") + before + "<mark>" + match + "</mark>" + after + (end < source.length ? "…" : "");
  }

  function pageGroupExcerpt(group, target = reviewTarget(group)) {
    const value = target?.text || (group.bookmarked ? "已夹书签" : "打开当天内页");
    return value.replace(/\s+/g, " ").slice(0, 34);
  }

  return {
    journalPageIndex, filterJournalPages, buildReviewIndex, pendingTarget,
    reviewTarget, reviewExcerpt, pageGroupExcerpt, findReviewTerm,
  };
})();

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
      const hit = findReviewTerm(node.data, [target.term]);
      if (!hit) continue;
      const range = document.createRange();
      range.setStart(node, Math.min(hit.start, node.length));
      range.collapse(true);
      const box = range.getBoundingClientRect();
      if (box.height) paper.scrollTop += box.top - paper.getBoundingClientRect().top - paper.clientHeight / 3;
      break;
    }
  });
}

const reviewPanel = (() => {
  let reviewScope = "all";
  const pageSize = 20;
  let reviewIndex = null;
  let results = null;
  function releaseReviewIndex() {
    reviewIndex = null;
    results = null;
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

  function readFilters() {
    return {
      query: elements.searchInput.value.trim(), scope: reviewScope,
      type: elements.reviewTypeFilter.value, tag: elements.reviewTagFilter.value,
      progress: elements.reviewProgressFilter.value, media: elements.reviewMediaFilter.value,
      start: elements.reviewStartDate.value, end: elements.reviewEndDate.value,
    };
  }

  function activeCriteria(filters) {
    return [
      filters.type !== "all" && LAYOUT_LABELS[filters.type],
      filters.progress !== "all" && elements.reviewProgressFilter.selectedOptions[0].textContent,
      filters.media !== "all" && elements.reviewMediaFilter.selectedOptions[0].textContent,
      filters.tag && "#" + filters.tag,
      filters.start && filters.end ? filters.start + " 至 " + filters.end :
        filters.start ? "从 " + filters.start + " 起" : filters.end && "截至 " + filters.end,
    ].filter(Boolean);
  }

  function emptyMessage(filters, criteria, invalidRange) {
    if (invalidRange) return "请调整日期范围。";
    if (filters.query || criteria.length > 1) return "没有符合条件的内页。";
    if (filters.scope === "bookmarks") {
      return criteria.length ? "没有符合条件的书签。" : "还没有书签。在页脚点一下书签，就能在这里找到那一页。";
    }
    if (filters.progress === "drafts") return "没有未提交的草稿。";
    if (filters.progress === "pending") return "没有未完成的待办。";
    if (filters.media === "photos") return "还没有照片。可以在素材里贴一张照片。";
    if (filters.media === "ink") return "还没有手写。用笔在任意一页写下几笔，就能在这里找到。";
    return criteria.length ? "没有符合条件的内页。" : "还没有写过的页。";
  }

  function applyReviewFilters() {
    if (!reviewIndex) return;
    const filters = readFilters();
    const signature = JSON.stringify(filters);
    // Some IMEs send input immediately after compositionend with the same value.
    if (signature === results?.signature) return;
    results = { ...reviewIndex.search(filters), signature };
    const invalidRange = filters.start && filters.end && filters.start > filters.end;
    elements.reviewEndDate.setCustomValidity(invalidRange ? "结束日期不能早于开始日期" : "");
    const criteria = activeCriteria(filters);
    elements.reviewFilterToggle.classList.toggle("has-filters", criteria.length > 0);
    elements.reviewDateLabel.hidden = !criteria.length || !elements.reviewFilters.hidden;
    elements.reviewDateLabel.textContent = criteria.join(" · ");
    elements.reviewResetButton.hidden = !criteria.length && !filters.query && filters.scope === "all";
    elements.searchResults.replaceChildren();
    if (results.matches.length) return appendBatch();
    elements.reviewSummary.textContent = invalidRange ? "结束日期不能早于开始日期" : "共 0 条";
    elements.reviewMoreButton.hidden = true;
    appendEmptyState(elements.searchResults, emptyMessage(filters, criteria, invalidRange), "p");
  }

  // Keep already rendered buttons and keyboard focus intact while paging.
  function appendBatch() {
    if (!results) return;
    const start = elements.searchResults.children.length;
    const count = results.matches.length;
    const end = Math.min(count, start + pageSize);
    const fragment = document.createDocumentFragment();
    for (let i = start; i < end; i++) {
      const page = results.matches[i];
      fragment.append(resultButton(page, results.describe(page)));
    }
    elements.searchResults.append(fragment);
    elements.reviewMoreButton.hidden = end >= count;
    elements.reviewSummary.textContent = "共 " + count + " 条" + (end < count ? " · 已显示 " + end + " 条" : "");
  }

  function resultButton({ key, group, index, scope, position, total }, { target: summary, excerpt }) {
    const date = parseDate(key);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "review-page";
    const label = LAYOUT_LABELS[group.mode] || "自由内页";
    const sameYear = key.slice(0, 4) === todayKey().slice(0, 4);
    const meta = [
      !sameYear && `${date.getFullYear()}年`,
      scope === "day" && WEEKDAY_NAMES[date.getDay()],
      group.mode === "daily" ? summary?.label || "日记" : label,
      total > 1 && `第 ${pageRangeLabel(position)} 页`,
    ].filter(Boolean).join(" · ");
    const title = isDefaultDayTitle(group.title) || summary?.label === "标题" ? "" : group.title || "";
    button.innerHTML = `
      <span class="review-page__date" aria-hidden="true"><small>${date.getMonth() + 1}月</small><strong>${String(date.getDate()).padStart(2, "0")}</strong></span>
      <span class="review-page__body">
        ${title ? `<strong class="review-page__title">${escapeHtml(title)}</strong>` : ""}
        <span class="review-page__excerpt">${excerpt}</span>
        <small class="review-page__meta">${escapeHtml(meta)}</small>
      </span>
      ${group.bookmarked ? '<svg class="review-page__bookmark" aria-label="已夹书签"><use href="#icon-bookmark"></use></svg>' : ""}`;
    const pageDate = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
    const preview = button.querySelector(".review-page__excerpt").textContent;
    button.setAttribute("aria-label", [pageDate, label, `第 ${pageRangeLabel(position)} 页`, summary?.label, title, preview, group.bookmarked && "已夹书签"].filter(Boolean).join("，"));
    button.addEventListener("click", event => openReviewPage(key, index, summary, event.detail === 0));
    return button;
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
    elements.reviewMediaFilter.value = "all";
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
      appendBatch();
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
