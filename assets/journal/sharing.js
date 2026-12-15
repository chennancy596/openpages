function downloadFile(content, filename, type) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([content], { type }));
  link.href = url;
  link.download = filename;
  document.body.append(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Let the browser start reading the blob before releasing it.
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function downloadJson(payload, filename) {
  const json = JSON.stringify(payload, null, 2);
  downloadFile(json, filename, "application/json");
  return json;
}

// CSS decorations use a local sprite (scripts/build-card-stickers.cjs).
// Never rasterize the editor DOM: it may also contain private, unfinished work.
const journalSharing = (() => {
  function cardDecorations(stickers) {
    const types = Object.keys(STICKERS);
    return stickers.flatMap(sticker => {
      if (sticker.type === "photo") return [];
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

  // Project only the current spread. Do not copy history, unfinished fields,
  // filenames or private ticket data to the preview.
  function cardChoices(entry) {
    const text = entry.text.trim();
    const photos = [...new Set([
      ...entry.stickers.filter(item => item.type === "photo").map(item => item.photo),
      ...entry.photos.map(item => item.src),
    ].filter(Boolean))];
    const choices = [];
    photos.forEach((image, index) => {
      const label = photos.length > 1 ? `照片 ${index + 1} / ${photos.length}` : "照片";
      if (text) choices.push({ label: label + " 和正文", image, text });
      choices.push({ label, image });
    });
    if (text) choices.push({ label: "正文", text });
    const { marks } = entry;
    const right = Array.isArray(marks) ? marks : marks?.right;
    if (marks?.left?.length) choices.push({ label: "左页手写", marks: marks.left });
    if (right?.length) choices.push({ label: "右页手写", marks: right });
    if (entry.strokes?.length || entry.ink) choices.push({ label: "手写画布", image: entry.strokes?.length ? elements.inkCanvas : entry.ink });
    const notes = [...moduleTexts(entry.week), ...moduleTexts(entry.modules), entry.focus].filter(Boolean);
    if (notes.length) choices.push({ label: "内页记录", text: notes.join("\n") });
    if (!choices.length) choices.push({ label: "" });
    return choices;
  }

  async function cardImage(source) {
    if (!source || typeof source !== "string") return source;
    if (!/^data:image\/(jpeg|png|webp|gif);base64,/.test(source)) return null;
    const image = new Image();
    image.src = source;
    try { await image.decode(); } catch { return null; }
    return image;
  }

  // Never split an emoji or an accented character between lines.
  function drawExcerpt(ctx, text, y, bottom) {
    ctx.font = "47px 'Kaiti SC',serif";
    const clusters = typeof Intl.Segmenter === "function"
      ? new Intl.Segmenter("zh", { granularity: "grapheme" }).segment(text) : text;
    let line = [];
    for (const segment of clusters) {
      const ch = segment.segment ?? segment;
      if (ch === "\n" || ctx.measureText(line.join("") + ch).width > 895) {
        if (y + 82 > bottom) {
          while (line.length && ctx.measureText(line.join("") + "…").width > 895) line.pop();
          ctx.fillText(line.join("") + "…", 90, y);
          return true;
        }
        ctx.fillText(line.join(""), 90, y);
        line = [];
        y += 82;
      }
      if (ch !== "\n") line.push(ch);
    }
    ctx.fillText(line.join(""), 90, y);
    return false;
  }

  function drawCard(ctx, title, choice, image, art) {
    const bottom = art.length ? 1050 : 1240;
    ctx.fillStyle = "#faf7ed";
    ctx.fillRect(0, 0, 1080, 1440);
    ctx.fillStyle = "#d7cebc";
    for (let y = 50; y < 1420; y += 36) for (let x = 50; x < 1050; x += 36) ctx.fillRect(x, y, 2, 2);
    ctx.fillStyle = "#344b3f";
    ctx.font = "48px Baskerville,serif";
    ctx.fillText("开页    OpenPages", 90, 1340);
    ctx.font = "bold 66px 'Songti SC',serif";
    ctx.fillText(title, 90, 165, 895);
    let y = 288;
    if (image) {
      const maxHeight = choice.text ? (art.length ? 455 : 625) : bottom - 255;
      const scale = Math.min(900 / image.width, maxHeight / image.height);
      ctx.drawImage(image, (1080 - image.width * scale) / 2, 230, image.width * scale, image.height * scale);
      y += image.height * scale + 45;
    }
    if (choice.marks) drawCardInk(ctx, choice.marks, bottom);
    drawCardArt(ctx, art, !choice.label);
    return choice.text && drawExcerpt(ctx, choice.text, y, bottom);
  }

  function exportCurrentDay() {
    settlePageTurn();
    syncEntryFromForm();
    const entry = currentEntry();
    const key = state.selectedDate;
    const title = entry.title || key;
    const choices = cardChoices(entry);
    const decorations = cardDecorations(entry.stickers);
    const art = loadCardArt(decorations).catch(() => []);
    const canvas = $("#shareCanvas"), ctx = canvas.getContext("2d");
    if (!ctx) return notify("暂时无法生成分享卡，请导出当前页文字或备份");
    const dialog = $("#shareDialog"), option = $("#cardShowArt"), save = $("#saveCard");
    const summary = $("#cardSummary"), content = $("#cardContent");
    let revision = 0;
    let url;
    function discard() {
      revision++;
      if (url) URL.revokeObjectURL(url);
      url = null;
      save.hidden = true;
      save.removeAttribute("href");
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }

    async function paint() {
      discard();
      const request = revision;
      const choice = choices[content.selectedIndex];
      summary.textContent = "正在生成预览…";
      try {
        const [image, included] = await Promise.all([cardImage(choice.image), option.checked ? art : []]);
        // The selection may have changed while a large photograph was decoding.
        if (request !== revision || !dialog.open) return;
        if (choice.image && !image) {
          summary.textContent = "图片未能载入，请换一项或重新打开分享卡。";
          return;
        }
        const truncated = drawCard(ctx, title, choice, image, included);
        const parts = ["标题", choice.label, included.length && included.length + " 枚贴纸"].filter(Boolean);
        const empty = parts.length === 1 && (!entry.title || isDefaultDayTitle(title));
        const missed = option.checked && included.length < decorations.length;
        summary.textContent = empty
          ? (decorations.length && !option.checked ? "勾选贴纸后即可保存这张卡片。" : "这页还没有可摘录的内容。可加入正文、照片、手写或装饰贴纸。")
          : parts.join(" · ") + "。" + (truncated ? "文字仅显示开头，导出全文请用「导出当前页文字」。" : "仅保存下图，请检查隐私。");
        if (missed) summary.textContent += " 部分贴纸未能载入，请重试。";
        if (empty) return;
        canvas.toBlob(blob => {
          if (request !== revision || !dialog.open) return;
          if (!blob) {
            summary.textContent = "图片生成失败，请重试。";
            return;
          }
          url = URL.createObjectURL(blob);
          save.href = url;
          save.hidden = false;
        }, "image/png");
      } catch {
        if (request === revision) summary.textContent = "图片生成失败，请重试。";
      }
    }

    content.replaceChildren(...choices.map(({ label }, index) => new Option(label, String(index))));
    $("#cardContentOption").hidden = choices.length === 1;
    $("#cardArtOption").hidden = !decorations.length;
    option.checked = true;
    content.selectedIndex = 0;
    option.onchange = content.onchange = paint;
    dialog.onclose = () => {
      discard();
      option.onchange = content.onchange = dialog.onclose = null;
      content.replaceChildren();
    };
    save.download = "OpenPages-" + key + ".png";
    $("#cardCopyStatus").hidden = true;
    if (!dialog.open) dialog.showModal();
    paint();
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
    const tasks = entry.tasks.filter(isUserTask);
    if (tasks.length) {
      lines.push("## 待办", "");
      tasks.forEach((task) => lines.push(`- [${task.done ? "x" : " "}] ${task.text}`));
      lines.push("");
    }
    if (entry.fragments.length) {
      lines.push("## 灵感便签", "", ...entry.fragments.map((fragment) => `- ${fragment.text}`), "");
    }
    if (entry.photos.length) {
      lines.push("## 图片旁白", "", ...entry.photos.map((photo) => `- ${photo.caption || photo.name || "未命名图片"}`), "");
    }
    lines.push("---", "仅导出当前页文字。照片、手写和未提交的草稿请另存整本备份。", "");
    downloadFile(lines.join("\n"), `openpages-${state.selectedDate}.md`, "text/markdown;charset=utf-8");
    notify("已导出本页文字，不含照片、手写和未提交的草稿");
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
    const dialog = card && $("#shareDialog");
    const session = dialog?.onclose;
    const cancelled = () => card && (dialog.open === false || session !== dialog.onclose);
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      if (cancelled()) return;
      const input = document.createElement("input");
      input.value = url;
      input.readOnly = true;
      input.style.position = "fixed";
      input.style.opacity = "0";
      const focus = document.activeElement;
      (dialog || document.body).append(input);
      try {
        input.select();
        copied = document.execCommand("copy");
      } catch {
        // The address will be shown for manual copying.
      } finally {
        input.remove();
        focus?.focus?.({ preventScroll: true });
      }
    }
    if (cancelled()) return;
    const message = copied ? "已复制开页网址，不含日记内容" : "请手动复制 " + url;
    if (!card) {
      if (copied) notify(message);
      else window.prompt("请选择并复制开页网址，不含手帐内容", url);
      return;
    }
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
