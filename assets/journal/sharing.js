function downloadJson(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

// CSS decorations use a local sprite (scripts/build-card-stickers.cjs).
// Never rasterize the editor DOM: it may also contain private, unfinished work.
const journalSharing = (() => {
  function cardDecorations(stickers) {
    const types = Object.keys(STICKERS);
    return stickers.flatMap(sticker => {
      const cell = types.indexOf(sticker.type);
      if (cell >= 0) return [{ cell, rotate: sticker.rotate }];
      const item = packItem(sticker.type);
      // A handwritten travel ticket can carry names and addresses.
      return item && !item.fields.length ? [{ item, type: sticker.type, rotate: sticker.rotate }] : [];
    }).slice(0, 6);
  }

  async function loadCardArt(stickers) {
    const sheet = new Image();
    if (stickers.some(s => s.cell != null)) sheet.src = "./assets/card-stickers.webp";
    const ready = await Promise.all(stickers.map(async sticker => {
      const item = sticker.item;
      const image = item ? packImage(sticker.type, {}, item.w, item.h) : sheet;
      try { await image.decode(); } catch { return null; }
      const cell = sticker.cell;
      const source = item ? [0, 0, image.naturalWidth, image.naturalHeight] :
        [(cell % 4) * 512, Math.floor(cell / 4) * 384, 512, 384];
      return { image, source, rotate: Number(sticker.rotate) || 0 };
    }));
    return ready.filter(Boolean);
  }

  function drawCardArt(ctx, art, fullPage) {
    if (!art.length) return;
    const pair = fullPage && art.length === 2;
    const columns = fullPage ? (art.length <= 2 ? 1 : 2) : art.length;
    const rows = Math.ceil(art.length / columns);
    const w = 888 / columns;
    const h = fullPage ? Math.min(650, 980 / rows) : 194;
    const top = fullPage ? 730 - rows * h / 2 : 1064;
    art.forEach(({ image, source, rotate }, i) => {
      const row = Math.floor(i / columns);
      const count = Math.min(columns, art.length - row * columns);
      const x = pair ? (i ? 648 : 432) : 540 + (i % columns - (count - 1) / 2) * w;
      const y = top + h * (row + 0.5);
      const scale = Math.min((w - 18) / source[2], (h - 10) / source[3]);
      const width = source[2] * scale, height = source[3] * scale;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(clamp(rotate, -9, 9) * Math.PI / 180);
      ctx.shadowColor = "#50432225";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      ctx.drawImage(image, ...source, -width / 2, -height / 2, width, height);
      ctx.restore();
    });
  }

  function drawCardInk(ctx, marks, bottom) {
    if (!marks.length) return;
    const width = 870, height = bottom - 255;
    const frame = markFrame(marks, width, height, height);
    const strokes = marks.filter(stroke => stroke?.p?.length);
    const sizes = strokes.map(stroke => width * markScale(stroke, frame));
    // Center the ink itself. A small sketch at the foot of a long sheet should
    // not end up next to the signature or outside the image.
    let top = Infinity, end = -Infinity, left = Infinity, right = -Infinity;
    strokes.forEach((stroke, i) => {
      for (const [x, y] of stroke.p) {
        left = Math.min(left, (x - 0.5) * sizes[i]);
        right = Math.max(right, (x - 0.5) * sizes[i]);
        top = Math.min(top, y * sizes[i]);
        end = Math.max(end, y * sizes[i]);
      }
    });
    const zoom = Math.min(3, width / Math.max(1, right - left), height / Math.max(1, end - top));
    strokes.forEach((stroke, i) => {
      const size = sizes[i] * zoom;
      ctx.save();
      ctx.translate(540 - (size + zoom * (left + right)) / 2, 230 + (height - zoom * (end + top)) / 2);
      drawMark(ctx, stroke, size);
      ctx.restore();
    });
  }

  async function exportCurrentDay() {
    syncEntryFromForm();
    const entry = capturePageGroup(currentEntry());
    const key = state.selectedDate;
    const canvas = $("#shareCanvas"), ctx = canvas.getContext("2d");
    const photo = entry.stickers.find(item => item.type === "photo")?.photo || entry.photos[0]?.src;
    const text = entry.text || [...moduleTexts(entry.week), ...moduleTexts(entry.modules), entry.focus].filter(Boolean).join("\n");
    const marks = entry.marks?.left?.length ? entry.marks.left : entry.marks?.right || [];
    const decorations = cardDecorations(entry.stickers);
    const dialog = $("#shareDialog"), option = $("#cardShowArt"), save = $("#saveCard");
    const summary = $("#cardSummary");
    const art = await loadCardArt(decorations);
    let image;
    if (/^data:image\/(jpeg|png|webp|gif);base64,/.test(photo)) {
      image = new Image();
      image.src = photo;
      try { await image.decode(); } catch { image = null; }
    }

    function paint() {
      const included = option.checked ? art : [];
      const bottom = included.length ? 1050 : 1240;
      ctx.fillStyle = "#faf7ed";
      ctx.fillRect(0, 0, 1080, 1440);
      ctx.fillStyle = "#d7cebc";
      for (let y = 50; y < 1420; y += 36) for (let x = 50; x < 1050; x += 36) ctx.fillRect(x, y, 2, 2);
      ctx.fillStyle = "#344b3f";
      ctx.font = "48px Baskerville,serif";
      ctx.fillText("开页    OpenPages", 90, 1340);
      ctx.font = "bold 66px 'Songti SC',serif";
      ctx.fillText(entry.title || key, 90, 165, 895);
      let y = 288;
      const parts = ["标题"];
      if (image) {
        const maxHeight = text ? (included.length ? 455 : 625) : bottom - 255;
        const scale = Math.min(900 / image.width, maxHeight / image.height);
        ctx.drawImage(image, (1080 - image.width * scale) / 2, 230, image.width * scale, image.height * scale);
        y += image.height * scale + 45;
        parts.push("首张照片");
      }
      if (text) {
        parts.push("文字摘录");
        ctx.font = "47px 'Kaiti SC',serif";
        let line = "";
        for (const ch of text) {
          if (ch === "\n" || ctx.measureText(line + ch).width > 895) {
            if (y + 82 > bottom) {
              line = [...line].slice(0, -1).join("") + "…";
              break;
            }
            ctx.fillText(line, 90, y);
            line = "";
            y += 82;
          }
          if (ch !== "\n") line += ch;
        }
        ctx.fillText(line, 90, y);
      } else if (!image && marks.length) {
        drawCardInk(ctx, marks, bottom);
        parts.push(entry.marks.left?.length ? "左页手写" : "右页手写");
      }
      drawCardArt(ctx, included, parts.length === 1);
      if (included.length) parts.push(included.length + " 枚贴纸");
      const empty = parts.length === 1 && (!entry.title || isDefaultDayTitle(entry.title));
      const missed = (photo && !image) || art.length < decorations.length;
      summary.textContent = empty
        ? (art.length ? "勾选贴纸后即可保存这张卡片。" : "这页还没有可摘录的内容。可加入正文、照片、手写或装饰贴纸。")
        : parts.join(" · ") + "。只保存下图，请先检查隐私。";
      if (missed) summary.textContent += " 部分图片未能载入，请重试。";
      save.hidden = empty;
      if (empty) save.removeAttribute("href");
      else save.href = canvas.toDataURL("image/png");
    }

    $("#cardArtOption").hidden = !art.length;
    option.checked = true;
    option.onchange = paint;
    dialog.onclose = () => { option.onchange = null; };
    save.download = "OpenPages-" + key + ".png";
    $("#cardCopyStatus").hidden = true;
    paint();
    if (!dialog.open) dialog.showModal();
  }


  function downloadText(content, filename, type = "text/plain;charset=utf-8") {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  function exportCurrentDayMarkdown() {
    syncEntryFromForm();
    const entry = currentEntry();
    const lines = [
      "---",
      `date: ${state.selectedDate}`,
      `title: ${JSON.stringify(entry.title)}`,
      ...(MOOD_LABELS[entry.mood] ? [`mood: ${MOOD_LABELS[entry.mood]}`] : []),
      `mode: ${entry.mode || "daily"}`,
      `tags: [${entry.tags.map((tag) => JSON.stringify(tag)).join(", ")}]`,
      "---",
      "",
      `# ${entry.title}`,
      "",
    ];
    if (entry.focus) lines.push(`> 今日重点：${entry.focus}`, "");
    if (entry.text) lines.push(entry.text, "");
    const plans = [...moduleTexts(entry.week), ...moduleTexts(entry.modules)];
    if (plans.length) lines.push("## 页面记录", "", ...plans.map((line) => "- " + line), "");
    if (entry.bullets.length) {
      lines.push("## 子弹记录", "");
      entry.bullets.forEach((bullet) => {
        lines.push(`${bullet.done ? "- [x]" : "- [ ]"} ${bulletMarker(bullet.type)} ${bullet.text}`);
      });
      lines.push("");
    }
    if (entry.tasks.length) {
      lines.push("## 待办", "");
      entry.tasks.forEach((task) => lines.push(`- [${task.done ? "x" : " "}] ${task.text}`));
      lines.push("");
    }
    if (entry.fragments.length) {
      lines.push("## 灵感便签", "", ...entry.fragments.map((fragment) => `- ${fragment.text}`), "");
    }
    if (entry.photos.length) {
      lines.push("## 图片旁白", "", ...entry.photos.map((photo) => `- ${photo.caption || photo.name || "未命名图片"}`), "");
    }
    lines.push("---", "由开页导出。照片和手写在完整备份里。", "");
    downloadText(lines.join("\n"), `openpages-${state.selectedDate}.md`, "text/markdown;charset=utf-8");
    notify("已导出当前页文字");
  }

  function printCurrentDay() {
    syncEntryFromForm();
    closeMobilePanel();
    elements.body.classList.add("is-printing-day");
    const cleanup = () => elements.body.classList.remove("is-printing-day");
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
    window.setTimeout(cleanup, 1200);
  }

  async function copyProjectLink(event) {
    // Never include the notebook ID, query or fragment when sharing the app.
    const url = /^https?:$/.test(window.location.protocol) && !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)
      ? window.location.origin + window.location.pathname
      : "https://chennancy596.github.io/openpages/";
    const card = event?.currentTarget?.id === "cardSiteLink";
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      const input = document.createElement("input");
      input.value = url;
      input.readOnly = true;
      input.style.position = "fixed";
      input.style.opacity = "0";
      (card ? $("#shareDialog") : document.body).append(input);
      try {
        input.select();
        copied = document.execCommand("copy");
      } catch {
        // The address will be shown for manual copying.
      } finally {
        input.remove();
      }
    }
    const message = copied ? "已复制开页网址，不含日记内容" : "请手动复制 " + url;
    if (!card) return notify(message);
    const status = $("#cardCopyStatus");
    status.textContent = message;
    status.hidden = false;
  }

  function bindSharingControls() {
    elements.exportMarkdownButton.addEventListener("click", exportCurrentDayMarkdown);
    elements.printDayButton.addEventListener("click", printCurrentDay);
    elements.exportDayButton.addEventListener("click", exportCurrentDay);
    elements.installAppButton.addEventListener("click", installApp);
    elements.copyShareLinkButton.addEventListener("click", copyProjectLink);
    $("#cardSiteLink").addEventListener("click", copyProjectLink);
  }

  return {
    bindSharingControls, cardDecorations, drawCardInk, copyProjectLink,
  };
})();
