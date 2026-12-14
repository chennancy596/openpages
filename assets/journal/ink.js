// Compatibility renderer for saved 900 × 1260 canvases. Only marks.js takes
// new input. Keep the original brush geometry and bitmap scaling on replay.
const journalInk = (() => {
  let canvasRevision = 0;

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

  function drawSegment(ctx, stroke, segmentIndex) {
    const current = stroke.points[segmentIndex];
    const previous = stroke.points[segmentIndex - 1];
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

  function restoreInk() {
    const revision = ++canvasRevision;
    const canvas = elements.inkCanvas;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const entry = currentEntry();
    const hasStrokes = Array.isArray(entry.strokes) && entry.strokes.length > 0;
    canvas.closest?.(".canvas-card")?.classList.toggle("is-empty", !hasStrokes && !entry.ink);
    if (hasStrokes) return replayStrokes(entry.strokes);
    if (!entry.ink) return;
    const image = new Image();
    image.addEventListener("load", () => {
      if (revision !== canvasRevision) return;
      ctx.drawImage(image, 0, 0, canvas.width, image.naturalHeight * canvas.width / image.naturalWidth);
    });
    image.src = entry.ink;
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
        drawSegment(ctx, stroke, index);
      }
    });
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.setLineDash([]);
  }

  return { restoreInk };
})();
