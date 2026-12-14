let toastTimer = null;
let deferredInstallPrompt = null;

function scheduleToastHide(delay) {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    // Passive hints wait until the phone keyboard closes. Save errors and undo actions stay live.
    if (elements.actionToast.matches(".is-hint") && elements.body.classList.contains("is-writing") && isTouchNotebook()) return;
    // An action toast stays while the pointer or keyboard focus is on it.
    if (elements.actionToast.matches(".has-action:is(:hover, :focus-within)")) return scheduleToastHide(1500);
    elements.actionToast.classList.remove("is-visible", "has-action");
    elements.actionToast.replaceChildren();
  }, delay);
}

// `action` adds one button (e.g. 撤销) and keeps the toast up long enough to reach it.
function notify(message, action = null) {
  if (!elements.actionToast) return;
  elements.actionToast.classList.remove("is-hint");
  elements.actionToast.replaceChildren(document.createTextNode(message));
  elements.actionToast.classList.toggle("has-action", Boolean(action));
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = action.label;
    button.addEventListener("click", () => {
      elements.actionToast.classList.remove("is-visible", "has-action");
      action.run();
    }, { once: true });
    elements.actionToast.append(button);
  }
  elements.actionToast.classList.add("is-visible");
  scheduleToastHide(action ? 8000 : 2200);
  // A light tap confirms the person's own action; toasts the app shows by itself stay silent.
  if ("vibrate" in navigator && navigator.userActivation?.isActive) navigator.vibrate(8);
}

function canShowHint() {
  return !hasPendingChanges && elements.saveState?.dataset.state !== "error" &&
    !elements.actionToast?.classList.contains("is-visible") &&
    !elements.rightDock?.classList.contains("is-open") && !$("dialog[open]") &&
    !document.activeElement?.matches?.("input, textarea, [contenteditable]");
}

function bindFileInput(input, handleFile) {
  input.addEventListener("change", () => {
    const file = input.files[0];
    input.value = "";
    if (file) handleFile(file);
  });
}

function appendEmptyState(parent, text, tagName = "li") {
  const empty = document.createElement(tagName);
  empty.className = "empty-state";
  empty.textContent = text;
  parent.append(empty);
}

function showBooks() {
  try {
    const books = [{ id: "", name: "我的手帐" }, ...localBooks()];
    $("#bookChoices").replaceChildren(...books.map(({ id, name }) => {
      const button = document.createElement("button");
      button.textContent = name + (id === bookId ? " · 当前" : "");
      button.disabled = id === bookId;
      button.onclick = () => openBook(id);
      return button;
    }));
    $("#bookDialog").showModal();
  } catch { notify("书架读取失败，请先备份本册"); }
}

function openBook(id) {
  if (hasPendingChanges && !flushState()) {
    $("#bookDialog").close();
    return notify("本册尚未保存，请确认保存成功后再切换");
  }
  location.assign(location.pathname + (id ? "?book=" + id : ""));
}

function bindJournalExtras() {
  for (const trigger of [elements.privacyButton, $("#shadeMobile")]) {
    trigger.onclick = () => $("#privacyShade").showModal();
  }
  $("#bookshelf").onclick = showBooks;
  if (bookId) $("#returnToNotebook span").textContent = localBooks().find((book) => book.id === bookId)?.name || "我的手帐";
  $("#createBook").onsubmit = (event) => {
    event.preventDefault();
    const name = $("#newBookName").value.trim();
    try {
      const books = localBooks();
      if (!name || name === "我的手帐" || books.some((book) => book.name === name)) {
        $("#bookHint").textContent = "请取一个尚未使用的名字";
        return;
      }
      const id = crypto.randomUUID();
      localStorage.setItem(BOOK_LIST_KEY, JSON.stringify([...books, { id, name }]));
      $("#newBookName").value = "";
      openBook(id);
    } catch { $("#bookHint").textContent = "无法创建手帐，请检查本机存储空间"; }
  };
  $("#cutoutFile").onchange = async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    const key = pageHistoryKey();
    try {
      const photo = await compressPhoto(file, true);
      if (key !== pageHistoryKey()) return notify("已换页，请在目标页重新选择照片");
      closeMobilePanel();
      journalStickers.addSticker("photo", undefined, undefined, photo);
    } catch { notify("无法读取照片，请换一张试试"); }
  };
  $("#cutoutTools").onclick = (event) => {
    const op = event.target.closest("button")?.dataset.op;
    const item = currentEntry().stickers.find((sticker) => sticker.id === selectedStickerId);
    if (!op || !item) return;
    if (op === "delete") return journalStickers.deleteSelectedSticker();
    if (op === "done") selectedStickerId = null;
    else {
      if (op === "rotate") item.rotate = (Number(item.rotate || 0) + 15) % 360;
      else {
        const selected = elements.stickerLayer.querySelector(".is-selected");
        item.scale = clamp(Number(selected.style.scale) + Number(op), 0.6, Number(selected.dataset.maxScale));
      }
      persistState();
    }
    journalStickers.renderStickers();
  };
  document.addEventListener("pointerdown", (event) => {
    if (!selectedStickerId || event.target.closest(".placed-sticker,#cutoutTools,#rightDock,dialog,[data-open-mobile-panel]")) return;
    selectedStickerId = null;
    elements.stickerLayer.querySelector(".is-selected")?.classList.remove("is-selected");
    journalStickers.updateStickerTools();
  }, true);
  if (typeof ResizeObserver === "function") new ResizeObserver(() => { if (!dragSticker) journalStickers.renderStickers(); }).observe(elements.stickerLayer);
}

async function installApp() {
  if (!deferredInstallPrompt) {
    // Only Chromium browsers offer an install prompt; elsewhere, say where the browser's own option is.
    const { standalone, isIOS, isSafari } = runtimeContext();
    const message = standalone ? "开页已经安装在这台设备上"
      : isIOS ? "在 Safari 点「分享」，再选「添加到主屏幕」"
      : isSafari ? "在 Safari 菜单「文件」中选「添加到程序坞」"
      : window.isSecureContext ? "可点地址栏右侧的安装图标；如果没有，说明这个浏览器暂不支持安装"
      : "需要通过 HTTPS 或本机地址打开，浏览器才能安装";
    notify(message);
    return;
  }
  deferredInstallPrompt.prompt();
  const result = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  notify(result.outcome === "accepted" ? "已开始安装 OpenPages" : "已取消安装");
}

let dockReturnFocus = null;

// The narrow sidebar and the tools drawer can each cover the writing desk.
// Closing one must not re-enable controls underneath the other.
function syncWorkspaceInert() {
  const dockOpen = elements.rightDock.classList.contains("is-open");
  $(".workspace").inert = dockOpen || elements.body.classList.contains("is-sidebar-open");
  $(".sidebar").inert = dockOpen;
}

function keepPanelFocus(event, panel) {
  const items = $$("button, input, select, textarea, summary, a[href], [tabindex]", panel)
    .filter(node => node.tabIndex >= 0 && !node.matches(":disabled") && !node.closest("[inert]") &&
      node.getClientRects().length && getComputedStyle(node).visibility !== "hidden");
  if (!items.length) return;
  const edge = event.shiftKey ? items[0] : items.at(-1);
  if (document.activeElement === edge || !panel.contains(document.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0]).focus();
  }
}

function openMobilePanel(panel, trigger = document.activeElement) {
  if (!elements.rightDock.classList.contains("is-open")) dockReturnFocus = trigger;
  // Clear stale hints, but keep undo actions and save failures reachable.
  if (elements.saveState?.dataset.state !== "error" && !elements.actionToast?.classList.contains("has-action")) {
    elements.actionToast?.classList.remove("is-visible");
  }
  const panelName = { stickers: "素材", templates: "内页", review: "回看", open: "设置与备份" }[panel] || "手帐工具";
  const panelTitle = $("#dockPanelTitle");
  if (panelTitle) panelTitle.textContent = panelName;
  elements.rightDock.setAttribute("aria-label", panelName);
  if (panel === "review") reviewPanel.renderSearch({ force: true });
  else reviewPanel.releaseReviewIndex();
  elements.dockSections.forEach((section) => {
    const active = section.dataset.panel === panel;
    section.classList.toggle("is-panel-active", active);
    section.setAttribute("aria-hidden", String(!active));
  });
  elements.rightDock.classList.add("is-open");
  elements.rightDock.inert = false;
  elements.rightDock.setAttribute("aria-hidden", "false");
  syncWorkspaceInert();
  elements.rightDock.dataset.mobilePanel = panel;
  elements.body.dataset.dockPanel = panel;
  elements.dockOverlay.hidden = false;
  elements.body.classList.add("has-dock-open");
  elements.rightDock.scrollTop = 0;
  $$('[data-open-mobile-panel]').forEach((button) => {
    button.classList.toggle("is-active", button.dataset.openMobilePanel === panel);
  });
  elements.dockCloseButton.focus({ preventScroll: true });
}

function toggleMobilePanel(panel, trigger) {
  const isSameOpenPanel = elements.rightDock.classList.contains("is-open") && elements.rightDock.dataset.mobilePanel === panel;
  if (isSameOpenPanel) {
    closeMobilePanel();
    return;
  }
  openMobilePanel(panel, trigger);
}

function toggleFocusMode(force) {
  const shouldFocus = typeof force === "boolean" ? force : !elements.body.classList.contains("is-focus-mode");
  elements.body.classList.toggle("is-focus-mode", shouldFocus);
  elements.focusModeButton?.classList.toggle("is-active", shouldFocus);
  elements.focusModeButton?.setAttribute("aria-label", shouldFocus ? "退出专注书写" : "进入专注书写");
  elements.focusModeButton?.setAttribute("title", shouldFocus ? "退出专注书写" : "专注书写");
  if (shouldFocus) closeMobilePanel();
  notify(shouldFocus ? "已进入专注书写" : "已退出专注书写");
}

function closeMobilePanel() {
  reviewPanel.releaseReviewIndex();
  const wasOpen = elements.rightDock.classList.contains("is-open");
  elements.rightDock.classList.remove("is-open");
  elements.rightDock.inert = true;
  elements.rightDock.setAttribute("aria-hidden", "true");
  syncWorkspaceInert();
  elements.body.classList.remove("has-dock-open");
  delete elements.body.dataset.dockPanel;
  elements.dockOverlay.hidden = true;
  $$('[data-open-mobile-panel]').forEach((button) => button.classList.remove("is-active"));
  if (wasOpen && dockReturnFocus?.isConnected) {
    const hidden = dockReturnFocus.getClientRects?.().length === 0;
    (hidden ? $("#sidebarToggle") : dockReturnFocus)?.focus({ preventScroll: true });
  }
}

function defaultMobilePage(mode) {
  return ["bullet", "weekly", "memory", "mood", "monthly", "reading", "travel", "fiveyear"].includes(mode) ? "ink" : "write";
}

function mobilePageForTransition(previousMode, nextMode, currentPage = "write") {
  return previousMode === nextMode ? currentPage : defaultMobilePage(nextMode);
}

function setMobilePage(page) {
  elements.journalSpread.dataset.mobilePage = page;
  elements.body.dataset.inputMode = page;
  elements.mobilePageButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mobilePageTarget === page);
    button.setAttribute("aria-pressed", String(button.dataset.mobilePageTarget === page));
  });
  journalInk.setInkOptionsExpanded(false);
  if (elements.stickerLayer) journalStickers.renderStickers();
}

function isTouchNotebook() {
  return window.matchMedia("(pointer: coarse) and (max-width: 1100px)").matches;
}

// The OS may pan the visual viewport, resize the layout, or do both. Keep the
// caret inside the visible part of this leaf without moving the whole book.
function bindWritingViewport() {
  const editor = elements.journalEditor;
  const page = editor.closest(".paper-page");
  const tray = $(".editor-toolbar");
  const footer = $(".document-footer");
  const viewport = window.visualViewport;
  let frame;
  function reset() {
    elements.body.classList.remove("is-compact-writing", "is-short-writing");
    page.style.removeProperty("--keyboard-overlap");
    tray?.style.removeProperty("--more-room");
  }
  function update() {
    frame = null;
    if (document.activeElement !== editor || !(isTouchNotebook() || usesWideLeaf()) || viewport?.scale > 1.01) return reset();
    const height = viewport?.height ?? window.innerHeight;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + height;
    elements.body.classList.toggle("is-compact-writing", height <= 500 || window.innerHeight - height > 100);
    elements.body.classList.toggle("is-short-writing", height < 260);
    const bounds = page.getBoundingClientRect();
    page.style.setProperty("--keyboard-overlap", Math.max(0, bounds.bottom - bottom) + "px");
    // A selection often stays expanded while opening More. Size its scroll
    // area before the collapsed-caret check so it clears the soft keyboard.
    const trayBottom = tray && getComputedStyle(tray).visibility === "visible" ? tray.getBoundingClientRect().bottom : 0;
    tray?.style.setProperty("--more-room", Math.max(56, bottom - trayBottom - 14) + "px");
    const selection = window.getSelection();
    if (!selection?.isCollapsed || !selection.rangeCount || !editor.contains(selection.anchorNode)) return;
    const range = selection.getRangeAt(0);
    let caret = range.getBoundingClientRect();
    // An empty paragraph with only a line break can have a zero-size range.
    if (!caret.height) caret = range.startContainer.childNodes[range.startOffset]?.getBoundingClientRect?.();
    if (!caret?.height) return;
    const high = Math.max(top, bounds.top, trayBottom) + 8;
    const footerTop = footer?.offsetHeight ? footer.getBoundingClientRect().top : bottom;
    const low = Math.min(bottom, bounds.bottom, footerTop) - 12;
    if (caret.bottom > low) page.scrollTop += caret.bottom - low;
    else if (caret.top < high && high + caret.height <= low) page.scrollTop -= high - caret.top;
  }
  function schedule() {
    if (frame == null && document.activeElement === editor && (isTouchNotebook() || usesWideLeaf())) frame = requestAnimationFrame(update);
  }
  editor.addEventListener("focus", schedule);
  editor.addEventListener("input", schedule);
  document.addEventListener("selectionchange", schedule);
  window.addEventListener("resize", schedule);
  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", schedule);
  editor.addEventListener("blur", () => {
    reset();
    if (elements.actionToast?.matches(".is-visible.is-hint") && isTouchNotebook()) scheduleToastHide(8000);
  });
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  // Apply an update on the next navigation. Forced reloads can interrupt
  // IME composition, ink or pending media writes.
  navigator.serviceWorker.register("./service-worker.js", { updateViaCache: "none" }).catch(() => {});
}

function bindInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    elements.installAppButton?.removeAttribute("disabled");
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    notify("开页已安装");
  });
}

function bindWorkspaceShell() {
  elements.saveNowButton.addEventListener("click", saveNow);
  $("#saveBackupButton").addEventListener("click", exportData);
  // An example is a read-only loose leaf. Never create or replace a real date.
  const guide = $("#guideDialog");
  for (const button of $$("#openSampleButton, #promptSampleButton")) {
    button.addEventListener("click", () => {
      guide.showModal();
      guide.scrollTop = 0;
    });
  }
  $("#guideStickers").addEventListener("click", () => {
    guide.close();
    if (elements.rightDock.classList.contains("is-open")) closeMobilePanel();
    openMobilePanel("stickers", $(".insert-tools [data-open-mobile-panel=stickers]"));
  });
  document.addEventListener("keydown", handleSaveShortcut);
  const toggle = $("#sidebarToggle");
  const scrim = $("#sidebarScrim");
  const compact = window.matchMedia("(max-width: 1100px)");
  const sidebar = $("#notebookSidebar");
  const setSidebarOpen = (open) => {
    const wasInside = sidebar.contains(document.activeElement);
    elements.body.classList.toggle("is-sidebar-open", compact.matches && open);
    elements.body.classList.toggle("is-sidebar-collapsed", !compact.matches && !open);
    scrim.hidden = !compact.matches || !open;
    toggle.setAttribute("aria-expanded", String(open));
    syncWorkspaceInert();
    if (compact.matches && open) $("#returnToNotebook").focus({ preventScroll: true });
    else if (!open && wasInside) toggle.focus({ preventScroll: true });
  };
  toggle.addEventListener("click", () => {
    const open = compact.matches
      ? elements.body.classList.contains("is-sidebar-open")
      : !elements.body.classList.contains("is-sidebar-collapsed");
    setSidebarOpen(!open);
  });
  scrim.addEventListener("click", () => { setSidebarOpen(false); toggle.focus(); });
  compact.addEventListener("change", () => setSidebarOpen(!compact.matches));
  $("#closeBookButton").addEventListener("click", closeNotebook);
  $("#sidebarCloseBookButton").addEventListener("click", () => {
    if (compact.matches) setSidebarOpen(false);
    closeNotebook();
  });
  $("#returnToNotebook").addEventListener("click", () => {
    closeMobilePanel();
    if (compact.matches) setSidebarOpen(false);
  });
  // The panel button stops bubbling. Retire the slide-over before its own
  // handler opens a second panel, or the scrim and keyboard trap stay behind.
  sidebar.addEventListener("click", (event) => {
    if (compact.matches && event.target.closest(".mini-days button, .recent-list button, [data-open-mobile-panel]")) setSidebarOpen(false);
  }, true);
  const details = $$(".page-meta details");
  details.forEach((detail) => detail.addEventListener("toggle", () => {
    if (detail.open) details.forEach((other) => { if (other !== detail) other.open = false; });
  }));
  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest(".save-details")) $("#saveDetails").open = false;
    if (!event.target.closest(".page-meta")) details.forEach((detail) => { detail.open = false; });
    if (!event.target.closest(".pen-options, #inkOptionsToggle")) journalInk.setInkOptionsExpanded(false);
    if (!event.target.closest(".editor-more")) $(".editor-more").open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.target.closest?.("dialog")) return;
    const dockOpen = elements.rightDock.classList.contains("is-open");
    const sideOpen = elements.body.classList.contains("is-sidebar-open");
    if (event.key === "Tab" && (dockOpen || sideOpen)) return keepPanelFocus(event, dockOpen ? elements.rightDock : sidebar);
    if (event.key !== "Escape") return;
    // Escape dismisses only the topmost surface. A search inside focus mode
    // returns to the same writing view, including any open page attachments.
    if (dockOpen) return closeMobilePanel();
    if (sideOpen) {
      setSidebarOpen(false);
      toggle.focus();
      return;
    }
    const disclosure = event.target.closest?.("details[open]") ||
      $(".editor-more[open], #saveDetails[open], .page-meta details[open], #entryContext[open]") ||
      (elements.pageExtras?.open && event.target === document.body ? elements.pageExtras : null);
    if (disclosure) {
      disclosure.open = false;
      disclosure.querySelector("summary")?.focus({ preventScroll: true });
      return;
    }
    if (elements.journalSpread.classList.contains("is-ink-options-open")) {
      journalInk.setInkOptionsExpanded(false);
      return elements.inkOptionsToggle.focus({ preventScroll: true });
    }
    if (elements.body.classList.contains("is-ink-focus")) return journalInk.setInkFocus(false);
    if (elements.body.classList.contains("is-focus-mode")) toggleFocusMode(false);
  });
  setSidebarOpen(!compact.matches);
  elements.rightDock.inert = !elements.rightDock.classList.contains("is-open");
  elements.rightDock.setAttribute("aria-hidden", String(elements.rightDock.inert));
}

// Once a journal has been written in on seven days, the notebook mentions, once per device, that its
// maker can be supported. Never for a new journal, never while writing; the sample page does not count.
const SUPPORT_NUDGE_KEY = "openpages.support.nudged";
const SUPPORT_NUDGE_DAYS = 7;

function suggestSupportOnce() {
  if (!SUPPORT_URL || state.unlockedPacks?.length) return;
  try {
    if (localStorage.getItem(SUPPORT_NUDGE_KEY)) return;
  } catch {
    return;
  }
  const writtenDays = Object.entries(state.entries).filter(([key, entry]) => !entry.sample && hasMeaningfulContent(entry, key)).length;
  if (writtenDays < SUPPORT_NUDGE_DAYS) return;
  journalJobs.delay("support-reminder", 1800, () => {
    // Someone already writing is not interrupted; the note waits for another opening.
    if (!canShowHint() || state.unlockedPacks?.length) return;
    try {
      localStorage.setItem(SUPPORT_NUDGE_KEY, todayKey());
    } catch {
      return;
    }
    notify(`开页陪你写了 ${writtenDays} 天。喜欢的话，可以在爱发电按月支持作者`, {
      label: "支持开页",
      run: () => window.open(SUPPORT_URL, "_blank", "noopener"),
    });
  });
}

function bindShortcuts() {
  window.addEventListener("keydown", (event) => {
    // While the cover is closed, the notebook under it does not take shortcuts.
    if (preparedBook || elements.body.dataset.book !== "open" || event.defaultPrevented ||
        event.isComposing || event.keyCode === 229 || event.target.closest?.("dialog")) return;
    const target = event.target;
    const isEditing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
    const panelOpen = elements.rightDock.classList.contains("is-open") || elements.body.classList.contains("is-sidebar-open");
    if (panelOpen) {
      // WebKit may interpret a plain Backspace outside a text field as Back.
      if (event.key === "Backspace" && !isEditing && !event.metaKey && !event.ctrlKey && !event.altKey) event.preventDefault();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openMobilePanel("review");
      elements.searchInput.focus({ preventScroll: true });
    }
    if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "f") {
      event.preventDefault();
      toggleFocusMode();
    }
    // Date shortcuts only act outside text fields: there, arrows and Option+arrows move the caret.
    const isFormControl = isEditing || target instanceof HTMLSelectElement || target?.closest?.("[role=radiogroup]");
    if (!isFormControl && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      if ((event.key === "Delete" || event.key === "Backspace") && selectedStickerId &&
          !target.closest?.(".sidebar, .document-chrome, .document-footer, details[open]")) {
        event.preventDefault();
        journalStickers.deleteSelectedSticker();
      }
      if (event.key === "ArrowLeft") { event.preventDefault(); shiftDate(-1); }
      if (event.key === "ArrowRight") { event.preventDefault(); shiftDate(1); }
      if (event.key.toLowerCase() === "t") goToToday();
    }
  });
}

function bindPanelControls() {
  elements.focusModeButton.addEventListener("click", () => toggleFocusMode());
  $$("[data-open-mobile-panel]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleMobilePanel(button.dataset.openMobilePanel, button);
    });
  });
  const settingsGroups = $$("[data-panel=\"open\"] > .settings-group", elements.rightDock);
  settingsGroups.forEach((group) => {
    group.addEventListener("toggle", () => {
      if (!group.open) return;
      settingsGroups.forEach((otherGroup) => {
        if (otherGroup !== group) otherGroup.open = false;
      });
      requestAnimationFrame(() => group.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    });
  });
  elements.dockCloseButton?.addEventListener("click", closeMobilePanel);
  elements.mobilePageButtons.forEach((button) => {
    button.addEventListener("click", () => setMobilePage(button.dataset.mobilePageTarget));
  });
  elements.inkOptionsToggle?.addEventListener("click", () => {
    journalInk.setInkOptionsExpanded(!elements.journalSpread.classList.contains("is-ink-options-open"));
  });
  elements.inkFocusButton?.addEventListener("click", () => {
    journalInk.setInkFocus(!elements.body.classList.contains("is-ink-focus"));
  });

  document.addEventListener("click", (event) => {
    const path = event.composedPath();
    // Buttons in a modal act on that dialog, including when they return to the drawer.
    if (event.target.closest("dialog")) return;
    const clickedDock = path.includes(elements.rightDock);
    const clickedTool = Boolean(event.target.closest("[data-open-mobile-panel]"));
    const clickedViewNav = Boolean(event.target.closest("[data-view-target]"));
    if (!clickedDock && !clickedTool && !clickedViewNav) closeMobilePanel();
  });
  elements.dockOverlay.addEventListener("click", closeMobilePanel);
}
