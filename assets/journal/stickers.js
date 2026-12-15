function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

let selectedStickerId = null;
let dragSticker = null;

// Measure the rotated border box, without overwriting the preferred size when
// the notebook temporarily gets shorter (e.g. rotating a phone).
function stickerFootprint(width, height, sticker, paperWidth, paperHeight) {
  const angle = (Number(sticker.rotate) || 0) * Math.PI / 180;
  const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
  const w = width * cos + height * sin, h = width * sin + height * cos;
  const limit = Math.min(1.8, Math.max(1, paperWidth - 12) / w, Math.max(1, paperHeight - 12) / h);
  const scale = Math.min(limit, clamp(Number(sticker.scale) || 1, 0.6, 1.8));
  return { w: w * scale, h: h * scale, scale, limit };
}

// Only taps need automatic placement. Search near the usual insertion point,
// favouring space between items and using least overlap on a crowded page.
function stickerSpot(width, height, box, occupied, preferredY) {
  const minX = box.w / 2 + 6, minY = box.h / 2 + 6;
  const maxX = width - minX, maxY = height - minY;
  // With room for just two columns, leave the other one free for a second photo.
  const twoColumns = width >= box.w * 2 + 22 && width < box.w * 3 + 24;
  const startX = twoColumns ? width / 4 : width / 2;
  const startY = clamp(preferredY, minY, maxY);
  let best;
  function consider(x, y) {
    const left = x - box.w / 2 - 5, top = y - box.h / 2 - 5;
    let overlap = 0, covered = 0;
    for (const rect of occupied) {
      const w = Math.min(rect.right, left + box.w + 10) - Math.max(rect.left, left);
      const h = Math.min(rect.bottom, top + box.h + 10) - Math.max(rect.top, top);
      if (w <= 0 || h <= 0) continue;
      if (rect.control) covered += w * h;
      else overlap += w * h;
    }
    const distance = Math.hypot(startX - x, startY - y);
    if (!best || overlap < best.overlap || (overlap === best.overlap &&
        (covered < best.covered || (covered === best.covered && distance < best.distance)))) {
      best = { x, y, overlap, covered, distance };
    }
  }
  consider(startX, startY);
  if (!best.overlap && !best.covered) return best;
  // Include the edges even when the gutter between two photos is very narrow.
  for (let col = 0; col <= 16; col++) {
    for (let row = 0; row <= 20; row++) {
      consider(minX + (maxX - minX) * col / 16, minY + (maxY - minY) * row / 20);
    }
  }
  return best;
}

function positionSticker(button, sticker, moving = false, automatic = false) {
  const layer = elements.stickerLayer;
  const w = layer.clientWidth, h = layer.clientHeight;
  if (!w || !h) return;
  const both = [".paper-page--left", ".paper-page--right"].every((sel) =>
    elements.journalSpread.querySelector(sel)?.getClientRects().length);
  const box = stickerFootprint(button.offsetWidth, button.offsetHeight, sticker, w, h);
  button.style.scale = String(box.scale);
  button.dataset.maxScale = String(box.limit);
  if (automatic) {
    const origin = layer.getBoundingClientRect();
    const controls = $$(".journal-spread .paper-header, #entryContext, #dailyPrompt, #dailyStampButton, .document-footer .spread-nav, .document-footer .save-controls");
    const occupied = [...layer.children, ...controls]
      .filter(node => node !== button && node.getClientRects().length)
      .map(node => {
        const rect = node.getBoundingClientRect();
        return { control: node.parentElement !== layer, left: rect.left - origin.left, right: rect.right - origin.left,
          top: rect.top - origin.top, bottom: rect.bottom - origin.top };
      });
    if (both) occupied.push({ left: w / 2 - 8, right: w / 2 + 8, top: 0, bottom: h });
    const spot = stickerSpot(w, h, box, occupied, h * 0.58);
    sticker.x = spot.x - button.offsetWidth / 2;
    sticker.y = spot.y - button.offsetHeight / 2;
  }
  const side = both ? (sticker.x + button.offsetWidth / 2 < w / 2 ? "left" : "right")
    : elements.journalSpread.dataset.mobilePage === "ink" ? "right" : "left";
  const width = both ? w / 2 : w;
  if (!sticker.side || !Number.isFinite(sticker.rx) || !Number.isFinite(sticker.ry) || moving) {
    sticker.side = side;
    sticker.rx = clamp((sticker.x + button.offsetWidth / 2 - (both && side === "right" ? width : 0)) / width, 0, 1);
    sticker.ry = clamp((sticker.y + button.offsetHeight / 2) / h, 0, 1);
  }
  if (!both && sticker.side !== side) {
    button.style.display = "none";
    return;
  }
  const padX = (box.w - button.offsetWidth) / 2 + 6;
  const padY = (box.h - button.offsetHeight) / 2 + 6;
  const x = width * sticker.rx + (both && sticker.side === "right" ? width : 0);
  button.style.left = clamp(x - button.offsetWidth / 2, padX, w - button.offsetWidth - padX) + "px";
  button.style.top = clamp(h * sticker.ry - button.offsetHeight / 2, padY, h - button.offsetHeight - padY) + "px";
}

const journalStickers = (() => {
  function updateStickerTools() {
    const tools = $("#cutoutTools"), selected = elements.stickerLayer.querySelector(".is-selected");
    tools.hidden = !selected?.getClientRects().length;
    elements.deleteStickerButton.hidden = tools.hidden;
    elements.stickerLayer.classList.toggle("has-selection", !tools.hidden);
    if (tools.hidden || tools.dataset.item !== selectedStickerId) {
      tools.querySelector('[data-op="move"]').setAttribute("aria-pressed", "false");
      tools.dataset.item = selectedStickerId || "";
    }
    if (tools.hidden) return;
    frameSelectedSticker(selected);
    const scale = Number(selected.style.scale);
    tools.querySelector('[data-op="-0.15"]').disabled = scale <= 0.6001;
    tools.querySelector('[data-op="0.15"]').disabled = scale >= Number(selected.dataset.maxScale) - 0.0001;
    const rect = selected.getBoundingClientRect();
    const page = elements.stickerLayer.getBoundingClientRect();
    // Leave room to see and drag a photo while adjusting it. A low phone in
    // landscape has more space alongside the photo than above it.
    if (page.height < 380 && page.width >= 480) {
      tools.dataset.place = rect.right + 138 < window.innerWidth ? "right" : "left";
      tools.style.top = page.top + 10 + "px";
    } else if (rect.bottom > window.innerHeight - 155 && rect.top - page.top > 78) {
      tools.dataset.place = "above";
      tools.style.top = rect.top - 70 + "px";
    } else {
      delete tools.dataset.place;
      tools.style.top = "";
    }
  }

  // The frame lives on the layer so that the torn edges of tape, the ticket
  // notches and the stamp's own border stay intact when a sticker is selected.
  function frameSelectedSticker(button) {
    const frame = elements.stickerLayer.style;
    const scale = Number(button.style.scale);
    frame.setProperty("--selection-x", button.offsetLeft + button.offsetWidth / 2 + "px");
    frame.setProperty("--selection-y", button.offsetTop + button.offsetHeight / 2 + "px");
    frame.setProperty("--selection-w", button.offsetWidth * scale + 10 + "px");
    frame.setProperty("--selection-h", button.offsetHeight * scale + 10 + "px");
    frame.setProperty("--selection-angle", button.style.getPropertyValue("--rotate"));
  }

  function addSticker(type, x, y, photo = "") {
    const item = packItem(type);
    if (item && !isPackUnlocked(item.pack)) {
      openPackDialog(item.pack);
      return;
    }
    // The drawer makes the entire desk inert. Return to it before showing
    // the handles so a placed sticker can move immediately on every device.
    if (elements.rightDock.classList.contains("is-open") && elements.rightDock.dataset.mobilePanel === "stickers") closeMobilePanel();
    if (activeTool !== "type") setTool("type");
    const preset = item ? { text: item.label, className: `pack-sticker pack-${item.pack}` } : STICKERS[type] || STICKERS["note-butter"];
    const automatic = !Number.isFinite(x) || !Number.isFinite(y);
    const sticker = {
      id: crypto.randomUUID(),
      type: STICKERS[type] || item ? type : "note-butter",
      text: preset.text,
      className: preset.className,
      x: automatic ? 0 : x,
      y: automatic ? 0 : y,
      // Tape goes on nearly straight; paper things are laid down a little askew.
      rotate: Math.round((Math.random() * (item?.pack === "washi" ? 4 : 8) - (item?.pack === "washi" ? 2 : 4)) * 10) / 10,
    };
    if (item?.fields.length) sticker.fields = { date: packDateLabel(state.selectedDate) };
    if (photo) Object.assign(sticker, { type: "photo", className: "photo-cutout", photo, text: "照片" });
    currentEntry().stickers.push(sticker);
    selectedStickerId = sticker.id;
    renderStickers(automatic ? sticker.id : null);
    const placed = elements.stickerLayer.querySelector(`[data-sticker-id="${sticker.id}"]`);
    placed?.classList.add("is-dropping");
    placed?.addEventListener("animationend", () => placed.classList.remove("is-dropping"), { once: true });
    if (item?.fields.length) notify("再点一下这张贴纸，可以改上面的字");
    persistState();
  }

  function renderStickers(autoPlaceId = null) {
    const focused = document.activeElement?.dataset?.stickerId;
    elements.stickerLayer.replaceChildren();
    currentEntry().stickers.forEach((sticker) => {
      const item = packItem(sticker.type);
      const preset = STICKERS[sticker.type] || {};
      const button = document.createElement("button");
      button.type = "button";
      button.className = `placed-sticker ${sticker.className}`;
      button.classList.toggle("is-selected", sticker.id === selectedStickerId);
      button.classList.toggle("is-dragging", Boolean(dragSticker?.moved && dragSticker.id === sticker.id));
      button.dataset.stickerId = sticker.id;
      button.style.setProperty("--rotate", `${sticker.rotate}deg`);
      if (sticker.type === "photo" && /^data:image\/(png|jpeg|webp);base64,/.test(sticker.photo)) {
        const image = new Image();
        image.src = sticker.photo;
        image.alt = "照片";
        image.draggable = false;
        button.append(image);
      } else if (item) {
        // Painted stickers are drawn as images: cheap to move, and their filters never clash.
        button.classList.toggle("is-editable", item.fields.length > 0);
        button.style.width = `${item.w}px`;
        button.style.height = `${item.h}px`;
        button.append(packImage(sticker.type, sticker.fields, item.w, item.h));
        button.setAttribute("aria-label", item.fields.length ? `${item.label}，再点一下可以改字` : item.label);
      } else {
        button.textContent = sticker.text;
        button.setAttribute("aria-label", preset.label || preset.text || "贴纸");
      }
      button.setAttribute("aria-pressed", String(sticker.id === selectedStickerId));
      button.setAttribute("aria-controls", "cutoutTools");
      button.addEventListener("pointerdown", startStickerMove);
      button.addEventListener("click", event => {
        if (!event.detail && selectedStickerId === sticker.id && item?.fields.length) return openStickerEditor(sticker.id);
        selectButton(button);
      });
      elements.stickerLayer.append(button);
      positionSticker(button, sticker, false, sticker.id === autoPlaceId);
      if (focused === sticker.id) button.focus({ preventScroll: true });
    });
    updateStickerTools();
  }

  function startStickerMove(event) {
    const id = event.currentTarget.dataset.stickerId;
    const sticker = currentEntry().stickers.find((candidate) => candidate.id === id);
    if (!sticker) return;
    const wasSelected = selectedStickerId === id;
    selectButton(event.currentTarget);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // The pointer may already be gone (a very quick tap); dragging still follows window events.
    }
    dragSticker = {
      pointerId: event.pointerId,
      id,
      startX: event.clientX,
      startY: event.clientY,
      stickerX: event.currentTarget.offsetLeft,
      stickerY: event.currentTarget.offsetTop,
      button: event.currentTarget,
      wasSelected,
    };
    event.preventDefault();
  }

  function selectButton(target) {
    selectedStickerId = target?.dataset.stickerId || null;
    elements.stickerLayer.querySelectorAll("button").forEach(button => {
      button.classList.toggle("is-selected", button === target);
      button.setAttribute("aria-pressed", String(button === target));
    });
    updateStickerTools();
  }

  function moveSticker(event) {
    if (!dragSticker || event.pointerId !== dragSticker.pointerId) return;
    const sticker = currentEntry().stickers.find((candidate) => candidate.id === dragSticker.id);
    if (!sticker) return;
    if (!dragSticker.moved && Math.hypot(event.clientX - dragSticker.startX, event.clientY - dragSticker.startY) < 3) return;
    dragSticker.moved = true;
    sticker.x = dragSticker.stickerX + event.clientX - dragSticker.startX;
    sticker.y = dragSticker.stickerY + event.clientY - dragSticker.startY;
    positionSticker(dragSticker.button, sticker, true);
    frameSelectedSticker(dragSticker.button);
  }

  function endStickerMove(event) {
    if (!dragSticker || event.pointerId !== dragSticker.pointerId) return;
    const { id, wasSelected, startX, startY, moved } = dragSticker;
    dragSticker = null;
    if (moved) renderStickers();
    // A second tap (not a drag) on a sticker with words opens them for editing.
    const still = Math.hypot(event.clientX - startX, event.clientY - startY) < 4;
    const sticker = currentEntry().stickers.find((candidate) => candidate.id === id);
    if (!moved && event.type === "pointerup" && still && wasSelected && packItem(sticker?.type)?.fields.length) {
      openStickerEditor(id);
      return;
    }
    if (moved) persistState();
  }

  const moves = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

  function adjust(op, step = 6) {
    const item = currentEntry().stickers.find(sticker => sticker.id === selectedStickerId);
    const selected = elements.stickerLayer.querySelector(".is-selected");
    if (!op || !selected || !item) return;
    if (op === "delete") return deleteSelectedSticker();
    if (op === "done") {
      selectButton(null);
      selected.focus({ preventScroll: true });
      return;
    }
    if (op === "move") {
      const toggle = $('#cutoutTools [data-op="move"]');
      toggle.setAttribute("aria-pressed", String(toggle.getAttribute("aria-pressed") !== "true"));
      return;
    }
    if (Object.hasOwn(moves, op)) {
      const [dx, dy] = moves[op];
      item.x = selected.offsetLeft + step * dx;
      item.y = selected.offsetTop + step * dy;
      positionSticker(selected, item, true);
    } else {
      if (op === "rotate") item.rotate = (Number(item.rotate || 0) + 15) % 360;
      else item.scale = clamp(Number(selected.style.scale) + Number(op), 0.6, Number(selected.dataset.maxScale));
      selected.style.setProperty("--rotate", item.rotate + "deg");
      positionSticker(selected, item);
    }
    updateStickerTools();
    persistState();
  }

  function handleKey(event) {
    const tools = $("#cutoutTools");
    const onSticker = event.target.closest?.(".placed-sticker");
    if (!selectedStickerId || tools.hidden) return Boolean(onSticker);
    if (event.ctrlKey || event.metaKey || event.altKey) return true;
    if (event.key === "Tab" && !event.shiftKey && onSticker?.dataset.stickerId === selectedStickerId) {
      event.preventDefault();
      tools.querySelector("button").focus();
    } else if (event.key === "Tab" && event.shiftKey && event.target === tools.querySelector("button")) {
      event.preventDefault();
      elements.stickerLayer.querySelector(".is-selected")?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      adjust("done");
    } else if (Object.hasOwn(moves, event.key) && (onSticker || tools.contains(event.target) || event.target === document.body)) {
      event.preventDefault();
      adjust(event.key, event.shiftKey ? 10 : 1);
    } else if (["Delete", "Backspace"].includes(event.key) &&
        (onSticker || tools.contains(event.target) || event.target === document.body)) {
      event.preventDefault();
      if (!event.repeat) deleteSelectedSticker();
    }
    // An active selection owns arrows even when focus briefly leaves the layer.
    return true;
  }

  function deleteSelectedSticker() {
    const key = pageHistoryKey();
    const index = currentEntry().stickers.findIndex(item => item.id === selectedStickerId);
    if (index < 0) return notify("先点选一枚贴纸");
    const next = copyEntryForChange(currentEntry(), state.selectedDate);
    next.stickers = next.stickers.slice();
    const [deleted] = next.stickers.splice(index, 1);
    if (!commitPageChange({ key: state.selectedDate, next })) return;
    selectedStickerId = null;
    renderStickers();
    notify("已删除贴纸", { label: "撤销", run() {
      if (pageHistoryKey() !== key || currentEntry().stickers.some(item => item.id === deleted.id)) {
        return notify("页面已变化，未重复放入贴纸");
      }
      currentEntry().stickers.splice(index, 0, deleted);
      selectedStickerId = deleted.id;
      renderStickers();
      elements.stickerLayer.querySelector(".is-selected")?.focus({ preventScroll: true });
      persistState();
    } });
    elements.actionToast.querySelector("button")?.focus({ preventScroll: true });
  }

  let editingSticker = null;

  function openStickerEditor(id) {
    const dialog = document.getElementById("stickerEditDialog");
    const sticker = currentEntry().stickers.find((candidate) => candidate.id === id);
    const item = packItem(sticker?.type);
    if (!dialog || !item?.fields.length || typeof dialog.showModal !== "function") return;
    const api = packApi();
    editingSticker = { id, type: sticker.type, values: { ...api.valuesFor(sticker.type, sticker.fields || {}) } };
    document.getElementById("stickerEditTitle").textContent = item.label;
    const fields = document.getElementById("stickerEditFields");
    fields.replaceChildren(...item.fields.map((field) => {
      const label = document.createElement("label");
      label.className = "sticker-editor__field";
      const caption = document.createElement("span");
      caption.textContent = field.label;
      const input = document.createElement("input");
      input.type = "text";
      input.name = field.key;
      input.value = editingSticker.values[field.key] || "";
      input.placeholder = field.key === "date" ? packDateLabel(state.selectedDate) : field.value;
      input.maxLength = field.max * 2;
      input.autocomplete = "off";
      input.addEventListener("input", () => {
        editingSticker.values[field.key] = input.value;
        drawStickerEditPreview();
      });
      label.append(caption, input);
      return label;
    }));
    drawStickerEditPreview();
    dialog.showModal();
  }

  function drawStickerEditPreview() {
    const item = packItem(editingSticker?.type);
    if (!item) return;
    const scale = Math.min(2, 300 / item.w, 200 / item.h);
    document.getElementById("stickerEditPreview").replaceChildren(packImage(editingSticker.type, editingSticker.values, Math.round(item.w * scale), Math.round(item.h * scale)));
  }

  function resetStickerEditor() {
    const item = packItem(editingSticker?.type);
    if (!item) return;
    item.fields.forEach((field) => {
      const value = field.key === "date" ? packDateLabel(state.selectedDate) : field.value;
      editingSticker.values[field.key] = value;
      const input = document.querySelector(`#stickerEditFields input[name="${field.key}"]`);
      if (input) input.value = value;
    });
    drawStickerEditPreview();
  }

  function closeStickerEditor(save) {
    const editing = editingSticker;
    editingSticker = null;
    if (!save || !editing) return;
    const sticker = currentEntry().stickers.find((candidate) => candidate.id === editing.id);
    if (!sticker) return;
    sticker.fields = Object.fromEntries(Object.entries(editing.values).map(([key, value]) => [key, String(value || "").trim()]).filter(([, value]) => value));
    renderStickers();
    persistState();
    notify("贴纸上的字已更新");
  }

  // Both file pickers and editor paste use the same placement and save path.
  async function placePhoto(file) {
    const destination = pageHistoryKey();
    const stickers = currentEntry().stickers;
    const side = elements.journalSpread.dataset.mobilePage;
    let photo;
    try {
      photo = await compressPhoto(file, true);
    } catch {
      return notify("无法读取照片，请换一张试试");
    }
    if (destination !== pageHistoryKey() || currentEntry().stickers !== stickers ||
        side !== elements.journalSpread.dataset.mobilePage || elements.body.dataset.book !== "open") {
      return notify("已换页，请在目标页重新选择照片");
    }
    addSticker("photo", undefined, undefined, photo);
  }

  function bindStickerControls() {
    $("#cutoutTools").onclick = event => adjust(event.target.closest("button")?.dataset.op);
    document.addEventListener("pointerdown", event => {
      if (selectedStickerId && !event.target.closest(".placed-sticker,#cutoutTools,#rightDock,dialog,[data-open-mobile-panel]")) {
        selectButton(null);
      }
    }, true);
    const picker = $("#cutoutFile");
    for (const button of $$("[data-place-photo]")) {
      button.addEventListener("click", () => picker.click());
    }
    bindFileInput(picker, placePhoto);
    elements.journalEditor.addEventListener("paste", event => {
      const clipboard = event.clipboardData;
      if (!clipboard || clipboard.getData("text/plain")) return;
      const files = [...clipboard.files];
      if (!files.some(file => file.type.startsWith("image/"))) return;
      event.preventDefault();
      if (files.length > 1) return notify("请一次粘贴一张照片，或用图文拼贴页批量添加");
      placePhoto(files[0]);
    });
    elements.deleteStickerButton.addEventListener("click", deleteSelectedSticker);
    const transferType = "application/x-openpages-sticker";
    const stickerSamples = $$(".sticker-sample");
    stickerSamples.forEach((sample) => {
      sample.dataset.stickerCategory = sample.classList.contains("tape")
        ? "washi"
        : sample.classList.contains("art-sticker") || sample.classList.contains("botanical")
          ? "art"
          : "paper";
      sample.addEventListener("dragstart", (event) => {
        event.dataTransfer.setData(transferType, sample.dataset.sticker);
      });
      sample.addEventListener("click", () => addSticker(sample.dataset.sticker));
    });
    elements.stickerCategoryTabs?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-sticker-filter]");
      if (!button) return;
      const filter = button.dataset.stickerFilter;
      elements.stickerCategoryTabs.querySelectorAll("[data-sticker-filter]").forEach((candidate) => {
        const active = candidate === button;
        candidate.classList.toggle("is-active", active);
        candidate.setAttribute("aria-pressed", String(active));
      });
      stickerSamples.forEach((sample) => {
        sample.hidden = filter !== "all" && sample.dataset.stickerCategory !== filter;
      });
      elements.stickerPalette.hidden = filter === "packs";
      elements.stickerPalette.classList.toggle("is-filtered", filter !== "all");
      const shelf = document.getElementById("packShelf");
      if (shelf) shelf.hidden = !packApi() || (filter !== "all" && filter !== "packs");
      // Switching from deep in a long list should reveal the first item.
      elements.rightDock.scrollTop = 0;
    });

    // Dragging from the drawer crosses its backdrop. Ignore ordinary text
    // drops so the browser can still move a selected word in the editor.
    for (const target of [elements.dockOverlay, elements.journalSpread]) {
      target.addEventListener("dragover", event => {
        if (event.dataTransfer.types.includes(transferType)) event.preventDefault();
      });
      target.addEventListener("drop", dropSticker);
    }
    function dropSticker(event) {
      const type = event.dataTransfer.getData(transferType);
      if (!Object.hasOwn(STICKERS, type)) return;
      event.preventDefault();
      const rect = elements.journalSpread.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) return;
      addSticker(type, event.clientX - rect.left - 36, event.clientY - rect.top - 18);
    }

    window.addEventListener("pointermove", moveSticker);
    window.addEventListener("pointerup", endStickerMove);
    window.addEventListener("pointercancel", endStickerMove);
  }

  return {
    updateStickerTools, addSticker, renderStickers, deleteSelectedSticker, handleKey,
    resetStickerEditor, closeStickerEditor, bindStickerControls,
  };
})();
