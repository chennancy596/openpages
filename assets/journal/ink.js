const journalInk = (() => {
  let drawMode = "pen";
  let currentStroke = null;
  const inkRedoByDate = new Map();
  let drawingPointer = null;
  let canvasRevision = 0;

  function clearRedo(prefix = "") {
    for (const key of inkRedoByDate.keys()) {
      if (key.startsWith(prefix)) inkRedoByDate.delete(key);
    }
  }

  function setInkOptionsExpanded(expanded) {
    elements.journalSpread.classList.toggle("is-ink-options-open", expanded);
    if (elements.penOptions) elements.penOptions.hidden = !expanded;
    elements.inkOptionsToggle?.setAttribute("aria-expanded", String(expanded));
    elements.inkOptionsToggle?.setAttribute("title", expanded ? "收起笔刷设置" : "展开笔刷设置");
    elements.inkOptionsToggle?.setAttribute("aria-label", expanded ? "收起笔刷设置" : "展开笔刷设置");
    const label = elements.inkOptionsToggle?.querySelector("span");
    if (label) label.textContent = expanded ? "收起" : "调笔";
  }

  function setInkFocus(enabled) {
    elements.body.classList.toggle("is-ink-focus", enabled);
    elements.inkFocusButton?.setAttribute("aria-pressed", String(enabled));
    elements.inkFocusButton?.setAttribute("aria-label", enabled ? "退出全屏手写" : "展开手写画布");
    elements.inkFocusButton?.setAttribute("title", enabled ? "退出全屏手写" : "展开手写画布");
    if (enabled) {
      setMobilePage("ink");
      closeMobilePanel();
    }
    notify(enabled ? "已展开手写画布" : "已退出全屏手写");
  }

  function renderInkBrushes() {
    if (!elements.inkBrushPicker) return;
    elements.inkBrushPicker.innerHTML = "";
    Object.entries(INK_BRUSHES).forEach(([key, brush]) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.inkBrush = key;
      button.dataset.brush = key;
      button.className = "brush-type-button";
      button.classList.toggle("is-active", key === state.inkBrush);
      button.setAttribute("aria-pressed", String(key === state.inkBrush));
      button.title = `${brush.label}：${brush.note}`;
      button.innerHTML = `<canvas class="brush-type-button__sample" width="96" height="32" aria-hidden="true"></canvas><span><strong>${brush.label}</strong><small>${brush.note}</small></span>`;
      elements.inkBrushPicker.append(button);
      renderBrushSample(button.querySelector("canvas"), key);
    });
    const activeBrush = INK_BRUSHES[state.inkBrush] || INK_BRUSHES.fountain;
    elements.penButton?.setAttribute("title", `笔刷：${activeBrush.label}`);
    elements.penButton?.setAttribute("aria-label", `笔刷：${activeBrush.label}`);
  }

  function renderBrushSample(canvas, brush) {
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const points = [
      { x: 5, y: 21, pressure: brush === "fountain" || brush === "brush" ? 0.12 : 0.5, index: 0 },
      { x: 20, y: 17, pressure: 0.3, index: 1 },
      { x: 38, y: 9, pressure: 0.78, index: 2 },
      { x: 58, y: 14, pressure: 0.94, index: 3 },
      { x: 77, y: 8, pressure: 0.52, index: 4 },
      { x: 91, y: 13, pressure: brush === "fountain" || brush === "brush" ? 0.1 : 0.5, index: 5 },
    ];
    const sampleStroke = { mode: "pen", brush, color: "#35413a", size: brush === "marker" || brush === "brush" ? 4.2 : 3.6, seed: 24681357, points };
    for (let index = 1; index < points.length; index += 1) {
      const start = Math.max(0, index - 2);
      drawLatestStrokeSegment(ctx, { ...sampleStroke, points: points.slice(start, index + 1) }, index);
    }
    ctx.globalAlpha = 1;
  }

  function setInkBrush(type) {
    if (!INK_BRUSHES[type]) return;
    state.inkBrush = type;
    renderInkBrushes();
    setDrawMode("pen");
    notify(`已切换为${INK_BRUSHES[type].label}`);
    persistState();
  }

  function renderInkPalette() {
    const palette = INK_PALETTES[state.inkPalette] || INK_PALETTES.stationery;
    const colors = [...palette.colors, ...(state.customInkColors || [])];
    elements.inkColorPalette.innerHTML = "";
    colors.forEach((color) => {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.inkColor = color;
      button.style.setProperty("--swatch", color);
      button.title = `笔刷颜色 ${color}`;
      button.classList.toggle("is-active", color.toLowerCase() === state.inkColor.toLowerCase());
      elements.inkColorPalette.append(button);
    });
  }

  function setInkColor(color) {
    state.inkColor = color;
    renderInkPalette();
    setDrawMode("pen");
    persistState();
  }

  function addCustomInkColor() {
    const color = elements.customInkColor.value;
    state.customInkColors = state.customInkColors || [];
    if (!state.customInkColors.some((candidate) => candidate.toLowerCase() === color.toLowerCase())) {
      state.customInkColors.push(color);
    }
    setInkColor(color);
    notify("已加入自选色");
  }

  function setupCanvas() {
    const canvas = elements.inkCanvas;
    const ctx = canvas.getContext("2d");
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    canvas.addEventListener("pointerdown", (event) => {
      if (elements.stylusOnlyToggle.checked && event.pointerType !== "pen") return;
      if (elements.body.dataset.inputMode !== "ink") setMobilePage("ink");
      canvas.closest(".canvas-card")?.classList.remove("is-empty");
      if (drawingPointer !== null) return;
      drawingPointer = event.pointerId;
      canvasRevision++;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // Pointer already released; the stroke is still drawn from the events received.
      }
      const point = canvasPoint(event);
      const startingPressure = event.pressure || 0.5;
      currentStroke = {
        mode: drawMode,
        brush: drawMode === "eraser" ? "eraser" : state.inkBrush,
        color: state.inkColor,
        size: state.inkSize,
        seed: Math.floor(Math.random() * 1000000000),
        points: [{
          ...point,
          index: 0,
          pressure: ["fountain", "brush"].includes(state.inkBrush) ? Math.min(0.16, startingPressure) : startingPressure,
          tiltX: event.tiltX || 0,
          tiltY: event.tiltY || 0,
          twist: event.twist || 0,
        }],
      };
    });

    canvas.addEventListener("pointermove", (event) => {
      if (drawingPointer !== event.pointerId) return;
      const samples = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [event];
      (samples.length ? samples : [event]).forEach((sample) => {
        const rawPoint = canvasPoint(sample);
        const pressure = sample.pressure || event.pressure || 0.5;
        if (!currentStroke) return;
        const previous = currentStroke.points[currentStroke.points.length - 1];
        const smoothing = Math.min(0.8, Math.max(0, Number(state.inkSmoothing || 0) / 100));
        const response = 1 - smoothing * 0.72;
        const point = previous
          ? {
              x: previous.x + (rawPoint.x - previous.x) * response,
              y: previous.y + (rawPoint.y - previous.y) * response,
            }
          : rawPoint;
        currentStroke.points.push({
          ...point,
          index: currentStroke.points.length,
          pressure,
          tiltX: sample.tiltX || event.tiltX || 0,
          tiltY: sample.tiltY || event.tiltY || 0,
          twist: sample.twist || event.twist || 0,
        });
        drawLatestStrokeSegment(ctx, currentStroke);
      });
    });

    canvas.addEventListener("pointerup", finishDrawing);
    canvas.addEventListener("pointercancel", finishDrawing);
    canvas.addEventListener("lostpointercapture", finishDrawing);
  }

  function clampInk(value, min = 0, max = 1) {
    return Math.min(max, Math.max(min, value));
  }

  function inkNoise(stroke, index, salt = 0) {
    const seed = Number(stroke.seed || 137) + index * 92821 + salt * 68917;
    const value = Math.sin(seed * 0.000137 + salt * 12.9898) * 43758.5453;
    return value - Math.floor(value);
  }

  function segmentGeometry(previous, current) {
    const dx = current.x - previous.x;
    const dy = current.y - previous.y;
    const distance = Math.max(0.001, Math.hypot(dx, dy));
    return {
      dx,
      dy,
      distance,
      tx: dx / distance,
      ty: dy / distance,
      nx: -dy / distance,
      ny: dx / distance,
    };
  }

  function prepareInkContext(ctx, stroke) {
    ctx.globalCompositeOperation = stroke.mode === "eraser" ? "destination-out" : "source-over";
    ctx.globalAlpha = 1;
    ctx.strokeStyle = stroke.color || "#2f3330";
    ctx.fillStyle = stroke.color || "#2f3330";
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowBlur = 0;
    ctx.setLineDash([]);
  }

  function drawRoundLine(ctx, previous, current, width, alpha = 1) {
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(previous.x, previous.y);
    ctx.lineTo(current.x, current.y);
    ctx.stroke();
  }

  function drawFountainSegment(ctx, stroke, previous, current) {
    const geometry = segmentGeometry(previous, current);
    const size = stroke.size || 4;
    const step = Math.max(0.65, size * 0.18);
    const count = Math.max(1, Math.ceil(geometry.distance / step));
    const twist = current.twist || previous.twist || 0;
    const nibAngle = twist ? ((twist - 90) * Math.PI) / 180 : -Math.PI / 4;
    ctx.globalAlpha = 0.94;
    for (let sample = 0; sample <= count; sample += 1) {
      const t = sample / count;
      const pressure = clampInk((previous.pressure || 0.5) * (1 - t) + (current.pressure || 0.5) * t, 0.08, 1);
      const major = Math.max(1.15, size * (0.42 + pressure * 0.5));
      const minor = Math.max(0.38, size * (0.105 + pressure * 0.08));
      ctx.beginPath();
      ctx.ellipse(previous.x + geometry.dx * t, previous.y + geometry.dy * t, major, minor, nibAngle, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBallpointSegment(ctx, stroke, previous, current, segmentIndex) {
    const size = stroke.size || 4;
    const geometry = segmentGeometry(previous, current);
    const width = Math.max(0.72, size * 0.28);
    const speedFade = clampInk(1 - geometry.distance / 58, 0.66, 0.94);
    drawRoundLine(ctx, previous, current, width, speedFade);
    if (inkNoise(stroke, segmentIndex, 2) > 0.76) {
      const t = inkNoise(stroke, segmentIndex, 3);
      ctx.globalAlpha = 0.3;
      ctx.beginPath();
      ctx.arc(previous.x + geometry.dx * t, previous.y + geometry.dy * t, Math.max(0.35, width * 0.42), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMonolineSegment(ctx, stroke, previous, current) {
    drawRoundLine(ctx, previous, current, Math.max(1.1, (stroke.size || 4) * 0.62), 1);
  }

  function drawPencilSegment(ctx, stroke, previous, current, segmentIndex) {
    const size = stroke.size || 4;
    const geometry = segmentGeometry(previous, current);
    const pressure = clampInk(((previous.pressure || 0.5) + (current.pressure || 0.5)) / 2, 0.1, 1);
    const graphiteWidth = Math.max(1.1, size * (0.3 + pressure * 0.22));
    const strands = 5;
    for (let strand = 0; strand < strands; strand += 1) {
      const offset = (inkNoise(stroke, segmentIndex, strand + 10) - 0.5) * graphiteWidth * 1.35;
      const drift = (inkNoise(stroke, segmentIndex + 1, strand + 20) - 0.5) * graphiteWidth * 0.5;
      const start = { x: previous.x + geometry.nx * offset, y: previous.y + geometry.ny * offset };
      const end = { x: current.x + geometry.nx * (offset + drift), y: current.y + geometry.ny * (offset + drift) };
      drawRoundLine(ctx, start, end, Math.max(0.32, size * 0.085), 0.16 + pressure * 0.1);
    }
    const grainCount = Math.max(1, Math.round(geometry.distance / 2.8));
    for (let grain = 0; grain < grainCount; grain += 1) {
      const t = inkNoise(stroke, segmentIndex, grain + 50);
      const offset = (inkNoise(stroke, segmentIndex, grain + 90) - 0.5) * graphiteWidth * 1.7;
      ctx.globalAlpha = 0.16 + pressure * 0.18;
      ctx.beginPath();
      ctx.arc(
        previous.x + geometry.dx * t + geometry.nx * offset,
        previous.y + geometry.dy * t + geometry.ny * offset,
        0.28 + inkNoise(stroke, segmentIndex, grain + 120) * 0.52,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  }

  function drawMarkerSegment(ctx, stroke, previous, current) {
    const size = stroke.size || 4;
    const pressure = clampInk(((previous.pressure || 0.5) + (current.pressure || 0.5)) / 2, 0.2, 1);
    const width = Math.max(7, size * (2.2 + pressure * 0.55));
    const nibAngle = -24 * Math.PI / 180;
    const ox = Math.cos(nibAngle) * width * 0.5;
    const oy = Math.sin(nibAngle) * width * 0.5;
    ctx.globalAlpha = 0.23;
    ctx.beginPath();
    ctx.moveTo(previous.x - ox, previous.y - oy);
    ctx.lineTo(previous.x + ox, previous.y + oy);
    ctx.lineTo(current.x + ox, current.y + oy);
    ctx.lineTo(current.x - ox, current.y - oy);
    ctx.closePath();
    ctx.fill();
  }

  function drawBrushSegment(ctx, stroke, previous, current, segmentIndex) {
    const size = stroke.size || 4;
    const geometry = segmentGeometry(previous, current);
    const speed = clampInk(geometry.distance / 34, 0, 1);
    const previousPressure = clampInk(previous.pressure || 0.5, 0.06, 1);
    const currentPressure = clampInk(current.pressure || 0.5, 0.06, 1);
    const previousWidth = Math.max(0.9, size * (0.2 + previousPressure * 1.75) * (1 - speed * 0.24));
    const currentWidth = Math.max(0.75, size * (0.18 + currentPressure * 1.75) * (1 - speed * 0.24));

    const bodyPressure = Math.min(previousPressure, currentPressure);
    ctx.globalAlpha = 0.24 + bodyPressure * 0.58;
    ctx.beginPath();
    ctx.moveTo(previous.x + geometry.nx * previousWidth * 0.5, previous.y + geometry.ny * previousWidth * 0.5);
    ctx.lineTo(current.x + geometry.nx * currentWidth * 0.5, current.y + geometry.ny * currentWidth * 0.5);
    ctx.lineTo(current.x - geometry.nx * currentWidth * 0.5, current.y - geometry.ny * currentWidth * 0.5);
    ctx.lineTo(previous.x - geometry.nx * previousWidth * 0.5, previous.y - geometry.ny * previousWidth * 0.5);
    ctx.closePath();
    ctx.fill();

    const dryness = clampInk(0.74 - currentPressure + speed * 0.44, 0.08, 0.78);
    const bristles = 7;
    for (let bristle = 0; bristle < bristles; bristle += 1) {
      if (inkNoise(stroke, segmentIndex, bristle + 160) < dryness * 0.48) continue;
      const lane = bristles === 1 ? 0 : bristle / (bristles - 1) - 0.5;
      const jitter = (inkNoise(stroke, segmentIndex, bristle + 180) - 0.5) * 0.16;
      const startOffset = (lane + jitter) * previousWidth;
      const endOffset = (lane - jitter * 0.6) * currentWidth;
      const start = { x: previous.x + geometry.nx * startOffset, y: previous.y + geometry.ny * startOffset };
      const end = { x: current.x + geometry.nx * endOffset, y: current.y + geometry.ny * endOffset };
      drawRoundLine(ctx, start, end, Math.max(0.36, size * 0.085), 0.26 + (1 - dryness) * 0.42);
    }
  }

  function drawInkDot(ctx, stroke, point) {
    prepareInkContext(ctx, stroke);
    const brush = INK_BRUSHES[stroke.brush] ? stroke.brush : "fountain";
    const size = stroke.size || 4;
    const pressure = clampInk(point.pressure || 0.5, 0.08, 1);

    if (stroke.mode === "eraser") {
      ctx.beginPath();
      ctx.arc(point.x, point.y, Math.max(9, size * 2.5), 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (brush === "fountain") {
      ctx.globalAlpha = 0.94;
      ctx.beginPath();
      ctx.ellipse(point.x, point.y, Math.max(1.2, size * (0.42 + pressure * 0.5)), Math.max(0.4, size * 0.16), -Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (brush === "marker") {
      ctx.globalAlpha = 0.18;
      ctx.save();
      ctx.translate(point.x, point.y);
      ctx.rotate(-24 * Math.PI / 180);
      ctx.fillRect(-size * 1.35, -size * 0.42, size * 2.7, size * 0.84);
      ctx.restore();
      return;
    }
    if (brush === "pencil") {
      for (let grain = 0; grain < 11; grain += 1) {
        const angle = inkNoise(stroke, 0, grain + 220) * Math.PI * 2;
        const radius = inkNoise(stroke, 0, grain + 240) * size * 0.34;
        ctx.globalAlpha = 0.12 + pressure * 0.14;
        ctx.beginPath();
        ctx.arc(point.x + Math.cos(angle) * radius, point.y + Math.sin(angle) * radius, 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    ctx.globalAlpha = brush === "ballpoint" ? 0.9 : brush === "brush" ? 0.78 : 1;
    const radius = brush === "ballpoint" ? size * 0.14 : brush === "brush" ? size * pressure * 0.85 : size * 0.31;
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(0.55, radius), 0, Math.PI * 2);
    ctx.fill();
  }

  function drawLatestStrokeSegment(ctx, stroke, explicitSegmentIndex) {
    const points = stroke.points;
    if (points.length < 2) return;
    const current = points[points.length - 1];
    const previous = points[points.length - 2];
    const segmentIndex = explicitSegmentIndex ?? current.index ?? points.length - 1;
    const brush = stroke.mode === "eraser" ? "eraser" : INK_BRUSHES[stroke.brush] ? stroke.brush : "fountain";
    prepareInkContext(ctx, stroke);

    if (brush === "eraser") drawRoundLine(ctx, previous, current, Math.max(18, (stroke.size || 4) * 5), 1);
    if (brush === "fountain") drawFountainSegment(ctx, stroke, previous, current);
    if (brush === "ballpoint") drawBallpointSegment(ctx, stroke, previous, current, segmentIndex);
    if (brush === "monoline") drawMonolineSegment(ctx, stroke, previous, current);
    if (brush === "pencil") drawPencilSegment(ctx, stroke, previous, current, segmentIndex);
    if (brush === "marker") drawMarkerSegment(ctx, stroke, previous, current);
    if (brush === "brush") drawBrushSegment(ctx, stroke, previous, current, segmentIndex);
  }

  function canvasPoint(event) {
    const rect = elements.inkCanvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * elements.inkCanvas.width,
      y: ((event.clientY - rect.top) / rect.height) * elements.inkCanvas.height,
    };
  }

  function finishDrawing(event) {
    if (drawingPointer === null || (event && drawingPointer !== event.pointerId)) return;
    drawingPointer = null;
    if (currentStroke && ["fountain", "brush"].includes(currentStroke.brush) && currentStroke.points.length > 2) {
      const taperCount = Math.min(5, currentStroke.points.length - 1);
      currentStroke.points.slice(-taperCount).forEach((point, index) => {
        const remaining = taperCount - index;
        point.pressure = Math.max(0.08, (point.pressure || 0.5) * (remaining / taperCount));
      });
    }
    if (currentStroke?.points.length === 1) {
      const point = currentStroke.points[0];
      const ctx = elements.inkCanvas.getContext("2d");
      drawInkDot(ctx, currentStroke, point);
    }
    if (currentStroke?.points.length) {
      currentEntry().strokes.push(currentStroke);
      inkRedoByDate.set(pageHistoryKey(), []);
    }
    currentStroke = null;
    currentEntry().ink = "";
    updateInkHistoryButtons();
    restoreInk();
    persistState();
  }

  function restoreInk() {
    const revision = ++canvasRevision;
    const canvas = elements.inkCanvas;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const entry = currentEntry();
    if (Array.isArray(entry.strokes) && entry.strokes.length) {
      replayStrokes(entry.strokes);
      updateInkHistoryButtons();
      return;
    }
    if (!entry.ink) {
      updateInkHistoryButtons();
      return;
    }
    const image = new Image();
    image.addEventListener("load", () => {
      if (revision !== canvasRevision) return;
      ctx.drawImage(image, 0, 0, canvas.width, image.naturalHeight * canvas.width / image.naturalWidth);
    });
    image.src = entry.ink;
    updateInkHistoryButtons();
  }

  function replayStrokes(strokes) {
    const ctx = elements.inkCanvas.getContext("2d");
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    strokes.forEach((stroke) => {
      if (!stroke.points?.length) return;
      if (stroke.points.length === 1) {
        const point = stroke.points[0];
        drawInkDot(ctx, stroke, point);
        return;
      }
      for (let index = 1; index < stroke.points.length; index += 1) {
        const start = Math.max(0, index - 2);
        drawLatestStrokeSegment(ctx, { ...stroke, points: stroke.points.slice(start, index + 1) }, index);
      }
    });
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.setLineDash([]);
  }

  function updateInkHistoryButtons() {
    const entry = currentEntry();
    const redo = inkRedoByDate.get(pageHistoryKey()) || [];
    if (elements.undoInkButton) elements.undoInkButton.disabled = !entry.strokes.length;
    if (elements.redoInkButton) elements.redoInkButton.disabled = !redo.length;
    // An empty handwriting page says, once, that it can be written on.
    elements.inkCanvas?.closest?.(".canvas-card")?.classList.toggle("is-empty", !entry.strokes.length && !entry.ink);
  }

  function undoInk() {
    const entry = currentEntry();
    const stroke = entry.strokes.pop();
    if (!stroke) return;
    const historyKey = pageHistoryKey();
    const redo = inkRedoByDate.get(historyKey) || [];
    redo.push(stroke);
    inkRedoByDate.set(historyKey, redo);
    restoreInk();
    persistState();
  }

  function redoInk() {
    const historyKey = pageHistoryKey();
    const redo = inkRedoByDate.get(historyKey) || [];
    const stroke = redo.pop();
    if (!stroke) return;
    currentEntry().strokes.push(stroke);
    inkRedoByDate.set(historyKey, redo);
    restoreInk();
    persistState();
  }

  function clearInk() {
    const entry = currentEntry();
    if (!entry.strokes.length && !entry.ink) return;
    // No confirmation: clearing is undoable from the toast, like deleting a page.
    const previous = { ink: entry.ink, strokes: entry.strokes, key: pageHistoryKey() };
    const canvas = elements.inkCanvas;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    entry.ink = "";
    entry.strokes = [];
    inkRedoByDate.set(pageHistoryKey(), []);
    updateInkHistoryButtons();
    persistState();
    notify("手写页已清空", {
      label: "撤销",
      run: () => {
        if (pageHistoryKey() !== previous.key) return;
        const current = currentEntry();
        current.ink = previous.ink;
        current.strokes = previous.strokes;
        restoreInk();
        persistState();
      },
    });
  }

  function setDrawMode(mode) {
    drawMode = mode;
    elements.penButton.classList.toggle("is-active", mode === "pen");
    elements.eraserButton.classList.toggle("is-active", mode === "eraser");
  }

  function bindInkControls() {
    elements.penButton.addEventListener("click", () => setDrawMode("pen"));
    elements.eraserButton.addEventListener("click", () => setDrawMode("eraser"));
    elements.undoInkButton.addEventListener("click", undoInk);
    elements.redoInkButton.addEventListener("click", redoInk);
    elements.clearInkButton.addEventListener("click", clearInk);
    elements.inkSizeRange.addEventListener("input", () => {
      state.inkSize = Number(elements.inkSizeRange.value);
      persistState();
    });
    elements.inkSmoothingRange.addEventListener("input", () => {
      state.inkSmoothing = Number(elements.inkSmoothingRange.value);
      persistState();
    });
    elements.inkPaletteSelect.addEventListener("change", () => {
      state.inkPalette = elements.inkPaletteSelect.value;
      const palette = INK_PALETTES[state.inkPalette] || INK_PALETTES.stationery;
      setInkColor(palette.colors[0]);
      notify(`画笔套色：${journalAppearance.selectedOptionLabel(elements.inkPaletteSelect)}`);
    });
    elements.addInkColorButton.addEventListener("click", addCustomInkColor);
    elements.customInkColor.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        addCustomInkColor();
      }
    });
    elements.inkColorPalette.addEventListener("click", (event) => {
      const button = event.target.closest("[data-ink-color]");
      if (!button) return;
      setInkColor(button.dataset.inkColor);
      notify("已换画笔颜色");
    });
    elements.inkBrushPicker?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-ink-brush]");
      if (!button) return;
      setInkBrush(button.dataset.inkBrush);
    });
  }

  return {
    bindInkControls, renderInkBrushes, renderInkPalette, restoreInk,
    setInkFocus, setInkOptionsExpanded, setupCanvas, finishDrawing,
    clearRedo,
  };
})();
