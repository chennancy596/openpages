// This path must work without rendering the malformed record in the editor.
// Rescue plain text only. Never insert stored HTML into the recovery dialog.
function rescueText(raw) {
  const entries = {};
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return entries; }
  if (!isRecord(parsed?.entries)) return entries;
  for (const [key, day] of Object.entries(parsed.entries)) {
    if (!validBackupDate(key) || !isRecord(day)) continue;
    const groups = Array.isArray(day.pageGroups) ? day.pageGroups : [];
    const parts = new Set();
    for (const page of [day, ...groups]) {
      if (!isRecord(page)) continue;
      const text = [page.title, page.text || page.html, page.focus, ...Object.values(page.drafts || {})]
        .filter(value => typeof value === "string" && value.trim()).join("\n");
      if (text) parts.add(text);
    }
    if (parts.size) entries[key] = { text: [...parts].join("\n\n") };
  }
  return entries;
}

function showJournalRecovery(dialog) {
  journalReadBlocked = true;
  const options = dialog.querySelector("#recoveryOptions");
  options.hidden = false;
  let raw;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch {
    options.textContent = "无法读取本机存储。请检查浏览器权限后重试，当前已停止保存。";
    return;
  }
  if (raw === null) return;
  const message = document.createElement("p");
  message.textContent = "已停止写入。原始文件含私人记录，可能仅有图片和手写的本机索引。请保留此浏览器的数据。";
  const link = document.createElement("a");
  link.download = "开页-原始记录.json";
  link.href = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
  link.textContent = "下载原始记录";
  options.append(message, link);
  const entries = rescueText(raw);
  const days = Object.keys(entries).sort();
  if (!days.length) return;

  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "只读查看可提取的正文 · " + days.length + " 天";
  const preview = document.createElement("pre");
  details.addEventListener("toggle", () => {
    preview.textContent = details.open ? days.map(day => day + "\n" + entries[day].text).join("\n\n") : "";
  });
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "wide-button";
  copy.textContent = "将这些文字另存为新册";
  const notice = document.createElement("p");
  notice.role = "status";
  copy.onclick = () => {
    try {
      const snapshot = { version: 1, entries, selectedDate: days.at(-1) };
      const book = journalNotebooks.restoreCopy("找回的文字", JSON.stringify(snapshot));
      copy.disabled = true;
      const visit = document.createElement("a");
      visit.href = "?book=" + encodeURIComponent(book.id);
      visit.textContent = "打开「" + book.name + "」";
      notice.replaceChildren(visit);
    } catch {
      notice.textContent = "无法另存，请检查可用空间，或先复制文字和下载原始记录。";
    }
  };
  details.append(summary, preview, copy, notice);
  options.append(details);
}
