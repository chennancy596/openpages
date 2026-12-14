// ---- One toolbar, every page ----
// As in Notability: the tool in the bar decides what a touch does, on any page. 键入 types and taps
// as always; 钢笔 and 荧光笔 write over both pages of any day, week or month (on a transparent layer
// per page, so typed text and boxes beneath are untouched); 橡皮 lifts whole strokes. Strokes are
// kept per page side in units of the page's width, so they sit in the same place on phone and desk.
const PEN_SIZES = { 1: 0.0028, 2: 0.0042, 3: 0.0064 };
const MARKER_WIDTH = 0.026;
const HIGHLIGHTS = ["#f2d36b", "#f2a7b4", "#9fd0b4", "#9fc3e8"];
let activeTool = "type";
let toolColor = null;
let highlightColor = HIGHLIGHTS[0];
let toolSize = 2;
// Pen kinds, as on a stationer's counter: 钢笔 swells with pressure, 签字笔 runs even, 铅笔 leaves
// graphite grain, 毛笔 thins and thickens the most.
const PEN_KINDS = { fountain: "钢笔", gel: "签字笔", pencil: "铅笔", brush: "毛笔" };
let penKind = "fountain";
let markStroke = null;
const markHistory = [];
const markFuture = [];

function marksFor(entry, side) {
  if (Array.isArray(entry.marks)) entry.marks = { left: [], right: entry.marks };
  if (!entry.marks || typeof entry.marks !== "object") entry.marks = { left: [], right: [] };
  if (!Array.isArray(entry.marks[side])) entry.marks[side] = [];
  return entry.marks[side];
}

function setMarksFor(entry, side, list, record = true) {
  marksFor(entry, side);
  if (record) {
    markHistory.push({ key: pageHistoryKey(), side, before: entry.marks[side] });
    if (markHistory.length > 80) markHistory.shift();
    forgetPageSteps(markFuture);
  }
  entry.marks = { ...entry.marks, [side]: list };
}

function inkColors() {
  return (INK_PALETTES[state.inkPalette] || INK_PALETTES.stationery).colors.slice(0, 6);
}

function setTool(tool) {
  activeTool = ["type", "pen", "marker", "eraser"].includes(tool) ? tool : "type";
  elements.body.dataset.tool = activeTool;
  elements.journalSpread.dataset.marking = activeTool === "type" ? "off" : "on";
  if (activeTool !== "type") document.activeElement?.blur?.();
  renderToolDock();
  renderMarks();
}

function renderToolDock() {
  const host = document.querySelector(".context-tools");
  if (!host) return;
  let dock = document.getElementById("toolDock");
  if (!dock) {
    dock = document.createElement("div");
    dock.id = "toolDock";
    dock.className = "tool-dock";
    dock.setAttribute("role", "toolbar");
    dock.setAttribute("aria-label", "书写工具");
    dock.innerHTML = `
      <div class="tool-dock__tools" role="group" aria-label="工具">
        <button type="button" data-tool="type" title="键入" aria-label="键入"><svg viewBox="0 0 20 20"><path d="M5 5.5h10M10 5.5v10M7.5 15.5h5"/></svg></button>
        <button type="button" data-tool="pen" title="钢笔" aria-label="钢笔"><svg viewBox="0 0 20 20"><path d="M4.5 15.5l1.2-4 7.6-7.6a1.6 1.6 0 0 1 2.3 2.3l-7.6 7.6Z M11.8 5.4l2.8 2.8"/></svg></button>
        <button type="button" data-tool="marker" title="荧光笔" aria-label="荧光笔"><svg viewBox="0 0 20 20"><path d="M6 13.5l6.5-8.5 3 2.3-6.5 8.5H6Z M4 17h7"/></svg></button>
        <button type="button" data-tool="eraser" title="橡皮" aria-label="橡皮"><svg viewBox="0 0 20 20"><path d="M8 16h8M4.6 12.6l6.8-6.8a1.6 1.6 0 0 1 2.3 0l2 2a1.6 1.6 0 0 1 0 2.3L10 16H7.9a1.6 1.6 0 0 1-1.1-.5Z M8 9.3l3.5 3.5"/></svg></button>
      </div>
      <div class="tool-dock__ink" role="group" aria-label="笔型、颜色和粗细"></div>`;
    dock.addEventListener("click", (event) => {
      const tool = event.target.closest("button[data-tool]");
      const color = event.target.closest("[data-tool-color]");
      const size = event.target.closest("[data-tool-size]");
      const kind = event.target.closest("[data-pen-kind]");
      if (kind) penKind = kind.dataset.penKind;
      if (event.target.closest("[data-clear-page]")) clearPageMarks();
      if (tool) {
        setTool(tool.dataset.tool);
        return;
      }
      if (color) {
        if (activeTool === "marker") highlightColor = color.dataset.toolColor;
        else toolColor = color.dataset.toolColor;
        if (activeTool === "eraser" || activeTool === "type") setTool("pen");
      }
      if (size) toolSize = Number(size.dataset.toolSize) || 2;
      if (event.target.closest("[data-tool-undo]")) undoMark();
      if (event.target.closest("[data-tool-redo]")) redoMark();
      renderToolDock();
    });
    host.prepend(dock);
    dock.addEventListener("input", (event) => {
      if (!event.target.matches("[data-custom-color]")) return;
      if (activeTool === "marker") highlightColor = event.target.value;
      else toolColor = event.target.value;
      renderToolDock();
    });
  }
  if (!toolColor) toolColor = inkColors()[0];
  const ink = dock.querySelector(".tool-dock__ink");
  const colors = activeTool === "marker" ? HIGHLIGHTS : inkColors();
  const current = activeTool === "marker" ? highlightColor : toolColor;
  const kinds = activeTool === "pen"
    ? `<span class="tool-pens">${Object.entries(PEN_KINDS).map(([id, name]) => `<button type="button" class="tool-pen" data-pen-kind="${id}" aria-pressed="${id === penKind}" title="${name}" aria-label="${name}">${penIcon(id, toolColor)}</button>`).join("")}</span><span class="tool-dock__sep" aria-hidden="true"></span>`
    : "";
  const custom = !colors.includes(current) ? current : "";
  ink.innerHTML = activeTool === "eraser"
    ? `<span class="tool-hint">划过哪一笔，就擦掉整笔</span><span class="tool-dock__sep" aria-hidden="true"></span><button type="button" class="tool-kind" data-clear-page>清空本页手写</button><span class="tool-dock__sep" aria-hidden="true"></span>`
    + `<button type="button" class="tool-step" data-tool-undo aria-label="撤销一笔" ${lastPageStep(markHistory) >= 0 ? "" : "disabled"}><svg viewBox="0 0 20 20"><path d="M7.5 6.5L4 10l3.5 3.5M4.5 10h7a4 4 0 0 1 0 8"/></svg></button>`
    + `<button type="button" class="tool-step" data-tool-redo aria-label="重做一笔" ${lastPageStep(markFuture) >= 0 ? "" : "disabled"}><svg viewBox="0 0 20 20"><path d="M12.5 6.5L16 10l-3.5 3.5M15.5 10h-7a4 4 0 0 0 0 8"/></svg></button>`
    : `${kinds}<span class="tool-group">${colors.map((color) => `<button type="button" class="tool-swatch" data-tool-color="${color}" style="--swatch:${color}" aria-label="颜色" aria-pressed="${color === current}"></button>`).join("")}`
    + `<label class="tool-swatch tool-swatch--custom" style="--swatch:${custom || "conic-gradient(#e66 0 25%, #eb5 0 50%, #5b8 0 75%, #58c 0)"}" aria-pressed="${Boolean(custom)}" title="自定义颜色"><input type="color" data-custom-color value="${/^#[0-9a-f]{6}$/i.test(current) ? current : "#2f3330"}" aria-label="自定义颜色"></label></span>`
    + `<span class="tool-dock__sep" aria-hidden="true"></span>`
    + (activeTool === "pen" ? `<span class="tool-group">${[1, 2, 3].map((size) => `<button type="button" class="tool-size" data-tool-size="${size}" aria-label="${["细", "中", "粗"][size - 1]}" aria-pressed="${size === toolSize}"><i style="--dot:${2 + size * 2}px"></i></button>`).join("")}</span><span class="tool-dock__sep" aria-hidden="true"></span>` : "")
    + (activeTool === "eraser" ? "" : `<button type="button" class="tool-step" data-tool-undo aria-label="撤销一笔" ${lastPageStep(markHistory) >= 0 ? "" : "disabled"}><svg viewBox="0 0 20 20"><path d="M7.5 6.5L4 10l3.5 3.5M4.5 10h7a4 4 0 0 1 0 8"/></svg></button>`
    + `<button type="button" class="tool-step" data-tool-redo aria-label="重做一笔" ${lastPageStep(markFuture) >= 0 ? "" : "disabled"}><svg viewBox="0 0 20 20"><path d="M12.5 6.5L16 10l-3.5 3.5M15.5 10h-7a4 4 0 0 0 0 8"/></svg></button>`);
  updatePenCursor();
  placeToolDock();
  dock.querySelectorAll("[data-tool]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.tool === activeTool)));
}

// A small drawing of each pen, standing in the tray, its tip in the current ink.
function penIcon(kind, color) {
  const ink = color || "#2f3330";
  const body = "#f4f2ec";
  const edge = "rgba(0,0,0,0.18)";
  const shapes = {
    fountain: `<rect x="5.5" y="17" width="11" height="27" rx="2.5" fill="${body}" stroke="${edge}" stroke-width="0.6"/><rect x="5.5" y="17" width="11" height="4" fill="${ink}"/><path d="M6.5 17 L11 3 L15.5 17 Z" fill="#c9ccd2" stroke="${edge}" stroke-width="0.5"/><path d="M11 6 V14" stroke="#8b9097" stroke-width="0.7"/><circle cx="11" cy="4.2" r="1.1" fill="${ink}"/>`,
    gel: `<rect x="6.5" y="15" width="9" height="29" rx="2" fill="${body}" stroke="${edge}" stroke-width="0.6"/><rect x="6.5" y="22" width="9" height="5" fill="${ink}" opacity="0.85"/><path d="M7.5 15 L10 7 H12 L14.5 15 Z" fill="#d8dadf" stroke="${edge}" stroke-width="0.5"/><rect x="10.2" y="3.5" width="1.6" height="4" rx="0.8" fill="${ink}"/>`,
    pencil: `<rect x="5.5" y="16" width="11" height="28" fill="${ink}" opacity="0.9"/><path d="M5.5 16 L11 4 L16.5 16 Z" fill="#e9cfa4" stroke="${edge}" stroke-width="0.5"/><path d="M9.2 8 L11 4 L12.8 8 Z" fill="#3a3a3c"/><path d="M9.2 16 V44 M12.8 16 V44" stroke="rgba(255,255,255,0.25)" stroke-width="0.6"/>`,
    brush: `<rect x="7" y="20" width="8" height="24" rx="2" fill="#b98a5a" stroke="${edge}" stroke-width="0.5"/><rect x="6.5" y="14" width="9" height="7" rx="1" fill="#c9ccd2" stroke="${edge}" stroke-width="0.5"/><path d="M7 14 C7 8 9.5 4.5 11 2.5 C12.5 4.5 15 8 15 14 Z" fill="${ink}"/>`,
  };
  return `<svg viewBox="0 0 22 44" aria-hidden="true">${shapes[kind] || shapes.fountain}</svg>`;
}

function clearPageMarks() {
  const entry = currentEntry();
  const key = pageHistoryKey();
  const sides = ["left", "right"].filter((side) =>
    marksFor(entry, side).length && document.querySelector(".paper-page--" + side)?.getClientRects().length);
  if (!sides.length) {
    notify("这一页还没有手写");
    return;
  }
  sides.forEach((side) => setMarksFor(entry, side, []));
  persistState();
  renderMarks();
  notify("已清空本页手写", { label: "撤销", run: () => { if (pageHistoryKey() === key) sides.forEach(() => undoMark()); } });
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
  const nib = activeTool === "eraser" ? 18 : activeTool === "marker" ? Math.round(MARKER_WIDTH * width) : Math.max(3, Math.round((PEN_SIZES[toolSize] || PEN_SIZES[2]) * width * 1.4));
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

// On a phone the tools share the second row of the bar (between 左页/右页 and the panel buttons);
// on a wider screen they stand in the bar's middle.
let phoneLayout = null;
function placeToolDock() {
  const dock = document.getElementById("toolDock");
  if (!dock) return;
  if (!phoneLayout) {
    phoneLayout = window.matchMedia("(max-width: 720px)");
    phoneLayout.addEventListener?.("change", placeToolDock);
    const ink = dock.querySelector(".tool-dock__ink");
    if (ink && typeof ResizeObserver === "function") {
      let roomFrame;
      new ResizeObserver(() => {
        cancelAnimationFrame(roomFrame);
        roomFrame = requestAnimationFrame(() => {
          const height = ink.offsetHeight;
          elements.body.style.setProperty("--ink-room", height ? (height + 10) + "px" : "0px");
        });
      }).observe(ink);
    }
  }
  if (phoneLayout.matches) {
    const insert = document.querySelector(".document-tools .insert-tools");
    if (insert && dock.nextElementSibling !== insert) insert.before(dock);
  } else {
    const host = document.querySelector(".context-tools");
    if (host && dock.parentElement !== host) host.prepend(dock);
  }
}
function lastPageStep(stack) {
  const key = pageHistoryKey();
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].key === key) return i;
  return -1;
}

function forgetPageSteps(stack) {
  const key = pageHistoryKey();
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].key === key) stack.splice(i, 1);
}

function transferMark(from, to) {
  const index = lastPageStep(from);
  if (index < 0) return;
  const [step] = from.splice(index, 1);
  const entry = currentEntry();
  to.push({ ...step, before: marksFor(entry, step.side) });
  entry.marks = { ...entry.marks, [step.side]: step.before };
  persistState();
  renderMarks();
  renderToolDock();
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

function markPoint(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  const width = rect.width || 1;
  const pressure = event.pointerType === "pen" && event.pressure ? event.pressure : 0.5;
  const unit = (position, limit) => Math.round((clamp(position, 0, limit) / width) * 10000) / 10000;
  return [unit(event.clientX - rect.left, width), unit(event.clientY - rect.top, rect.height), Math.round(pressure * 100) / 100];
}

// Coordinates remain in page-width units. Keep each writing surface's aspect ratio
// so that a shorter viewport can fit the ink uniformly, without rewriting any points.
// Older pages have no aspect metadata: fit their strokes together only if necessary.
const markDepthCache = new WeakMap();
function markDepth(stroke) {
  if (!markDepthCache.has(stroke)) {
    let bottom = 0;
    for (const [, y] of stroke.p) if (Number.isFinite(y)) bottom = Math.max(bottom, y);
    markDepthCache.set(stroke, bottom);
  }
  return markDepthCache.get(stroke);
}

function markFrame(marks, width, visibleHeight, height) {
  const view = visibleHeight / width;
  const full = height / width;
  // Use one transform per writing surface. Multiple lines below the fold must
  // stay apart when a long, scrolled paper is displayed on a shorter sheet.
  const depths = new Map();
  for (const stroke of marks) {
    if (!Array.isArray(stroke?.p)) continue;
    depths.set(stroke.aspect, Math.max(depths.get(stroke.aspect) || 0, markDepth(stroke)));
  }
  return { view, full, depths };
}

function markScale(stroke, frame) {
  const depth = frame.depths.get(stroke.aspect) || 0;
  const aspect = Number.isFinite(stroke.aspect) && stroke.aspect > 0 ? stroke.aspect : depth + 0.015;
  const fit = Math.min(1, frame.view / aspect);
  return depth * fit > frame.full + 0.0001 ? frame.full / (depth + 0.015) : fit;
}

// Commit both writing surfaces before changing the active book or spread.
// Late pointerup events are ignored by both handlers.
function finishWriting() {
  endMark();
  journalInk.finishDrawing();
}

function startMark(event) {
  if (activeTool === "type" || markStroke) return;
  if (elements.stylusOnlyToggle?.checked && event.pointerType === "touch") return;
  event.preventDefault();
  const canvas = event.currentTarget;
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch {
    // The pointer has gone; the stroke still collects what arrives.
  }
  if (activeTool === "eraser") {
    markStroke = { pointer: event.pointerId, erase: true, side: canvas.dataset.side, canvas, removed: 0, before: marksFor(currentEntry(), canvas.dataset.side) };
    eraseAt(event, canvas);
    return;
  }
  const page = canvas.parentElement;
  const aspect = page.clientHeight / Math.max(1, page.clientWidth);
  markStroke = { pointer: event.pointerId, aspect, side: canvas.dataset.side, canvas, t: activeTool, b: activeTool === "pen" ? penKind : undefined, c: activeTool === "marker" ? highlightColor : toolColor, s: toolSize, p: [markPoint(event, canvas)] };
}

function eraseAt(event, canvas) {
  const entry = currentEntry();
  const side = canvas.dataset.side;
  const [x, y] = markPoint(event, canvas);
  const reach = 0.018;
  const list = marksFor(entry, side);
  const page = canvas.parentElement;
  const frame = markFrame(list, page.clientWidth, page.clientHeight, canvas.clientHeight);
  const kept = list.filter((stroke) => {
    const scale = markScale(stroke, frame);
    return !stroke.p.some(([px, py]) => Math.hypot(0.5 + (px - 0.5) * scale - x, py * scale - y) < reach);
  });
  if (kept.length !== list.length) {
    entry.marks = { ...entry.marks, [side]: kept };
    markStroke.removed += list.length - kept.length;
    journalJobs.frame("live-mark", () => renderMarks());
  }
}

function moveMark(event) {
  if (!markStroke || event.pointerId !== markStroke.pointer) return;
  if (markStroke.erase) {
    eraseAt(event, event.currentTarget);
    return;
  }
  const events = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [event];
  (events.length ? events : [event]).forEach((sample) => markStroke.p.push(markPoint(sample, event.currentTarget)));
  journalJobs.frame("live-mark", () => renderMarks(markStroke));
}

function endMark(event) {
  if (!markStroke || (event && event.pointerId !== markStroke.pointer)) return;
  journalJobs.cancel("live-mark");
  const entry = currentEntry();
  if (markStroke.erase) {
    if (markStroke.removed) {
      markHistory.push({ key: pageHistoryKey(), side: markStroke.side, before: markStroke.before });
      if (markHistory.length > 80) markHistory.shift();
      forgetPageSteps(markFuture);
      persistState();
    }
  } else {
    const { side, canvas, pointer, ...stroke } = markStroke;
    setMarksFor(entry, side, [...marksFor(entry, side), stroke]);
    persistState();
  }
  markStroke = null;
  renderMarks();
  renderToolDock();
}

function drawMark(ctx, stroke, width) {
  if (!Array.isArray(stroke?.p) || !stroke.p.length) return;
  const points = stroke.p.map(([x, y, pressure = 0.5]) => [x * width, y * width, pressure]);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.c;
  ctx.fillStyle = stroke.c;
  if (stroke.t === "marker") {
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.42;
    ctx.lineCap = "butt";
    ctx.lineWidth = MARKER_WIDTH * width;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    points.slice(1).forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.stroke();
    ctx.restore();
    return;
  }
  const base = (PEN_SIZES[stroke.s] || PEN_SIZES[2]) * width;
  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0][0], points[0][1], Math.max(0.8, base / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  // Each kind is one smooth outline filled at once (no beads where segments meet), its width
  // following pressure in its own way.
  const kind = stroke.b || "fountain";
  if (points.length > 1) {
    const smooth = smoothPoints(points);
    const widthAt = (i, n) => {
      const pressure = smooth[i][2];
      const ends = Math.min(1, (i + 1) / 5, (n - i) / 5 + 0.25);
      if (kind === "gel") return Math.max(0.9, base * 1.05);
      if (kind === "brush") return Math.max(0.6, base * (0.3 + 2.2 * pressure) * (0.3 + 0.7 * ends));
      if (kind === "pencil") return Math.max(0.7, base * 0.75);
      return Math.max(0.8, base * (0.55 + 0.9 * pressure) * (0.55 + 0.45 * ends));
    };
    ctx.globalAlpha = kind === "pencil" ? 0.78 : 1;
    fillStrokeOutline(ctx, smooth, widthAt);
    if (kind === "pencil") {
      ctx.globalAlpha = 0.22;
      fillStrokeOutline(ctx, smooth.map(([x, y, p]) => [x + 0.5, y + 0.4, p]), (i, n) => widthAt(i, n) * 0.8);
    }
    ctx.restore();
    return;
  }
  const segment = (x0, y0, x1, y1, prev, lineWidth, offset = 0) => {
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo((prev[0] + x0) / 2 + offset, (prev[1] + y0) / 2 + offset);
    ctx.quadraticCurveTo(x0 + offset, y0 + offset, (x0 + x1) / 2 + offset, (y0 + y1) / 2 + offset);
    ctx.stroke();
  };
  if (kind === "pencil") ctx.globalAlpha = 0.72;
  for (let i = 1; i < points.length; i += 1) {
    const [x0, y0, p0] = points[i - 1];
    const [x1, y1, p1] = points[i];
    const pressure = (p0 + p1) / 2;
    const ease = Math.min(1, i / 4, (points.length - i) / 4 + 0.35);
    const prev = points[i - 2] || points[i - 1];
    if (kind === "gel") segment(x0, y0, x1, y1, prev, Math.max(0.8, base * 1.05));
    else if (kind === "brush") segment(x0, y0, x1, y1, prev, Math.max(0.6, base * (0.3 + 2.2 * pressure) * (0.35 + 0.65 * ease)));
    else if (kind === "pencil") {
      // Graphite: a fine core and two fainter passes beside it.
      segment(x0, y0, x1, y1, prev, Math.max(0.6, base * 0.7));
      ctx.globalAlpha = 0.28;
      segment(x0, y0, x1, y1, prev, Math.max(0.5, base * 0.5), 0.45);
      segment(x0, y0, x1, y1, prev, Math.max(0.5, base * 0.5), -0.4);
      ctx.globalAlpha = 0.72;
    } else segment(x0, y0, x1, y1, prev, Math.max(0.7, base * (0.55 + 0.9 * pressure) * (0.6 + 0.4 * ease)));
  }
  ctx.restore();
}

// Averages each point with its neighbours (twice), so a hand's tremor and the sensor's jitter do not
// show as a wobble at the edge of the ink.
function smoothPoints(points) {
  let pts = points;
  for (let pass = 0; pass < 2; pass += 1) {
    pts = pts.map((point, i) => {
      if (i === 0 || i === pts.length - 1) return point;
      const [ax, ay, ap] = pts[i - 1];
      const [bx, by, bp] = pts[i + 1];
      return [(ax + point[0] * 2 + bx) / 4, (ay + point[1] * 2 + by) / 4, (ap + point[2] * 2 + bp) / 4];
    });
  }
  return pts;
}

function fillStrokeOutline(ctx, pts, widthAt) {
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
  const outline = [...left, ...right.reverse()];
  ctx.beginPath();
  ctx.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length - 1; i += 1) {
    const mid = [(outline[i][0] + outline[i + 1][0]) / 2, (outline[i][1] + outline[i + 1][1]) / 2];
    ctx.quadraticCurveTo(outline[i][0], outline[i][1], mid[0], mid[1]);
  }
  ctx.closePath();
  ctx.fill();
  // Round ends, as a pen leaves them.
  [[pts[0], widthAt(0, n)], [pts[n - 1], widthAt(n - 1, n)]].forEach(([p, w]) => {
    ctx.beginPath();
    ctx.arc(p[0], p[1], w / 2, 0, Math.PI * 2);
    ctx.fill();
  });
}

function renderMarks(live = null) {
  const spread = elements.journalSpread;
  if (!spread) return;
  const entry = currentEntry();
  [["left", ".paper-page--left"], ["right", ".paper-page--right"]].forEach(([side, selector]) => {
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
    const frame = markFrame(marks, width, page.clientHeight, height);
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
