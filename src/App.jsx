import { useCallback, useEffect, useRef, useState } from "react";
import "./styles/base.css";
import { createDecorationInstance, todayKey } from "./data/schema.js";
import { saveEntry, getEntry, getEntriesByDate, getAllEntries, exportAllAsJSON, importFromJSON } from "./store/db.js";
import CalendarView from "./views/CalendarView.jsx";
import DiaryPage from "./views/DiaryPage.jsx";
import TimelineView from "./views/TimelineView.jsx";
import SettingsView from "./views/SettingsView.jsx";
import MaterialDrawer from "./components/MaterialDrawer.jsx";

const views = [
  ["diary", "日记本"],
  ["calendar", "月历"],
  ["timeline", "回顾"],
  ["settings", "备份"],
];

function calendarEntries(date) {
  const first = new Date(`${date.slice(0, 7)}-01T00:00:00`);
  first.setDate(1 - ((first.getDay() + 6) % 7));
  const last = new Date(first);
  last.setDate(first.getDate() + 41);
  return getEntriesByDate(todayKey(first), todayKey(last));
}

export default function App() {
  const [view, setView] = useState("diary");
  const [selectedDate, setSelectedDate] = useState(todayKey);
  const [entry, setEntry] = useState(null);
  const [entries, setEntries] = useState([]);
  const [busy, setBusy] = useState(false);
  const [navigating, setNavigating] = useState(false);
  const navigation = useRef(0);
  const draft = useRef(null);
  const pending = useRef(null);
  const autosave = useRef(null);
  const title = views.find(([key]) => key === view)[1];

  // Never replace the editor with an old snapshot when a write finishes.
  const saveDraft = useCallback(() => {
    window.clearTimeout(autosave.current);
    const snapshot = draft.current;
    if (!snapshot) return true;
    if (pending.current?.snapshot === snapshot) return pending.current.promise;
    const promise = saveEntry(snapshot).then(() => {
      if (draft.current === snapshot) draft.current = null;
      return true;
    }).catch(() => {
      if (draft.current === snapshot) window.alert("日页未能保存，内容仍在本页。请检查本机存储空间后重试。");
      return false;
    }).finally(() => {
      if (pending.current?.snapshot === snapshot) pending.current = null;
    });
    pending.current = { snapshot, promise };
    return promise;
  }, []);

  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden) saveDraft();
    }
    window.addEventListener("pagehide", saveDraft);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearTimeout(autosave.current);
      window.removeEventListener("pagehide", saveDraft);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [saveDraft]);

  function edit(next, immediate = false) {
    draft.current = next;
    setEntry(next);
    if (immediate) return saveDraft();
    window.clearTimeout(autosave.current);
    autosave.current = window.setTimeout(saveDraft, 500);
  }

  async function navigate(nextView, date = selectedDate) {
    if (!date || busy) return;
    const token = ++navigation.current;
    setNavigating(true);
    try {
      if (!await saveDraft() || navigation.current !== token) return;
      const page = entry?.date === date ? entry : await getEntry(date);
      let list = [];
      if (nextView === "calendar") list = await calendarEntries(date);
      if (nextView === "timeline") list = await getAllEntries();
      if (navigation.current !== token) return;
      setSelectedDate(date);
      setEntry(page);
      setEntries(list);
      setView(nextView);
    } catch {
      if (navigation.current === token) window.alert("无法读取日页，请检查本机存储权限后重试。");
    } finally {
      if (navigation.current === token) setNavigating(false);
    }
  }

  useEffect(() => {
    navigate("diary");
    return () => { navigation.current++; };
  }, []);

  function handleSelectDate(date) {
    return navigate("diary", date);
  }

  function handleAddMaterial(materialId, type) {
    const decoration = createDecorationInstance(materialId, type);
    edit({ ...entry, decorations: [...(entry.decorations || []), decoration] }, true);
  }

  async function handleImages(loadImages) {
    setBusy(true);
    try {
      const images = await loadImages();
      edit({ ...entry, images: [...(entry.images || []), ...images] }, true);
    } catch {
      window.alert("照片读取失败，请重新选择。");
    } finally {
      setBusy(false);
    }
  }

  async function handleExport() {
    setBusy(true);
    try {
      if (!await saveDraft()) return;
      const text = await exportAllAsJSON();
      const blob = new Blob([text], { type: "application/json" });
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `techo-openpages-${todayKey()}.json`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      window.alert("无法导出备份，请重试。");
    } finally {
      setBusy(false);
    }
  }

  async function handleImport(file) {
    if (!file || !window.confirm("导入将覆盖同一天的日页。确定继续吗？")) return;
    setBusy(true);
    try {
      if (!await saveDraft()) return;
      await importFromJSON(await file.text());
      setEntry(null);
    } catch {
      window.alert("导入失败，原有记录已保留。请检查备份格式和存储空间。");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="techo-shell" inert={busy ? "" : undefined} aria-busy={busy || navigating}>
      <aside className="ring-sidebar">
        <h1 className="title-mincho">Techō</h1>
        <p>本地优先电子手帐</p>
        <nav>
          {views.map(([key, label]) => (
            <button key={key} className={view === key ? "is-active" : ""} onClick={() => navigate(key)}>
              {label}
            </button>
          ))}
        </nav>
        <input type="date" value={selectedDate} onChange={(event) => handleSelectDate(event.target.value)} />
      </aside>

      <section className="paper-stack" aria-label={title} inert={navigating ? "" : undefined}>
        {view === "diary" && entry && (
          <>
            <DiaryPage key={entry.date} entry={entry} onChange={edit} onSave={saveDraft} onImages={handleImages} />
            <MaterialDrawer onAddMaterial={handleAddMaterial} onStamp={(stampId) => edit({ ...entry, stampId }, true)} />
          </>
        )}
        {view === "calendar" && <CalendarView entries={entries} selectedDate={selectedDate} onSelectDate={handleSelectDate} />}
        {view === "timeline" && <TimelineView entries={entries} onSelectDate={handleSelectDate} />}
        {view === "settings" && <SettingsView onExport={handleExport} onImport={handleImport} />}
      </section>
    </main>
  );
}
