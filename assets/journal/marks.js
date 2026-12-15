// ---- One toolbar, every page ----
// As in Notability: the tool in the bar decides what a touch does, on any page. 键入 types and taps
// as always; 钢笔 and 荧光笔 write over both pages of any day, week or month (on a transparent layer
// per page, so typed text and boxes beneath are untouched); 橡皮 lifts whole strokes. Strokes are
// kept per page side in units of the page's width, so they sit in the same place on phone and desk.
const PEN_SIZES = { 1: 0.0028, 2: 0.0042, 3: 0.0064 };
// Old marks store a 1..3 preset. Keep those widths exactly, and allow the
// settings panel to choose an intermediate value on the 1..12 pen scale.
const PEN_WIDTHS = [2, 4, 6];
function penWidth(size) {
  return PEN_SIZES[PEN_WIDTHS.indexOf(size) + 1] || clamp(size, 1, 12) * 0.00105;
}

const MARKER_WIDTH = 0.026;
const ERASER_RADIUS = 9;
const HIGHLIGHTS = ["#f2d36b", "#f2a7b4", "#9fd0b4", "#9fc3e8"];
let activeTool = "type";
let toolColor = null;
let highlightColor = HIGHLIGHTS[0];
let toolSize = 4;
// Pen kinds, as on a stationer's counter: 钢笔 swells with pressure, 签字笔 runs even, 铅笔 leaves
// graphite grain, 毛笔 thins and thickens the most.
const PEN_KINDS = { fountain: "钢笔", gel: "签字笔", pencil: "铅笔", brush: "毛笔", ballpoint: "圆珠笔", monoline: "针管笔" };
let penKind = "fountain";
let markStroke = null;
let lastMarkSide = "left";
const markHistory = [];
const markFuture = [];

function marksFor(entry, side) {
  if (Array.isArray(entry.marks)) entry.marks = { left: [], right: entry.marks };
  if (!entry.marks || typeof entry.marks !== "object") entry.marks = { left: [], right: [] };
  if (!Array.isArray(entry.marks[side])) entry.marks[side] = [];
  return entry.marks[side];
}

// One operation may affect both leaves. Keep only the lists it changed.
// Finished strokes are immutable and shared with the page, not copied.
function recordMarks(entry, before, after) {
  const step = { key: pageHistoryKey(), mode: entry.mode, before, after };
  markHistory.push(step);
  if (markHistory.length > 80) markHistory.shift();
  forgetPageSteps(markFuture, step.key);
  return step;
}

function setMarksFor(entry, side, list) {
  const before = marksFor(entry, side);
  entry.marks = { ...entry.marks, [side]: list };
  recordMarks(entry, { [side]: before }, { [side]: list });
}

function inkColors() {
  return (INK_PALETTES[state.inkPalette] || INK_PALETTES.stationery).colors.slice(0, 6);
}

function setTool(tool) {
  const next = ["type", "pen", "marker", "eraser"].includes(tool) ? tool : "type";
  if (next !== activeTool) {
    endMark();
    markTools.setOptionsOpen(false);
  }
  activeTool = next;
  elements.body.dataset.tool = activeTool;
  elements.journalSpread.dataset.marking = activeTool === "type" ? "off" : "on";
  const focus = document.activeElement;
  if (activeTool !== "type" && focus?.matches?.("input, textarea, [contenteditable]") && !focus.closest("#toolDock")) {
    focus.blur();
  }
  renderToolDock();
  renderMarks();
}

// The dock stays in .context-tools at every width. Keep each native control
// mounted so dragging the colour picker or changing a nib preserves focus.
const markTools = (() => {
  const tools = {
    type: ["键入", "M5 5.5h10M10 5.5v10M7.5 15.5h5"],
    pen: ["手写笔", "M4.5 15.5l1.2-4 7.6-7.6a1.6 1.6 0 0 1 2.3 2.3l-7.6 7.6Z M11.8 5.4l2.8 2.8"],
    marker: ["荧光笔", "M6 13.5l6.5-8.5 3 2.3-6.5 8.5H6Z M4 17h7"],
    eraser: ["橡皮", "M8 16h8M4.6 12.6l6.8-6.8a1.6 1.6 0 0 1 2.3 0l2 2a1.6 1.6 0 0 1 0 2.3L10 16H7.9a1.6 1.6 0 0 1-1.1-.5Z M8 9.3l3.5 3.5"],
  };
  const steps = {
    undo: ["撤销一笔", "M7.5 6.5L4 10l3.5 3.5M4.5 10h7a4 4 0 0 1 0 8"],
    redo: ["重做一笔", "M12.5 6.5L16 10l-3.5 3.5M15.5 10h-7a4 4 0 0 0 0 8"],
  };
  let dock;
  let ink;
  let options;
  const validColor = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

  function iconButton(label, path, attributes) {
    return `<button type="button" ${attributes} title="${label}" aria-label="${label}"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="${path}"/></svg></button>`;
  }

  function mount(host) {
    dock = document.createElement("div");
    dock.id = "toolDock";
    dock.className = "tool-dock";
    dock.setAttribute("role", "toolbar");
    dock.setAttribute("aria-label", "书写工具");
    const separator = modes => `<span class="tool-dock__sep" aria-hidden="true" data-for="${modes}"></span>`;
    dock.innerHTML = `
      <div class="tool-dock__tools" role="group" aria-label="工具">
        ${Object.entries(tools).map(([id, [label, path]]) => iconButton(label, path, `data-tool="${id}"`)).join("")}
      </div>
      <div class="tool-dock__ink" role="group" aria-label="笔型、颜色和粗细">
        <span class="tool-pens" data-for="pen" role="group" aria-label="笔型">
          ${Object.entries(PEN_KINDS).map(([id, name]) => `<button type="button" class="tool-pen" data-pen-kind="${id}" title="${name}" aria-label="${name}">${penIcon(id)}</button>`).join("")}
        </span>
        ${separator("pen")}
        <span class="tool-group tool-colors" data-for="pen marker" role="group" aria-label="颜色">
          ${'<button type="button" class="tool-swatch" data-tool-color></button>'.repeat(6)}
          <label class="tool-swatch tool-swatch--custom" title="自定义颜色"><input type="color" data-custom-color aria-label="自定义颜色"></label>
        </span>
        ${separator("pen marker")}
        <span class="tool-group tool-sizes" data-for="pen" role="group" aria-label="粗细">
          ${["细", "中", "粗"].map((name, i) => `<button type="button" class="tool-size" data-tool-size="${i + 1}" title="${name}" aria-label="${name}"><i style="--dot:${4 + i * 2}px"></i></button>`).join("")}
        </span>
        ${separator("pen")}
        <span class="tool-hint" data-for="eraser" id="eraserHint">整笔擦除 · 仅限起笔页</span>
        ${separator("eraser")}
        <button type="button" class="tool-kind" data-for="eraser" data-clear-page aria-haspopup="dialog" aria-describedby="eraserHint">清除手写…</button>
      </div>
      <div class="tool-steps" role="group" aria-label="笔迹历史">
        ${Object.entries(steps).map(([id, [label, path]]) => iconButton(label, path, `class="tool-step" data-tool-${id}`)).join("")}
      </div>`;
    ink = dock.querySelector(".tool-dock__ink");
    dock.addEventListener("click", onClick);
    dock.addEventListener("keydown", onArrow);
    dock.addEventListener("input", ({ target }) => {
      if (target.matches("[data-custom-color]")) selectColor(target.value);
    });
    dock.querySelector('[data-tool="eraser"]').setAttribute("aria-describedby", "eraserHint");
    host.prepend(dock);
  }

  function onClick(event) {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    const action = button.dataset;
    if (action.tool) return setTool(action.tool);
    if (action.toolColor) return selectColor(action.toolColor);
    if ("clearPage" in action) return requestMarkClear();
    if ("toolUndo" in action) return undoMark();
    if ("toolRedo" in action) return redoMark();
    if (action.penKind) choosePen(action.penKind, toolSize);
    if (action.toolSize) choosePen(penKind, PEN_WIDTHS[Number(action.toolSize) - 1]);
  }

  // The app also uses arrows to turn pages. Keep focus within the button
  // group when navigating the toolbar, leaving the native picker alone.
  function onArrow(event) {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.isComposing) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    if (!event.target.matches("button")) return;
    const group = event.target.closest('[role="group"]');
    const buttons = [...group.querySelectorAll("button:enabled")].filter(button => !button.closest("[hidden]"));
    const i = buttons.indexOf(event.target);
    if (i < 0) return;
    event.preventDefault();
    buttons[(i + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length].focus();
  }

  function pressed(button, selected) {
    const value = String(selected);
    if (button.getAttribute("aria-pressed") !== value) button.setAttribute("aria-pressed", value);
  }

  function syncSteps() {
    if (!dock) return;
    const undo = dock.querySelector("[data-tool-undo]");
    const redo = dock.querySelector("[data-tool-redo]");
    const focused = document.activeElement;
    const key = pageHistoryKey();
    undo.disabled = lastPageStep(markHistory, key) < 0;
    redo.disabled = lastPageStep(markFuture, key) < 0;
    if ((focused === undo || focused === redo) && focused.disabled) {
      const fallback = !undo.disabled ? undo : !redo.disabled ? redo : dock.querySelector('button[data-tool][aria-pressed="true"]');
      fallback.focus({ preventScroll: true });
    }
  }

  function choosePen(kind, size) {
    state.inkBrush = penKind = kind;
    state.inkSize = toolSize = size;
    syncPen();
    scheduleStateWrite();
  }

  function selectColor(color) {
    if (activeTool === "marker") highlightColor = color;
    else {
      state.inkColor = toolColor = color;
      scheduleStateWrite();
    }
    syncColors();
    updatePenCursor();
  }

  function syncColors() {
    const colors = activeTool === "marker" ? HIGHLIGHTS : inkColors();
    const current = activeTool === "marker" ? highlightColor : toolColor;
    ink.style.setProperty("--tool-ink", current);
    ink.querySelectorAll("[data-tool-color]").forEach((button, i) => {
      const color = colors[i];
      button.hidden = !color;
      if (!color) return;
      if (button.dataset.toolColor !== color) {
        button.dataset.toolColor = color;
        button.style.setProperty("--swatch", color);
        button.title = `颜色 ${color}`;
        button.setAttribute("aria-label", button.title);
      }
      pressed(button, color === current);
    });
    const picker = ink.querySelector("[data-custom-color]");
    if (picker.value !== current) picker.value = current;
    picker.parentElement.style.setProperty("--swatch", current);
    pressed(picker.parentElement, !colors.includes(current));
    if (options && activeTool === "pen") {
      if (options.color.value !== current) options.color.value = current;
      for (const button of elements.penOptions.querySelectorAll("[data-color]")) pressed(button, button.dataset.color === current);
    }
  }

  function syncPen() {
    ink.querySelectorAll("[data-pen-kind]").forEach(button => pressed(button, button.dataset.penKind === penKind));
    ink.querySelectorAll("[data-tool-size]").forEach(button => pressed(button, PEN_WIDTHS[Number(button.dataset.toolSize) - 1] === toolSize));
    if (options) {
      options.brush.value = penKind;
      options.width.value = String(toolSize);
      options.widthLabel.value = String(toolSize);
    }
    updatePenCursor();
  }

  function render() {
    if (!dock) {
      const host = document.querySelector(".context-tools");
      if (!host) return;
      mount(host);
    }
    toolColor ??= inkColors()[0];
    dock.querySelectorAll("[data-tool]").forEach(button => pressed(button, button.dataset.tool === activeTool));
    ink.hidden = activeTool === "type";
    ink.querySelectorAll("[data-for]").forEach(item => {
      item.hidden = !item.dataset.for.split(" ").includes(activeTool);
    });
    syncColors();
    syncPen();
    syncSteps();
  }

  function setOptionsOpen(open) {
    if (!elements.penOptions || elements.penOptions.hidden === !open) return;
    if (open && options) {
      options.clear.hidden = !canClearLegacy(currentEntry());
      renderSwatches(options.palette, inkColors());
      renderSwatches(options.saved, savedColors());
    }
    elements.penOptions.hidden = !open;
    elements.inkOptionsToggle.setAttribute("aria-expanded", String(open));
  }

  function syncPalette() {
    toolColor = validColor(state.inkColor) ? state.inkColor.toLowerCase() : inkColors()[0];
    toolSize = clamp(Math.round(Number(state.inkSize) || 4), 1, 12);
    penKind = Object.hasOwn(PEN_KINDS, state.inkBrush) ? state.inkBrush : "fountain";
    if (dock) {
      syncColors();
      syncPen();
    }
  }

  function savedColors() {
    return [...new Set(state.customInkColors.filter(validColor).map(color => color.toLowerCase()))];
  }

  function renderSwatches(container, colors) {
    const swatches = colors.map(color => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tool-swatch";
      button.dataset.color = color;
      button.title = (container === options.saved ? "自选色 " : "套色 ") + color;
      button.setAttribute("aria-label", button.title);
      button.style.setProperty("--swatch", color);
      pressed(button, color === toolColor);
      return button;
    });
    container.replaceChildren(...swatches);
  }

  function bindOptions() {
    const find = id => elements.penOptions.querySelector("#" + id);
    options = {
      brush: find("inkBrushPicker"), width: find("inkSizeRange"), widthLabel: find("inkSizeValue"),
      color: find("customInkColor"), saved: find("savedInkColors"), palette: find("inkColorPalette"),
      clear: find("clearInkButton"),
    };
    for (const [id, name] of Object.entries(PEN_KINDS)) options.brush.add(new Option(name, id));
    options.brush.addEventListener("change", () => choosePen(options.brush.value, toolSize));
    options.width.addEventListener("input", () => choosePen(penKind, Number(options.width.value)));
    options.color.addEventListener("input", () => selectColor(options.color.value));
    elements.penOptions.addEventListener("click", event => {
      const color = event.target.closest("button")?.dataset.color;
      if (color) selectColor(color);
    });
    find("addInkColorButton").addEventListener("click", () => {
      const color = options.color.value;
      if (savedColors().includes(color)) return notify("这个颜色已在色板中");
      state.customInkColors.push(color);
      selectColor(color);
      renderSwatches(options.saved, savedColors());
      notify("已加入自选色");
    });
    options.clear.addEventListener("click", () => {
      setOptionsOpen(false);
      clearLegacyInk();
      elements.inkOptionsToggle.focus({ preventScroll: true });
    });
    elements.inkOptionsToggle.addEventListener("click", () => setOptionsOpen(elements.penOptions.hidden));
    elements.inkFocusButton.addEventListener("click", () => {
      setOptionsOpen(false);
      toggleFocusMode(true);
      elements.focusModeButton.focus({ preventScroll: true });
    });
    elements.inkSmoothingRange.addEventListener("input", event => {
      state.inkSmoothing = Number(event.target.value);
      scheduleStateWrite();
    });
    elements.inkPaletteSelect.addEventListener("change", event => {
      state.inkPalette = event.target.value;
      selectColor(inkColors()[0]);
      renderSwatches(options.palette, inkColors());
    });
  }

  return { render, syncSteps, syncPalette, bindOptions, setOptionsOpen };
})();

function renderToolDock() {
  markTools.render();
}

// A small drawing of each pen, standing in the tray, its tip in the current ink.
function penIcon(kind) {
  const ink = "var(--tool-ink, #2f3330)";
  const body = "#f4f2ec";
  const edge = "rgba(0,0,0,0.18)";
  const shapes = {
    fountain: `<rect x="5.5" y="17" width="11" height="27" rx="2.5" fill="${body}" stroke="${edge}" stroke-width="0.6"/><rect x="5.5" y="17" width="11" height="4" fill="${ink}"/><path d="M6.5 17 L11 3 L15.5 17 Z" fill="#c9ccd2" stroke="${edge}" stroke-width="0.5"/><path d="M11 6 V14" stroke="#8b9097" stroke-width="0.7"/><circle cx="11" cy="4.2" r="1.1" fill="${ink}"/>`,
    gel: `<rect x="6.5" y="15" width="9" height="29" rx="2" fill="${body}" stroke="${edge}" stroke-width="0.6"/><rect x="6.5" y="22" width="9" height="5" fill="${ink}" opacity="0.85"/><path d="M7.5 15 L10 7 H12 L14.5 15 Z" fill="#d8dadf" stroke="${edge}" stroke-width="0.5"/><rect x="10.2" y="3.5" width="1.6" height="4" rx="0.8" fill="${ink}"/>`,
    ballpoint: `<rect x="6" y="16" width="10" height="28" rx="3" fill="${ink}"/><path d="M6 17L10 6H12L16 17Z" fill="#bcc4cb"/><circle cx="11" cy="5" r="1.5" fill="${ink}"/><rect x="6" y="21" width="10" height="3" fill="#bbc7c5"/>`,
    monoline: `<rect x="6" y="13" width="10" height="31" rx="1" fill="#505356"/><rect x="8" y="9" width="6" height="5" fill="#bec7cc"/><path d="M11 4V10" stroke="${ink}" stroke-width="2"/><rect x="6" y="17" width="10" height="6" fill="${ink}"/>`,
    pencil: `<rect x="5.5" y="16" width="11" height="28" fill="${ink}" opacity="0.9"/><path d="M5.5 16 L11 4 L16.5 16 Z" fill="#e9cfa4" stroke="${edge}" stroke-width="0.5"/><path d="M9.2 8 L11 4 L12.8 8 Z" fill="#3a3a3c"/><path d="M9.2 16 V44 M12.8 16 V44" stroke="rgba(255,255,255,0.25)" stroke-width="0.6"/>`,
    brush: `<rect x="7" y="20" width="8" height="24" rx="2" fill="#b98a5a" stroke="${edge}" stroke-width="0.5"/><rect x="6.5" y="14" width="9" height="7" rx="1" fill="#c9ccd2" stroke="${edge}" stroke-width="0.5"/><path d="M7 14 C7 8 9.5 4.5 11 2.5 C12.5 4.5 15 8 15 14 Z" fill="${ink}"/>`,
  };
  return `<svg viewBox="0 0 22 44" aria-hidden="true">${shapes[kind] || shapes.fountain}</svg>`;
}

function canClearLegacy(entry) {
  return Boolean((entry.strokes?.length || entry.ink) && elements.inkCanvas?.getClientRects().length);
}

function legacyLayer(entry) {
  return { ink: entry.ink, strokes: entry.strokes };
}

function clearLegacyInk() {
  endMark();
  const entry = currentEntry();
  if (!canClearLegacy(entry)) return;
  finishClear(entry, { legacy: legacyLayer(entry) }, { legacy: { ink: "", strokes: [] } }, "已清空旧版画布");
}

function markClearTarget() {
  const entry = currentEntry();
  return { entry, key: pageHistoryKey(), mode: entry.mode, left: marksFor(entry, "left"), right: marksFor(entry, "right") };
}

function requestMarkClear() {
  endMark();
  const target = markClearTarget();
  const left = target.left.length, right = target.right.length;
  if (!left && !right) return notify("这两页还没有手写");
  const visible = side => document.querySelector(".paper-page--" + side)?.getClientRects().length;
  const active = visible(lastMarkSide) ? lastMarkSide : visible("left") ? "left" : "right";
  const choices = [
    ["left", "仅左页", left],
    ["right", "仅右页", right],
    ["both", "两页共", left + right],
  ];
  const dialog = document.createElement("dialog");
  dialog.className = "ink-clear";
  dialog.setAttribute("aria-labelledby", "inkClearTitle");
  dialog.setAttribute("aria-describedby", "inkClearNote");
  dialog.innerHTML = `
    <form method="dialog">
      <h2 id="inkClearTitle">清除哪些手写？</h2>
      <p id="inkClearNote">只清除所选页的手写和荧光标记。可从「本页历史」恢复清除前的整组内容。</p>
      <fieldset aria-label="清除范围">
        ${choices.map(([side, label, count]) => `
          <label>
            <input type="radio" name="scope" value="${side}" ${side === active && count ? "checked" : ""}
              ${!count || (side === "both" && (!left || !right)) ? "disabled" : ""}>
            ${label}<span>${count} 笔</span>
          </label>`).join("")}
      </fieldset>
      <div><button type="button" autofocus>取消</button><button type="submit">清除手写</button></div>
    </form>`;
  const form = dialog.querySelector("form");
  const confirm = form.querySelector('[type="submit"]');
  const update = () => {
    const scope = form.elements.scope.value;
    confirm.disabled = !scope;
    confirm.textContent = scope ? "清除" + ({ left: "左页", right: "右页", both: "两页" })[scope] + "手写" : "请选择范围";
  };
  update();
  form.addEventListener("change", update);
  form.querySelector('[type="button"]').addEventListener("click", () => dialog.close());
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (!dialog.open || confirm.disabled) return;
    dialog.close();
    clearPageMarks(target, form.elements.scope.value);
  });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
}

function clearPageMarks(target, scope) {
  // Page turns, another window, or a second submit must not retarget a clear.
  const entry = currentEntry();
  const sides = scope === "both" ? ["left", "right"] : [scope];
  if (markStroke || target.entry !== entry || target.key !== pageHistoryKey() || target.mode !== entry.mode ||
      sides.some(side => !["left", "right"].includes(side) || !target[side].length || marksFor(entry, side) !== target[side])) {
    return notify("页面已有变化，未清除手写");
  }
  const before = {}, after = {};
  for (const side of sides) {
    before[side] = target[side];
    after[side] = [];
  }
  const label = { left: "左页", right: "右页", both: "两页" }[scope];
  finishClear(entry, before, after, `已清除${label}手写`);
}

function finishClear(entry, before, after, message) {
  // Stage the pre-clear version and the cleared page in one durable write.
  // A rejected write must leave both the drawing and the undo stack alone.
  syncEntryFromForm();
  const key = state.selectedDate;
  const next = copyEntryForChange(entry, key);
  addEntryVersion(next, versionData(next), "manual");
  if (after.legacy) Object.assign(next, after.legacy);
  else next.marks = { ...next.marks, ...after };
  if (!commitPageChange({ key, next })) return;
  const cleared = recordMarks(entry, before, after);
  if (after.legacy) journalInk.restoreInk();
  else renderMarks();
  renderPageHistory();
  markTools.syncSteps();
  notify(message, {
    label: "撤销",
    run() {
      // The toast may remain visible after more drawing, a restore or a turn.
      if (!markStroke && markHistory[lastPageStep(markHistory)] === cleared) undoMark();
      else notify("页面已有变化，已保留当前笔迹");
    },
  });
}

// The cursor over the page shows the nib: a dot of the ink's colour and width (a soft bar for the
// highlighter, a ring for the eraser).
function updatePenCursor() {
  const spread = elements.journalSpread;
  if (!spread) return;
  if (activeTool === "type") {
    spread.style.removeProperty("--pen-cursor");
    return;
  }
  const width = spread.querySelector(":scope > .paper-page")?.clientWidth || 560;
  const color = activeTool === "marker" ? highlightColor : toolColor || "#2f3330";
  const nib = activeTool === "eraser" ? ERASER_RADIUS * 2 : activeTool === "marker" ? Math.round(MARKER_WIDTH * width) : Math.max(3, Math.round(penWidth(toolSize) * width * 1.4));
  const box = Math.max(20, nib + 8);
  const c = box / 2;
  const shape = activeTool === "eraser"
    ? `<circle cx="${c}" cy="${c}" r="${nib / 2}" fill="rgba(255,255,255,0.6)" stroke="#5d645e" stroke-width="1.2"/>`
    : activeTool === "marker"
      ? `<rect x="${c - 2}" y="${c - nib / 2}" width="4" height="${nib}" rx="1" fill="${color}" fill-opacity="0.6" stroke="rgba(0,0,0,0.25)"/>`
      : `<circle cx="${c}" cy="${c}" r="${nib / 2}" fill="${color}" stroke="#fff" stroke-width="1"/>`;
  const svgCursor = `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}">${shape}</svg>`;
  spread.style.setProperty("--pen-cursor", `url("data:image/svg+xml,${encodeURIComponent(svgCursor)}") ${c} ${c}, crosshair`);
}

function lastPageStep(stack, key = pageHistoryKey(), mode = currentEntry().mode) {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i].key === key && stack[i].mode === mode) return i;
  }
  return -1;
}

function forgetPageSteps(stack, key = pageHistoryKey()) {
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].key === key) stack.splice(i, 1);
}

function transferMark(from, to) {
  endMark();
  const index = lastPageStep(from);
  if (index < 0) return;
  const step = from[index];
  const entry = currentEntry();
  // Coming back to a spread clones its strokes. Compare once on an explicit
  // undo if the references changed, so another window's drawing survives.
  for (const [side, expected] of Object.entries(step.after)) {
    const actual = side === "legacy" ? legacyLayer(entry) : marksFor(entry, side);
    if (actual !== expected && JSON.stringify(actual) !== JSON.stringify(expected)) {
      forgetPageSteps(markHistory, step.key);
      forgetPageSteps(markFuture, step.key);
      markTools.syncSteps();
      return notify("这页的手写已更新，已保留当前笔迹");
    }
  }
  from.splice(index, 1);
  to.push({ ...step, before: step.after, after: step.before });
  if (step.before.legacy) {
    Object.assign(entry, step.before.legacy);
    journalInk.restoreInk();
  } else {
    entry.marks = { ...entry.marks, ...step.before };
    renderMarks();
  }
  persistState();
  markTools.syncSteps();
}

function undoMark() { transferMark(markHistory, markFuture); }
function redoMark() { transferMark(markFuture, markHistory); }

function ensureMarkLayer(page, side) {
  let canvas = page.querySelector(":scope > canvas.mark-layer");
  if (canvas) return canvas;
  canvas = document.createElement("canvas");
  canvas.className = "mark-layer";
  canvas.dataset.side = side;
  canvas.setAttribute("aria-label", "页面书写层");
  page.prepend(canvas);
  canvas.addEventListener("pointerdown", startMark);
  canvas.addEventListener("pointermove", moveMark);
  canvas.addEventListener("pointerup", endMark);
  canvas.addEventListener("pointercancel", endMark);
  canvas.addEventListener("lostpointercapture", endMark);
  if (typeof ResizeObserver === "function") new ResizeObserver(() => journalJobs.frame("page-marks", renderMarks)).observe(page);
  return canvas;
}

function markPoint(event, canvas, rect = canvas.getBoundingClientRect()) {
  const width = rect.width || 1;
  const pressure = event.pointerType === "pen" && event.pressure ? event.pressure : 0.5;
  const unit = (position, limit) => Math.round((clamp(position, 0, limit) / width) * 10000) / 10000;
  return [unit(event.clientX - rect.left, width), unit(event.clientY - rect.top, rect.height), Math.round(pressure * 100) / 100];
}

// Coordinates remain in page-width units. Keep each writing surface's aspect ratio
// so that a shorter viewport can fit the ink uniformly, without rewriting any points.
// Older pages have no aspect metadata: fit their strokes together only if necessary.
const markBoundsCache = new WeakMap();
function markBounds(stroke) {
  if (!markBoundsCache.has(stroke)) {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = 0, pressure = 1;
    for (const [x, y, p = 0.5] of stroke.p) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      pressure = Math.max(pressure, p);
    }
    // The brush at maximum pressure is the widest nib. Keep a generous
    // envelope here; the exact stroke geometry is only built on contact.
    const padding = Math.max(MARKER_WIDTH / 2, penWidth(12) * 1.25 * pressure);
    markBoundsCache.set(stroke, { left, right, top, bottom, padding });
  }
  return markBoundsCache.get(stroke);
}

function markFrame(marks, width, visibleHeight, height) {
  const view = visibleHeight / width;
  const full = height / width;
  // Use one transform per writing surface. Multiple lines below the fold must
  // stay apart when a long, scrolled paper is displayed on a shorter sheet.
  const depths = new Map();
  for (const stroke of marks) {
    if (!Array.isArray(stroke?.p)) continue;
    depths.set(stroke.aspect, Math.max(depths.get(stroke.aspect) || 0, markBounds(stroke).bottom));
  }
  return { view, full, depths };
}

function markScale(stroke, frame) {
  const depth = frame.depths.get(stroke.aspect) || 0;
  const aspect = Number.isFinite(stroke.aspect) && stroke.aspect > 0 ? stroke.aspect : depth + 0.015;
  const fit = Math.min(1, frame.view / aspect);
  return depth * fit > frame.full + 0.0001 ? frame.full / (depth + 0.015) : fit;
}

function startMark(event) {
  if (activeTool === "type" || markStroke || event.button > 0) return;
  if (elements.stylusOnlyToggle?.checked && event.pointerType === "touch") return;
  event.preventDefault();
  const canvas = event.currentTarget;
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch {
    // The pointer has gone; the stroke still collects what arrives.
  }
  lastMarkSide = canvas.dataset.side;
  const source = { pointer: event.pointerId, key: pageHistoryKey(), mode: currentEntry().mode, side: canvas.dataset.side };
  if (activeTool === "eraser") {
    markStroke = { ...source, erase: true, removed: 0, before: marksFor(currentEntry(), source.side) };
    eraseAt(event, canvas);
    return;
  }
  const page = canvas.parentElement;
  const aspect = page.clientHeight / Math.max(1, page.clientWidth);
  markStroke = {
    ...source, aspect, t: activeTool,
    c: activeTool === "marker" ? highlightColor : toolColor,
    s: PEN_WIDTHS.indexOf(toolSize) + 1, p: [markPoint(event, canvas)],
  };
  if (!markStroke.s) markStroke.w = toolSize;
  // Capture smoothing per stroke. Replaying older journals always uses two passes.
  if (activeTool === "pen") {
    markStroke.b = penKind;
    markStroke.smoothing = Number(elements.inkSmoothingRange?.value ?? 30);
  }
}

// A swipe is a capsule in paper pixels, including the distance between events.
// Test the painted outlines, never the raw samples that smoothing moved away.
function nearSegment([x, y], [ax, ay], [bx, by], radius) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return (x - ax - dx * t) ** 2 + (y - ay - dy * t) ** 2 <= radius ** 2;
}

function turn([ax, ay], [bx, by], [x, y]) {
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
}

function sweepsPolygon(a, b, polygon) {
  let winding = 0;
  let prev = polygon.at(-1);
  for (const p of polygon) {
    const side = turn(prev, p, a);
    if (prev[1] <= a[1] && p[1] > a[1] && side > 0) winding++;
    if (prev[1] > a[1] && p[1] <= a[1] && side < 0) winding--;
    if ((side * turn(prev, p, b) < 0 && turn(a, b, prev) * turn(a, b, p) < 0)
      || nearSegment(p, a, b, ERASER_RADIUS)
      || nearSegment(a, prev, p, ERASER_RADIUS)
      || nearSegment(b, prev, p, ERASER_RADIUS)) return true;
    prev = p;
  }
  return winding !== 0;
}

// Only the hit test flattens curves. Subdivide until the control point is
// within a quarter pixel of the chord, including curves that double back.
function flattenCurve(polygon, control, end, depth = 0) {
  const start = polygon.at(-1);
  if (depth >= 9 || nearSegment(control, start, end, 0.25)) {
    polygon.push(end);
    return;
  }
  const a = midpoint(start, control), b = midpoint(control, end);
  flattenCurve(polygon, a, midpoint(a, b), depth + 1);
  flattenCurve(polygon, b, end, depth + 1);
}

function markerShapes(points, radius, polygons, dots) {
  // The highlighter has flat ends and round joins, not round end caps.
  let prev = points[0];
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const length = Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    if (!length) continue;
    const dx = radius * (p[1] - prev[1]) / length;
    const dy = radius * (prev[0] - p[0]) / length;
    const edge = (q, sign) => [q[0] + sign * dx, q[1] + sign * dy];
    if (polygons.length) dots.push([prev, radius]);
    polygons.push([edge(prev, 1), edge(p, 1), edge(p, -1), edge(prev, -1)]);
    prev = p;
  }
}

const markTargets = new WeakMap();
function markTarget(stroke, width) {
  // Only finished, immutable strokes enter the cache. Resizing invalidates it.
  const cached = markTargets.get(stroke);
  if (cached?.width === width) return cached;
  const polygons = [], dots = [];
  traceMark(stroke, width, {
    marker: (points, size) => markerShapes(points, size / 2, polygons, dots),
    dot: (p, radius) => dots.push([p, radius]),
    outline(points) {
      const polygon = [points[0]];
      eachOutlineCurve(points, (control, end) => flattenCurve(polygon, control, end));
      polygons.push(polygon);
    },
  });
  const target = {
    width,
    swept(a, b) {
      return dots.some(([p, radius]) => nearSegment(p, a, b, radius + ERASER_RADIUS))
        || polygons.some(polygon => sweepsPolygon(a, b, polygon));
    },
  };
  markTargets.set(stroke, target);
  return target;
}

function eraseAt(event, canvas) {
  const entry = currentEntry();
  const side = canvas.dataset.side;
  if (markStroke.key && (markStroke.key !== pageHistoryKey() || markStroke.mode !== entry.mode || side !== markStroke.side)) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const list = marksFor(entry, side);
  const page = canvas.parentElement;
  const width = page.clientWidth;
  const frame = markFrame(markStroke.before || list, width, page.clientHeight, canvas.clientHeight);
  // Do not clamp a captured pointer to the page edge: a trip through the
  // gutter must not erase ink along the binding or on the other leaf.
  const samples = [...(event.getCoalescedEvents?.() || [])];
  const last = samples.at(-1);
  if (!last || last.clientX !== event.clientX || last.clientY !== event.clientY) samples.push(event);
  const path = samples.map(p => [(p.clientX - rect.left) * width / rect.width,
    (p.clientY - rect.top) * canvas.clientHeight / rect.height]);
  if (markStroke.last && markStroke.width === width) path.unshift(markStroke.last);
  markStroke.last = path.at(-1);
  markStroke.width = width;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const [x, y] of path) {
    x1 = Math.min(x1, x);
    y1 = Math.min(y1, y);
    x2 = Math.max(x2, x);
    y2 = Math.max(y2, y);
  }
  const kept = list.filter((stroke) => {
    if (!Array.isArray(stroke?.p) || !stroke.p.length) return true;
    const size = width * markScale(stroke, frame);
    const offset = (width - size) / 2;
    const bounds = markBounds(stroke);
    const margin = ERASER_RADIUS + size * bounds.padding + 1;
    if (x2 < offset + size * bounds.left - margin || x1 > offset + size * bounds.right + margin
      || y2 < size * bounds.top - margin || y1 > size * bounds.bottom + margin) return true;
    const target = markTarget(stroke, size);
    let prev = [path[0][0] - offset, path[0][1]];
    for (let i = path.length === 1 ? 0 : 1; i < path.length; i++) {
      const point = [path[i][0] - offset, path[i][1]];
      if (target.swept(prev, point)) return false;
      prev = point;
    }
    return true;
  });
  if (kept.length !== list.length) {
    entry.marks = { ...entry.marks, [side]: kept };
    markStroke.removed += list.length - kept.length;
    journalJobs.frame("live-mark", () => renderMarks(null, side));
  }
}

function moveMark(event) {
  if (!markStroke || event.pointerId !== markStroke.pointer) return;
  if (markStroke.erase) {
    eraseAt(event, event.currentTarget);
    return;
  }
  const events = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [event];
  const rect = event.currentTarget.getBoundingClientRect();
  for (const sample of events.length ? events : [event]) {
    markStroke.p.push(markPoint(sample, event.currentTarget, rect));
  }
  journalJobs.frame("live-mark", () => renderMarks(markStroke));
}

function endMark(event) {
  if (!markStroke || (event && event.pointerId !== markStroke.pointer)) return;
  if (markStroke.erase && event?.type === "pointerup") eraseAt(event, event.currentTarget);
  journalJobs.cancel("live-mark");
  const finished = markStroke;
  markStroke = null;
  const { key, mode, side, pointer, ...stroke } = finished;
  const entry = currentEntry();
  if (key !== pageHistoryKey() || mode !== entry.mode) return renderMarks();
  if (finished.erase) {
    if (!finished.removed) return;
    recordMarks(entry, { [side]: finished.before }, { [side]: marksFor(entry, side) });
  } else {
    setMarksFor(entry, side, [...marksFor(entry, side), stroke]);
  }
  persistState();
  renderMarks(null, side);
  markTools.syncSteps();
}

function drawMark(ctx, stroke, width) {
  if (!Array.isArray(stroke?.p) || !stroke.p.length) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.c;
  ctx.fillStyle = stroke.c;
  traceMark(stroke, width, {
    marker(points, size) {
      ctx.globalCompositeOperation = "multiply";
      ctx.globalAlpha = 0.42;
      ctx.lineCap = "butt";
      ctx.lineWidth = size;
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
      ctx.stroke();
    },
    dot(p, radius, alpha) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p[0], p[1], radius, 0, Math.PI * 2);
      ctx.fill();
    },
    outline(points, alpha) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      eachOutlineCurve(points, (control, end) => ctx.quadraticCurveTo(control[0], control[1], end[0], end[1]));
      ctx.closePath();
      ctx.fill();
    },
  });
  ctx.restore();
}

// Canvas painting, export and erasing share the same pressure, smoothing,
// quadratic curves, endpoint caps and graphite shadow.
function traceMark(stroke, width, sink) {
  const points = stroke.p.map(([x, y, pressure = 0.5]) => [x * width, y * width, pressure]);
  if (stroke.t === "marker") return sink.marker(points, MARKER_WIDTH * width);
  const base = (Number.isFinite(stroke.w) ? penWidth(stroke.w) : PEN_SIZES[stroke.s] || PEN_SIZES[2]) * width;
  if (points.length === 1) return sink.dot(points[0], Math.max(0.8, base / 2), 1);
  // Each kind is one smooth outline filled at once (no beads where segments meet), its width
  // following pressure in its own way.
  const kind = stroke.b || "fountain";
  const smooth = smoothPoints(points, stroke.smoothing);
  const widthAt = (i, n) => {
    const pressure = smooth[i][2];
    const ends = Math.min(1, (i + 1) / 5, (n - i) / 5 + 0.25);
    if (kind === "monoline") return Math.max(0.6, base * 0.68);
    if (kind === "ballpoint") return Math.max(0.5, base * (0.45 + pressure * 0.25));
    if (kind === "gel") return Math.max(0.9, base * 1.05);
    if (kind === "brush") return Math.max(0.6, base * (0.3 + 2.2 * pressure) * (0.3 + 0.7 * ends));
    if (kind === "pencil") return Math.max(0.7, base * 0.75);
    return Math.max(0.8, base * (0.55 + 0.9 * pressure) * (0.55 + 0.45 * ends));
  };
  const alpha = kind === "pencil" ? 0.78 : kind === "ballpoint" ? 0.86 : 1;
  traceOutline(sink, smooth, widthAt, alpha);
  if (kind === "pencil") {
    traceOutline(sink, smooth.map(([x, y, p]) => [x + 0.5, y + 0.4, p]), (i, n) => widthAt(i, n) * 0.8, 0.22);
  }
}

// Averages each point with its neighbours (twice), so a hand's tremor and the sensor's jitter do not
// show as a wobble at the edge of the ink.
function smoothPoints(points, smoothing = 30) {
  const strength = clamp(Number(smoothing) || 0, 0, 80);
  const passes = strength <= 30 ? strength / 15 : 2 + (strength - 30) / 25;
  let pts = points;
  for (let pass = 0; pass < passes; pass += 1) {
    // A fractional final pass keeps adjacent slider values distinct.
    const weight = Math.min(1, passes - pass) / 4;
    const centre = 1 - 2 * weight;
    pts = pts.map((point, i) => {
      if (i === 0 || i === pts.length - 1) return point;
      const [ax, ay, ap] = pts[i - 1];
      const [bx, by, bp] = pts[i + 1];
      return [
        weight * ax + centre * point[0] + weight * bx,
        weight * ay + centre * point[1] + weight * by,
        weight * ap + centre * point[2] + weight * bp,
      ];
    });
  }
  return pts;
}

function midpoint(a, b) {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

function eachOutlineCurve(points, visit) {
  for (let i = 1; i < points.length - 1; i++) visit(points[i], midpoint(points[i], points[i + 1]));
}

function traceOutline(sink, pts, widthAt, alpha) {
  const n = pts.length;
  const left = [];
  const right = [];
  for (let i = 0; i < n; i += 1) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    const length = Math.hypot(dx, dy) || 1;
    dx /= length;
    dy /= length;
    const half = widthAt(i, n) / 2;
    left.push([pts[i][0] - dy * half, pts[i][1] + dx * half]);
    right.push([pts[i][0] + dy * half, pts[i][1] - dx * half]);
  }
  sink.outline([...left, ...right.reverse()], alpha);
  sink.dot(pts[0], widthAt(0, n) / 2, alpha);
  sink.dot(pts[n - 1], widthAt(n - 1, n) / 2, alpha);
}

function renderMarks(live = null, onlySide = live?.side) {
  const spread = elements.journalSpread;
  if (!spread) return;
  const entry = currentEntry();
  [["left", ".paper-page--left"], ["right", ".paper-page--right"]].forEach(([side, selector]) => {
    if (onlySide && side !== onlySide) return;
    const page = spread.querySelector(`:scope > ${selector}`);
    if (!page) return;
    // Observe both pages even in portrait: switching sides can reveal a previously
    // hidden leaf without resizing the one that was visible.
    const canvas = ensureMarkLayer(page, side);
    if (!page.getClientRects().length || !page.clientWidth || !page.clientHeight) return;
    const width = page.clientWidth;
    canvas.style.height = "0px";
    const height = Math.max(page.clientHeight, page.scrollHeight);
    canvas.style.height = `${height}px`;
    const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const marks = marksFor(entry, side);
    page.classList.toggle("has-marks", marks.length > 0 || Boolean(live?.p && live.side === side));
    // Deleting a deep legacy stroke must not move other targets mid-swipe.
    const source = markStroke?.erase && markStroke.side === side ? markStroke.before : marks;
    const frame = markFrame(source, width, page.clientHeight, height);
    marks.forEach((stroke) => {
      if (!Array.isArray(stroke?.p) || !stroke.p.length) return;
      const scale = markScale(stroke, frame);
      ctx.save();
      ctx.translate(width * (1 - scale) / 2, 0);
      drawMark(ctx, stroke, width * scale);
      ctx.restore();
    });
    if (live?.p && live.side === side) drawMark(ctx, live, width);
  });
}
