function syncEntryFromForm() {
  const entry = currentEntry();
  const values = {
    title: elements.entryTitle.value.trim() || (pageScopeForMode(entry.mode) === "day" ? defaultDayTitle(state.selectedDate) : "未命名手帐"),
    mood: elements.moodSelect.value,
    html: sanitizeEditorHtml(elements.journalEditor.innerHTML),
    text: editorPlainText(),
    focus: elements.modeFocus.hidden ? elements.focusInput.value : elements.modeFocusInput.value,
  };
  if (Object.entries(values).every(([key, value]) => entry[key] === value)) return;
  Object.assign(entry, values);
  elements.journalText.value = entry.text;
  elements.focusInput.value = entry.focus;
  elements.modeFocusInput.value = entry.focus;
  reviewPanel.renderSearch();
  persistState();
}

function runEditorCommand(button) {
  const command = button.dataset.editorCommand;
  if (!command) return;
  elements.journalEditor.focus();
  document.execCommand(command, false, button.dataset.editorValue || null);
  syncEntryFromForm();
}

function runEditorInsert(button) {
  const kind = button.dataset.editorInsert;
  if (!kind) return;
  // An insert follows a selected passage instead of deleting the passage.
  const selection = window.getSelection();
  if (selection?.rangeCount && elements.journalEditor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
    selection.collapseToEnd();
  }
  if (kind === "divider") {
    insertEditorHtml('<hr><p><br></p>');
  }
  if (kind === "twocol") {
    // A leading break keeps WebKit from merging the first column into the
    // previous paragraph or quote while retaining the native undo step.
    const boundary = editorPlainText() ? "<br>" : "";
    insertEditorHtml(
      boundary + '<section class="editor-columns"><p>左栏记录</p><p>右栏记录</p></section><p><br></p>'
    );
  }
}

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeEditorHtml(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  template.content.querySelectorAll("script, style, iframe, frame, object, embed, link, meta, base").forEach((node) => node.remove());
  template.content.querySelectorAll("*").forEach((node) => {
    [...node.attributes].forEach((attr) => {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on")) node.removeAttribute(attr.name);
      if (/(^|:)(href|src|action|formaction)$/.test(name) && /^\s*(javascript|vbscript|data:text\/html)/i.test(attr.value.replace(/[\u0000-\u001f]/g, ""))) node.removeAttribute(attr.name);
      if (name === "style") {
        const safe = attr.value
          .split(";")
          .map((rule) => rule.trim())
          .filter((rule) => /^(background-color|text-align|color)\s*:/.test(rule))
          .join("; ");
        if (safe) node.setAttribute("style", safe);
        else node.removeAttribute("style");
      }
    });
  });
  return template.innerHTML;
}

function editorPlainText() {
  return elements.journalEditor.innerText.trim();
}

// The hint shows only while the page holds nothing at all. Judged from what is there rather than from
// the markup's shape: typing can leave an empty paragraph beside the new text, and a CSS test for "one
// empty paragraph" then kept the hint on top of the writing.
function refreshEditorHint() {
  const editor = elements.journalEditor;
  if (!editor) return;
  const blank = !editor.textContent.trim() && !editor.querySelector("img, hr, li, table, input, [contenteditable=false]");
  editor.classList.toggle("is-blank", blank);
}

function insertEditorHtml(html) {
  elements.journalEditor.focus();
  document.execCommand("insertHTML", false, html);
  refreshEditorHint();
  syncEntryFromForm();
}

// Keep the slip's own scroll area above the floating page controls and keyboard.
function fitEntryContext() {
  const context = elements.entryContext;
  if (!context?.open || !context.getClientRects().length) return;
  const sheet = context.querySelector(".entry-context__content");
  const paper = context.closest(".paper-page");
  const footer = $(".document-footer .spread-nav");
  const viewport = window.visualViewport;
  const bottom = Math.min(
    paper.getBoundingClientRect().bottom,
    footer?.getBoundingClientRect().top || Infinity,
    viewport ? viewport.height + viewport.offsetTop : window.innerHeight,
  );
  const available = bottom - sheet.getBoundingClientRect().top - 9;
  sheet.style.setProperty("--slip-room", Math.max(92, Math.floor(available)) + "px");
  if (document.activeElement === elements.tagInput) {
    elements.tagInput.scrollIntoView({ block: "nearest" });
  }
}

function renderMood() {
  const mood = currentEntry().mood || "";
  elements.moodSelect.value = mood;
  const choices = $$("#moodChips [data-mood]");
  const selected = choices.find(button => button.dataset.mood === mood);
  choices.forEach((button) => {
    button.setAttribute("aria-checked", String(button === selected));
    button.tabIndex = button === (selected || choices[0]) ? 0 : -1;
  });
  renderEntryContextMeta();
}

// Tapping the chosen mood again clears it, so a page can stay without a mood.
function setMood(mood) {
  elements.moodSelect.value = elements.moodSelect.value === mood ? "" : mood;
  syncEntryFromForm();
  renderMood();
  renderStamp();
}

// The folded "心情与标签" row shows what is recorded, so it can stay closed.
function renderEntryContextMeta() {
  if (!elements.entryContextMeta) return;
  const entry = currentEntry();
  const copy = MODE_COPY[entry.mode] || MODE_COPY.daily;
  const tags = copy.showTags ? entry.tags : [];
  const recorded = [
    copy.showMood && MOOD_LABELS[entry.mood],
    copy.showTags && entry.drafts?.tag && "标签草稿",
    tags.length && `${tags.slice(0, 2).map((tag) => `#${tag}`).join(" ")}${tags.length > 2 ? ` 等 ${tags.length} 个` : ""}`,
  ].filter(Boolean);
  elements.entryContextMeta.dataset.recorded = String(recorded.length > 0);
  elements.entryContextMeta.textContent = recorded.length
    ? recorded.join(" · ")
    : [copy.showMood && "心情", copy.showTags && "页签", copy.prompts.length && "提示"].filter(Boolean).join(" · ");
}

const dailyPromptOffsets = new Map();

function dailyPromptFor(key) {
  const date = parseDate(key);
  const dayOfYear = Math.round((date - new Date(date.getFullYear(), 0, 1)) / 86_400_000);
  const index = (dayOfYear + date.getFullYear() * 11 + (dailyPromptOffsets.get(key) || 0)) % DAILY_PROMPTS.length;
  return DAILY_PROMPTS[index];
}

// Shown only on a blank daily page; it disappears as soon as anything is written.
function renderDailyPrompt() {
  if (!elements.dailyPrompt) return;
  const entry = currentEntry();
  const visible = (entry.mode || "daily") === "daily" && !hasUserContent(entry) && !editorPlainText();
  elements.dailyPrompt.hidden = !visible;
  if (!visible) elements.dailyPrompt.open = false;
  if (visible) elements.dailyPromptText.textContent = dailyPromptFor(state.selectedDate);
}

function useDailyPrompt() {
  const editor = elements.journalEditor;
  if (editor.classList.contains("is-blank")) {
    // On a blank page the prompt becomes the first line, and writing carries on right after it.
    editor.innerHTML = `<p>${escapeHtml(dailyPromptFor(state.selectedDate))}</p>`;
    refreshEditorHint(); // before focusing, or the blank-page handler would clear the line again
    editor.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(editor.firstChild);
    range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    syncEntryFromForm();
  } else {
    insertEditorHtml(`<p>${escapeHtml(dailyPromptFor(state.selectedDate))}</p>`);
  }
  renderDailyPrompt();
  renderSpreadScope();
}

function nextDailyPrompt() {
  const key = state.selectedDate;
  dailyPromptOffsets.set(key, (dailyPromptOffsets.get(key) || 0) + 1);
  renderDailyPrompt();
}

// Undo only the removed item. Saving a copy of the whole list would discard
// changes made while the undo button was visible.
function editorRemoveButton(field, item, label, render) {
  const button = document.createElement("button");
  button.type = "button";
  button.title = "移除" + label;
  if (field === "tags") {
    button.className = "tag-pill__remove";
    button.textContent = "×";
  } else {
    button.innerHTML = '<svg aria-hidden="true"><use href="#icon-trash"></use></svg>';
  }
  const description = field === "tags" ? "#" + item : item.text || item.name || item.caption || "";
  button.setAttribute("aria-label", (button.title + " " + description).trim());
  button.addEventListener("click", event => {
    const keyboard = event.detail === 0;
    const key = pageHistoryKey();
    const entry = currentEntry();
    const list = entry[field];
    const index = list.indexOf(item);
    if (index < 0) return;
    const after = list[index + 1];
    const before = list[index - 1];
    function refresh() {
      render();
      scheduleStats();
      reviewPanel.renderSearch();
      persistState();
    }
    list.splice(index, 1);
    refresh();
    notify("已移除" + label, { label: "撤销", run() {
      if (key !== pageHistoryKey() || entry !== currentEntry()) {
        return notify("页面已切换，未在当前页恢复" + label);
      }
      const items = entry[field];
      if (items.some(other => other === item || (item.id && item.id === other.id))) {
        return notify(label + "已在本页");
      }
      const next = items.indexOf(after);
      const previous = items.indexOf(before);
      items.splice(next >= 0 ? next : previous >= 0 ? previous + 1 : index, 0, item);
      refresh();
      notify("已恢复" + label);
      if (keyboard) elements[field.slice(0, -1) + "Input"]?.focus({ preventScroll: true });
    } });
    if (keyboard) elements.actionToast?.querySelector("button")?.focus({ preventScroll: true });
  });
  return button;
}

function renderTags() {
  const entry = currentEntry();
  elements.tagList.innerHTML = "";
  entry.tags.forEach((tag) => {
    const pill = document.createElement("span");
    pill.className = "tag-pill";
    pill.title = "页签";
    const label = document.createElement("span");
    label.className = "tag-pill__label";
    label.textContent = `#${tag}`;
    pill.append(label, editorRemoveButton("tags", tag, "页签", renderTags));
    elements.tagList.append(pill);
  });
  renderEntryContextMeta();
}

const DRAFT_FIELDS = ["tag", "task", "fragment", "bullet"];

function firstDraftField(page) {
  return DRAFT_FIELDS.find(field => typeof page?.drafts?.[field] === "string" && page.drafts[field].trim());
}

function hasEntryDrafts(page) {
  return Boolean(firstDraftField(page));
}

function restoreEntryDrafts(entry) {
  const drafts = entry.drafts || {};
  for (const field of DRAFT_FIELDS) {
    const input = elements[field + "Input"];
    const value = typeof drafts[field] === "string" ? drafts[field] : "";
    if (input && input.value !== value) input.value = value;
  }
  if (elements.bulletType) {
    elements.bulletType.value = ["event", "note", "migrate"].includes(drafts.bulletType) ? drafts.bulletType : "task";
  }
  updateDraftHint(entry);
}

function updateDraftHint(entry) {
  const label = elements.pageExtras?.querySelector("summary span");
  if (label) {
    const { fragment, task, bullet } = entry.drafts || {};
    label.textContent = fragment || task || bullet ? "待办、便签与习惯 · 有草稿" : "待办、便签与习惯";
  }
  renderEntryContextMeta();
}

// Save the unfinished text directly on its spread. It is private to the notebook
// backup and must not consume an undo version, enter a share card or create a task.
function updateEntryDraft(field, submitting = false) {
  const entry = currentEntry();
  const group = entry.pageGroups[entry.activePageGroup];
  const value = elements[field + "Input"].value;
  const drafts = { ...entry.drafts };
  if (value) drafts[field] = value;
  else delete drafts[field];
  if (field === "bullet") {
    if (value) drafts.bulletType = elements.bulletType.value;
    else delete drafts.bulletType;
  }
  if (JSON.stringify(drafts) === JSON.stringify(entry.drafts)) return;
  const key = state.selectedDate + ":" + group.id;
  if (!pendingDraftEdits.has(key)) {
    pendingDraftEdits.set(key, { date: state.selectedDate, base: { ...entry.drafts }, fields: new Set() });
  }
  pendingDraftEdits.get(key).fields.add(field);
  const hadDraft = hasEntryDrafts(entry);
  entry.drafts = drafts;
  group.drafts = { ...drafts };
  updateDraftHint(entry);
  if (!submitting) {
    if (hadDraft !== hasEntryDrafts(entry)) {
      scheduleStats();
      reviewPanel.renderSearch();
    }
    scheduleStateWrite();
  }
}

function clearEntryDraft(field) {
  elements[field + "Input"].value = "";
  updateEntryDraft(field, true);
}

function bindEntryDrafts() {
  const actions = { tag: addTag, task: addTask, fragment: addFragment, bullet: addBullet };
  for (const field of DRAFT_FIELDS) {
    const input = elements[field + "Input"];
    input.addEventListener("input", () => updateEntryDraft(field));
    input.addEventListener("keydown", event => {
      // Safari can clear isComposing just before the final IME keydown.
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
      if (event.key !== "Enter" && !(field === "tag" && [",", "，"].includes(event.key))) return;
      event.preventDefault();
      actions[field]();
    });
  }
  elements.bulletType.addEventListener("change", () => updateEntryDraft("bullet"));
}

function addTag() {
  const value = elements.tagInput.value.trim().replace(/^#/, "");
  if (!value) return;
  const entry = currentEntry();
  if (!entry.tags.includes(value)) entry.tags.push(value);
  clearEntryDraft("tag");
  renderTags();
  reviewPanel.renderSearch();
  persistState();
}

// The text is already the editor. No extra dialog, duplicate input, or second
// list of unsaved items. Ignore empty edits and preserve the original on Esc.
function listText(row, label, updateControl) {
  const text = document.createElement("span");
  text.textContent = row.text;
  text.setAttribute("contenteditable", "plaintext-only");
  text.setAttribute("role", "textbox");
  text.setAttribute("aria-label", "编辑" + label);
  text.setAttribute("enterkeyhint", "done");
  let initial;
  function save(value) {
    if (!value || value === row.text || !text.isConnected) return;
    row.text = value;
    updateControl?.(value);
    text.nextElementSibling?.setAttribute("aria-label", "移除" + label + " " + value);
    scheduleStats();
    persistState();
  }
  text.addEventListener("focus", () => { initial = row.text; });
  text.addEventListener("input", () => save(text.textContent.trim()));
  text.addEventListener("blur", () => { text.textContent = row.text; });
  text.addEventListener("keydown", event => {
    if (event.isComposing || event.keyCode === 229 || !["Enter", "Escape"].includes(event.key)) return;
    event.preventDefault();
    if (event.key === "Escape") save(initial);
    text.blur();
  });
  return text;
}

function renderFragments() {
  const entry = currentEntry();
  elements.fragmentList.innerHTML = "";
  if (!entry.fragments.length) {
    appendEmptyState(elements.fragmentList, "还没有便签。");
    return;
  }
  entry.fragments.forEach((fragment) => {
    const item = document.createElement("li");
    item.append(listText(fragment, "灵感便签"), editorRemoveButton("fragments", fragment, "灵感便签", renderFragments));
    elements.fragmentList.append(item);
  });
}

function addFragment() {
  const text = elements.fragmentInput.value.trim();
  if (!text) return;
  currentEntry().fragments.unshift({ id: crypto.randomUUID(), text, createdAt: new Date().toISOString() });
  clearEntryDraft("fragment");
  renderFragments();
  scheduleStats();
  reviewPanel.renderSearch();
  notify("已贴上灵感便签");
  persistState();
}

function bulletMarker(type) {
  return { task: "•", event: "○", note: "-", migrate: ">" }[type] || "-";
}

function renderBullets() {
  const entry = currentEntry();
  elements.bulletList.innerHTML = "";
  if (!entry.bullets.length) {
    appendEmptyState(elements.bulletList, "还没有子弹记录。");
    return;
  }
  entry.bullets.forEach((bullet) => {
    const item = document.createElement("li");
    item.dataset.type = bullet.type;

    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "bullet-marker";
    marker.title = bullet.type === "task" ? "切换完成" : "切换标记";
    marker.setAttribute("aria-label", marker.title + " " + bullet.text);
    function updateMarker() {
      marker.textContent = bullet.done ? "x" : bulletMarker(bullet.type);
      marker.setAttribute("aria-pressed", String(Boolean(bullet.done)));
      item.classList.toggle("is-done", Boolean(bullet.done));
    }
    updateMarker();
    marker.addEventListener("click", () => {
      bullet.done = !bullet.done;
      updateMarker();
      scheduleStats();
      persistState();
    });

    const text = listText(bullet, "子弹记录", value => marker.setAttribute("aria-label", marker.title + " " + value));
    item.append(marker, text, editorRemoveButton("bullets", bullet, "子弹记录", renderBullets));
    elements.bulletList.append(item);
  });
}

function parseBulletText(rawText, fallbackType) {
  const match = rawText.match(/^([•○x>-])\s*(.+)$/i);
  if (!match) return { type: fallbackType, text: rawText, done: false };
  const marker = match[1].toLowerCase();
  const typeMap = {
    "•": "task",
    "○": "event",
    "-": "note",
    ">": "migrate",
    x: "task",
  };
  return {
    type: typeMap[marker] || fallbackType,
    text: match[2].trim(),
    done: marker === "x",
  };
}

function addBullet() {
  const rawText = elements.bulletInput.value.trim();
  if (!rawText) return;
  const parsed = parseBulletText(rawText, elements.bulletType.value);
  if (!parsed.text) return;
  currentEntry().bullets.unshift({
    id: crypto.randomUUID(),
    type: parsed.type,
    text: parsed.text,
    done: parsed.done,
    createdAt: new Date().toISOString(),
  });
  clearEntryDraft("bullet");
  renderBullets();
  scheduleStats();
  reviewPanel.renderSearch();
  notify("已记下");
  persistState();
}

function syncBulletsToEditor() {
  const entry = currentEntry();
  if (!entry.bullets.length) {
    notify("右页还没有可整理的速记");
    return;
  }
  const stamp = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(parseDate(state.selectedDate));
  const items = entry.bullets
    .map((bullet) => `<li><strong>${escapeHtml(bullet.done ? "x" : bulletMarker(bullet.type))}</strong> ${escapeHtml(bullet.text)}</li>`)
    .join("");
  const block = `<p><strong>${stamp} Bullet Log 整理</strong></p><ul class="synced-bullet-list">${items}</ul>`;
  elements.journalEditor.innerHTML = `${elements.journalEditor.innerHTML}${block}`;
  refreshEditorHint();
  syncEntryFromForm();
  notify("已整理到左页正文");
}

function renderPhotos() {
  const entry = currentEntry();
  elements.photoGrid.innerHTML = "";
  if (!entry.photos.length) {
    appendEmptyState(elements.photoGrid, "还没有照片或票根。", "div");
    return;
  }
  entry.photos.forEach((photo, index) => {
    const card = document.createElement("figure");
    const image = document.createElement("img");
    const name = photo.name || `照片 ${index + 1}`;
    image.alt = photo.caption || name;
    function unavailable() {
      image.removeAttribute("src");
      image.alt = "照片无法显示 · " + name;
    }
    image.addEventListener("error", unavailable, { once: true });
    if (typeof photo.src === "string" && photo.src.startsWith("data:image/")) image.src = photo.src;
    else unavailable();

    const caption = document.createElement("input");
    caption.value = photo.caption || "";
    caption.placeholder = "写一句旁白";
    caption.setAttribute("aria-label", name + " 的旁白");
    caption.addEventListener("input", () => {
      photo.caption = caption.value;
      if (image.hasAttribute("src")) image.alt = photo.caption || name;
      reviewPanel.renderSearch();
      persistState();
    });

    card.append(image, caption, editorRemoveButton("photos", photo, "照片", renderPhotos));
    elements.photoGrid.append(card);
  });
}

async function compressPhoto(file, reencode = false) {
  // Decode from the file directly, without keeping a second full-size base64 copy.
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (!width || !height) throw new Error("图片没有可用的尺寸");
    const scale = Math.min(1, 1600 / Math.max(width, height));
    if (!reencode && scale === 1 && file.size < 900_000 && /^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onabort = reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    // WebP keeps transparent cutouts. Browsers without a WebP encoder return PNG.
    const format = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
    const src = canvas.toDataURL(format, 0.84);
    if (!src.startsWith("data:image/")) throw new Error("无法生成图片");
    return src;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function addPhotos(files) {
  if (!files.length) return;
  const target = pageHistoryKey();
  const photos = currentEntry().photos;
  let added = 0;
  notify(`正在整理 ${files.length} 张图片`);
  for (const file of files) {
    if (file.type && !file.type.startsWith("image/")) continue;
    const src = await compressPhoto(file).catch(() => null);
    // A restore can replace the list without changing the date or page ID.
    if (pageHistoryKey() !== target || currentEntry().photos !== photos) {
      return notify(`页面已切换，停止添加。原页已加入 ${added} 张，剩余图片请重新选择`);
    }
    if (!src) continue;
    photos.splice(added, 0, {
      id: crypto.randomUUID(),
      name: file.name,
      src,
      caption: "",
      createdAt: new Date().toISOString(),
    });
    added++;
    persistState();
  }
  if (!added) return notify("无法读取图片，请检查文件是否损坏或更换格式");
  renderPhotos();
  scheduleStats();
  reviewPanel.renderSearch();
  const failed = files.length - added;
  notify(`已加入 ${added} 张图片` + (failed ? `，另有 ${failed} 张未能读取` : ""));
}

function openPageTasks() {
  if (currentEntry().mode !== "daily") return;
  if (activeTool !== "type") setTool("type");
  setMobilePage("ink");
  elements.pageExtras.open = true;
  elements.taskInput.focus({ preventScroll: true });
  elements.taskInput.scrollIntoView({ block: "center" });
}

function renderTasks() {
  const entry = currentEntry();
  elements.taskList.innerHTML = "";
  // Older pages still hold the two example tasks; unless ticked, they are not real tasks.
  const tasks = entry.tasks.filter(isUserTask);
  function updateProgress() {
    const done = tasks.filter(task => task.done).length;
    elements.taskCount.textContent = tasks.length ? `${done}/${tasks.length}` : "";
    if (elements.migrateTasksButton) elements.migrateTasksButton.disabled = !tasks.some(isPendingTask);
  }
  updateProgress();
  if (!tasks.length) {
    appendEmptyState(elements.taskList, "还没有待办。");
    return;
  }

  tasks.forEach((task) => {
    const item = document.createElement("li");
    item.classList.toggle("is-done", task.done);

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = task.done;
    checkbox.setAttribute("aria-label", task.text);
    checkbox.addEventListener("change", () => {
      task.done = checkbox.checked;
      item.classList.toggle("is-done", task.done);
      updateProgress();
      scheduleStats();
      persistState();
    });

    const label = listText(task, "待办", value => {
      task.userCreated = true;
      checkbox.setAttribute("aria-label", value);
    });
    item.append(checkbox, label, editorRemoveButton("tasks", task, "待办", renderTasks));
    elements.taskList.append(item);
  });
}

function addTask() {
  const text = elements.taskInput.value.trim();
  if (!text) return;
  currentEntry().tasks.push({ id: crypto.randomUUID(), text, done: false, userCreated: true });
  clearEntryDraft("task");
  renderTasks();
  scheduleStats();
  reviewPanel.renderSearch();
  notify("已添加待办");
  persistState();
}

function renderHabits() {
  const habits = currentEntry().habits;
  elements.habitInputs.forEach((input) => {
    input.checked = Boolean(habits[input.dataset.habit]);
  });
}

function bindWritingControls() {
  [elements.entryTitle, elements.moodSelect, elements.focusInput, elements.modeFocusInput].forEach((input) => {
    input.addEventListener("input", syncEntryFromForm);
    input.addEventListener("change", syncEntryFromForm);
  });
  elements.journalEditor.addEventListener("input", () => {
    refreshEditorHint();
    syncEntryFromForm();
    renderDailyPrompt();
    renderSpreadScope();
  });
  elements.entryContext?.addEventListener("toggle", () => {
    if (elements.entryContext.open) fitEntryContext();
    else elements.entryContext.querySelector(".entry-context__content").scrollTop = 0;
  });
  const scheduleFit = () => journalJobs.frame("entry-context", fitEntryContext);
  window.addEventListener("resize", scheduleFit);
  window.visualViewport?.addEventListener("resize", scheduleFit);
  elements.moodChips?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-mood]");
    if (button) setMood(button.dataset.mood);
  });
  elements.moodChips?.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const choices = $$("[data-mood]", elements.moodChips);
    const index = choices.indexOf(event.target);
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[event.key];
    if (index < 0 || !step) return;
    event.preventDefault();
    const target = Math.abs(step) === 4
      ? choices[Math.min(choices.length - 1, index < 4 ? index + 4 : index - 4)]
      : choices[(index + step + choices.length) % choices.length];
    target.focus();
    setMood(target.dataset.mood);
  });
  elements.useDailyPromptButton?.addEventListener("click", useDailyPrompt);
  elements.nextDailyPromptButton?.addEventListener("click", nextDailyPrompt);
  elements.journalEditor.addEventListener("blur", syncEntryFromForm);
  // Keep input state separate from toolbar visibility so undo survives blur.
  elements.journalEditor.addEventListener("focus", () => elements.body.classList.add("is-writing"));
  bindWritingViewport();
  // Keyboard users can move between the writing surface and the More menu.
  // Fold the tray only after focus has left both.
  function leaveEditor() {
    window.setTimeout(() => {
      if (document.activeElement === elements.journalEditor || elements.editorToolbar.contains(document.activeElement)) return;
      $(".editor-more").open = false;
      elements.body.classList.remove("is-writing");
    }, 120);
  }
  elements.journalEditor.addEventListener("blur", leaveEditor);
  elements.editorToolbar.addEventListener("focusout", leaveEditor);
  // Back to the text tools as soon as the text is touched: after drawing, the editor may still hold
  // focus, so its focus event would not fire again.
  elements.journalEditor.addEventListener("pointerdown", () => {
    if (elements.body.dataset.inputMode !== "write") setMobilePage("write");
  });
  elements.journalEditor.addEventListener("focus", () => {
    if (elements.body.dataset.inputMode !== "write") setMobilePage("write");
    // An empty paragraph has no line for the caret, so typing landed beside it, outside any paragraph.
    // A blank page gets one real line to write on, with the caret in it.
    const editor = elements.journalEditor;
    if (editor.classList.contains("is-blank") && editor.innerHTML !== "<p><br></p>") {
      editor.innerHTML = "<p><br></p>";
      const range = document.createRange();
      range.setStart(editor.firstChild, 0);
      range.collapse(true);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
  });
}

function bindEditorTools() {
  const toggles = elements.editorToolbar.querySelectorAll("[data-editor-command][aria-pressed]");
  function syncFormatButtons() {
    const inEditor = elements.journalEditor.contains(window.getSelection()?.anchorNode);
    for (const button of toggles) {
      const active = inEditor && document.queryCommandState?.(button.dataset.editorCommand);
      button.setAttribute("aria-pressed", String(Boolean(active)));
    }
  }
  document.addEventListener("selectionchange", syncFormatButtons);
  elements.journalEditor.addEventListener("input", syncFormatButtons);
  elements.editorToolbar.addEventListener("mousedown", (event) => {
    // Keep the selection without cancelling the touch click on WebKit.
    if (event.target.closest("[data-editor-command], [data-editor-insert], .editor-more > summary")) event.preventDefault();
  });
  elements.editorToolbar.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    runEditorCommand(button);
    runEditorInsert(button);
    syncFormatButtons();
    button.closest(".editor-more")?.removeAttribute("open");
  });

  bindEntryDrafts();
  $("#addTagButton")?.addEventListener("click", () => {
    if (elements.tagInput.value.trim()) addTag();
    else elements.tagInput.focus();
  });
  elements.addFragmentButton.addEventListener("click", addFragment);
  elements.addBulletButton.addEventListener("click", addBullet);
  elements.syncBulletsButtons.forEach((button) => {
    button.addEventListener("click", syncBulletsToEditor);
  });
  // File inputs are cleared after reading: the same file can be chosen again, and no file lingers in the page.
  elements.photoInput.addEventListener("change", () => {
    const files = [...elements.photoInput.files];
    elements.photoInput.value = "";
    addPhotos(files);
  });
  $$(".prompt-row button").forEach((button) => {
    button.addEventListener("click", () => {
      elements.entryContext.open = false;
      insertEditorHtml(`<p>${escapeHtml(button.dataset.prompt)}</p>`);
      renderDailyPrompt();
    });
  });

  $("#openTasksButton").addEventListener("click", openPageTasks);
  elements.addTaskButton.addEventListener("click", addTask);
}
