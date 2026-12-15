const journalHealth = (() => {
  function renderMetrics() {
    const metrics = currentEntry().metrics;
    elements.energyRange.value = metrics.energy;
    elements.stressRange.value = metrics.stress;
    elements.sleepRange.value = metrics.sleep;
    elements.energyValue.textContent = metrics.energy;
    elements.stressValue.textContent = metrics.stress;
    elements.sleepValue.textContent = metrics.sleep;
  }

  function updateMetric(name, value) {
    currentEntry().metrics[name] = Number(value);
    renderMetrics();
    reviewPanel.renderSearch();
    persistState();
  }

  function renderHealth() {
    const summary = state.health?.summaries?.[state.selectedDate] || null;
    const connected = Boolean(state.health?.connection?.connected);
    elements.healthSourceLabel.textContent = summary ? state.health.source || "健康数据" : connected ? "已连接" : "未连接";
    if (!summary) {
      elements.healthGrid.innerHTML = `<div class="health-empty"><strong>${connected ? "这一天暂无数据" : "连接手机健康后显示"}</strong><span>${connected ? "下次同步会继续补齐授权范围内的摘要。" : "步数、活动能量、距离、睡眠和平均心率会按日期进入手帐。"}</span></div>`;
      return;
    }
    const items = [
      ["步数", Number.isFinite(summary.steps) ? Math.round(summary.steps).toLocaleString("zh-CN") : "--", "steps"],
      ["活动能量", Number.isFinite(summary.activeEnergy) ? `${Math.round(summary.activeEnergy)} kcal` : "--", "energy"],
      ["步行距离", Number.isFinite(summary.distance) ? `${(summary.distance / 1000).toFixed(2)} km` : "--", "distance"],
      ["睡眠", Number.isFinite(summary.sleepHours) ? `${summary.sleepHours.toFixed(1)} h` : "--", "sleep"],
      ["平均心率", Number.isFinite(summary.heartRateAvg) ? `${Math.round(summary.heartRateAvg)} bpm` : "--", "heart"],
    ];
    elements.healthGrid.innerHTML = items
      .map(([label, value, kind]) => `<span data-kind="${kind}"><strong>${value}</strong>${label}</span>`)
      .join("");
  }

  function getNativeHealthBridge() {
    return window.OpenPagesNativeHealth || null;
  }

  function nativeHealthSource(platform) {
    return platform === "ios" ? "Apple 健康" : platform === "android" ? "Health Connect" : "手机健康";
  }

  function renderHealthConnection() {
    if (!elements.healthConnectionState) return;
    const bridge = getNativeHealthBridge();
    const connection = state.health?.connection || null;
    const connected = Boolean(connection?.connected);
    const platform = connection?.platform || bridge?.platform || "web";
    const source = nativeHealthSource(platform);

    elements.healthConnectionState.textContent = connected ? `已连接 ${source}` : bridge?.isNative ? "等待系统授权" : "需手机安装版";
    elements.healthConnectionCopy.textContent = connected
      ? `已允许 OpenPages 读取日摘要。最近同步：${connection.lastSync ? new Date(connection.lastSync).toLocaleString("zh-CN") : "尚未同步"}`
      : bridge?.isNative
        ? `点击后由系统显示 ${source} 的逐项授权页；OpenPages 只请求步数、活动能量、距离、睡眠和心率。`
        : "系统授权仅在手机和平板安装版开放。网页可从备份或 Apple 健康 XML 恢复摘要。";
    elements.connectHealthButton.hidden = connected;
    elements.connectHealthButton.disabled = !bridge?.isNative;
    const connectLabel = elements.connectHealthButton.querySelector("span");
    if (connectLabel) connectLabel.textContent = bridge?.isNative ? `连接${source}` : "请在手机端连接";
    elements.syncHealthButton.hidden = !connected;
    elements.manageHealthButton.hidden = !(connected && platform === "android");
  }

  function renderPlusPanel() {
    if (!elements.healthWeeklyReportButton) return;
    const hasRecentHealth = recentDateKeys(state.selectedDate, 7).some((key) => Boolean(state.health?.summaries?.[key]));
    elements.healthWeeklyReportButton.disabled = !hasRecentHealth;
  }

  function recentDateKeys(endKey, count) {
    const end = parseDate(endKey);
    return Array.from({ length: count }, (_, offset) => {
      const date = new Date(end);
      date.setDate(end.getDate() - offset);
      return toDateKey(date);
    });
  }

  function generateHealthWeeklyReport() {
    const keys = recentDateKeys(state.selectedDate, 7);
    const summaries = keys.map((key) => state.health?.summaries?.[key]).filter(Boolean);
    if (!summaries.length) {
      notify("最近七天还没有健康摘要");
      return;
    }
    const average = (field) => {
      const values = summaries.map((summary) => Number(summary[field] || 0)).filter((value) => value > 0);
      return values.length ? values.reduce((total, value) => total + value, 0) / values.length : 0;
    };
    const total = (field) => summaries.reduce((sum, summary) => sum + Number(summary[field] || 0), 0);
    const items = [];
    if (average("steps")) items.push(`日均步数 ${Math.round(average("steps")).toLocaleString("zh-CN")} 步`);
    if (total("activeEnergy")) items.push(`活动能量 ${Math.round(total("activeEnergy"))} kcal`);
    if (total("distance")) items.push(`步行距离 ${(total("distance") / 1000).toFixed(1)} km`);
    if (average("sleepHours")) items.push(`平均睡眠 ${average("sleepHours").toFixed(1)} 小时`);
    if (average("heartRateAvg")) items.push(`平均心率 ${Math.round(average("heartRateAvg"))} bpm`);
    const startLabel = formatDateLabel(keys[keys.length - 1]);
    const endLabel = formatDateLabel(keys[0]);
    // The settings drawer makes the workspace inert. Return to the text
    // leaf, then append after any previous selection using native undo.
    closeMobilePanel();
    if (activeTool !== "type") setTool("type");
    setMobilePage("write");
    const editor = elements.journalEditor;
    editor.focus({ preventScroll: true });
    if (document.activeElement !== editor) return notify("无法定位正文，请回到文字页重试");
    window.getSelection().collapse(editor, editor.childNodes.length);
    const before = editor.innerHTML;
    insertEditorHtml(`<h3>七日健康回顾</h3><p>${escapeHtml(startLabel)} - ${escapeHtml(endLabel)}</p><ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul><p>身体给我的提醒：</p>`);
    notify(editor.innerHTML === before ? "未能插入回顾，请回到文字页重试" : "七日健康回顾已加入当前页");
  }

  async function requestNativeHealthAccess() {
    const bridge = getNativeHealthBridge();
    if (!bridge?.isNative) {
      elements.healthImportStatus.textContent = "当前是网页或桌面预览。请在手机安装版中点击连接，系统才会显示健康授权。";
      notify("手机安装版才能请求系统健康授权");
      return;
    }

    const plugin = bridge.plugin;
    elements.connectHealthButton.disabled = true;
    elements.healthImportStatus.textContent = "正在检查系统健康服务…";
    try {
      const availability = await plugin.isAvailable();
      if (!availability.available) throw new Error(availability.reason || "当前设备不支持健康服务");
      await plugin.requestAuthorization({
        read: ["steps", "calories", "distance", "sleep", "heartRate"],
        write: [],
      });
      state.health = state.health || { summaries: {}, source: "", connection: null };
      state.health.connection = {
        connected: true,
        platform: bridge.platform,
        connectedAt: new Date().toISOString(),
        lastSync: null,
      };
      state.health.source = nativeHealthSource(bridge.platform);
      persistState();
      renderHealthConnection();
      await syncNativeHealth();
    } catch (error) {
      elements.healthImportStatus.textContent = `未能连接：${error?.message || "请检查系统授权"}`;
      notify("健康连接未完成");
    } finally {
      elements.connectHealthButton.disabled = false;
    }
  }

  function mergeAggregatedHealthSamples(summaries, samples, field, transform = (value) => value) {
    (samples || []).forEach((sample) => {
      const date = new Date(sample.startDate);
      if (Number.isNaN(date.getTime())) return;
      const key = toDateKey(date);
      summaries[key] = summaries[key] || {};
      summaries[key][field] = transform(Number(sample.value || 0), sample.unit);
      summaries[key].syncedAt = new Date().toISOString();
    });
  }

  async function syncNativeHealth({ silent = false } = {}) {
    const bridge = getNativeHealthBridge();
    if (!bridge?.isNative || !state.health?.connection?.connected) return;
    const plugin = bridge.plugin;
    const end = new Date();
    end.setHours(24, 0, 0, 0);
    const start = new Date(end);
    start.setDate(start.getDate() - 31);
    const range = { startDate: start.toISOString(), endDate: end.toISOString() };

    elements.syncHealthButton.disabled = true;
    elements.healthImportStatus.textContent = "正在同步最近 30 天的健康摘要…";
    try {
      const requests = await Promise.allSettled([
        plugin.queryAggregated({ dataType: "steps", bucket: "day", aggregation: "sum", ...range }),
        plugin.queryAggregated({ dataType: "calories", bucket: "day", aggregation: "sum", ...range }),
        plugin.queryAggregated({ dataType: "distance", bucket: "day", aggregation: "sum", ...range }),
        plugin.queryAggregated({ dataType: "heartRate", bucket: "day", aggregation: "average", ...range }),
        plugin.readSamples({ dataType: "sleep", limit: 2000, ascending: true, ...range }),
      ]);
      const fulfilled = requests.filter((result) => result.status === "fulfilled");
      if (!fulfilled.length) throw requests[0]?.reason || new Error("没有可读取的数据");

      const summaries = { ...(state.health.summaries || {}) };
      if (requests[0].status === "fulfilled") mergeAggregatedHealthSamples(summaries, requests[0].value.samples, "steps", Math.round);
      if (requests[1].status === "fulfilled") mergeAggregatedHealthSamples(summaries, requests[1].value.samples, "activeEnergy");
      if (requests[2].status === "fulfilled") mergeAggregatedHealthSamples(summaries, requests[2].value.samples, "distance");
      if (requests[3].status === "fulfilled") mergeAggregatedHealthSamples(summaries, requests[3].value.samples, "heartRateAvg");
      if (requests[4].status === "fulfilled") {
        const refreshedSleepDays = new Set();
        requests[4].value.samples.forEach((sample) => {
          if (["awake", "inBed"].includes(sample.sleepState)) return;
          const date = new Date(sample.startDate);
          if (Number.isNaN(date.getTime())) return;
          const key = toDateKey(date);
          const minutes = sample.unit === "hour" ? Number(sample.value || 0) * 60 : Number(sample.value || 0);
          summaries[key] = summaries[key] || {};
          if (!refreshedSleepDays.has(key)) {
            summaries[key].sleepHours = 0;
            refreshedSleepDays.add(key);
          }
          summaries[key].sleepHours = (summaries[key].sleepHours || 0) + minutes / 60;
          summaries[key].syncedAt = new Date().toISOString();
        });
      }

      state.health.summaries = summaries;
      state.health.source = nativeHealthSource(bridge.platform);
      state.health.connection.lastSync = new Date().toISOString();
      renderHealth();
      renderHealthConnection();
      scheduleStats();
      reviewPanel.renderSearch();
      renderPlusPanel();
      persistState();
      elements.healthImportStatus.textContent = `已从 ${state.health.source} 同步最近 30 天；数据只保存在 OpenPages 本地。`;
      if (!silent) notify("健康摘要已同步");
    } catch (error) {
      elements.healthImportStatus.textContent = `同步失败：${error?.message || "请确认授权范围"}`;
      if (!silent) notify("健康同步失败");
    } finally {
      elements.syncHealthButton.disabled = false;
    }
  }

  async function manageNativeHealthAccess() {
    const bridge = getNativeHealthBridge();
    if (!bridge?.isNative || bridge.platform !== "android") return;
    await bridge.plugin.openHealthConnectSettings();
  }

  function parseAppleDate(value) {
    if (!value) return null;
    const normalized = value.replace(/^(\d{4}-\d{2}-\d{2}) /, "$1T").replace(/ ([+-]\d{4})$/, "$1");
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function readAttributes(markup) {
    const attrs = {};
    markup.replace(/([A-Za-z0-9_:-]+)="([^"]*)"/g, (_, key, value) => {
      attrs[key] = value;
      return "";
    });
    return attrs;
  }

  // Only metrics actually present in the file may replace an earlier value.
  // Treat a recorded zero differently from a missing field.
  function readHealthXml(text) {
    if (!/<HealthData\b/.test(text) || !/<\/HealthData>\s*$/.test(text)) {
      throw new Error("Incomplete health export");
    }
    const days = {};
    const add = (key, field, value) => {
      const day = days[key] ??= {};
      day[field] = (day[field] ?? 0) + value;
    };
    for (const [record] of text.matchAll(/<Record\b[^>]*>/g)) {
      const attrs = readAttributes(record);
      const start = parseAppleDate(attrs.startDate);
      if (!start || !attrs.type) continue;
      const key = toDateKey(start);
      if (attrs.type === "HKCategoryTypeIdentifierSleepAnalysis") {
        const end = parseAppleDate(attrs.endDate);
        if (end > start && attrs.value?.includes("Asleep")) add(key, "sleepHours", (end - start) / 3600000);
        continue;
      }
      const value = Number(attrs.value);
      if (!attrs.value?.trim() || !Number.isFinite(value) || value < 0) continue;
      switch (attrs.type) {
        case "HKQuantityTypeIdentifierStepCount": add(key, "steps", value); break;
        case "HKQuantityTypeIdentifierActiveEnergyBurned": add(key, "activeEnergy", value); break;
        case "HKQuantityTypeIdentifierDistanceWalkingRunning":
          add(key, "distance", value * (attrs.unit === "mi" ? 1609.344 : attrs.unit === "km" ? 1000 : 1));
          break;
        case "HKQuantityTypeIdentifierHeartRate":
        case "HKQuantityTypeIdentifierRestingHeartRate":
          add(key, "heartRateSum", value);
          add(key, "heartRateCount", 1);
          break;
      }
    }
    for (const day of Object.values(days)) {
      if (!day.heartRateCount) continue;
      day.heartRateAvg = day.heartRateSum / day.heartRateCount;
      delete day.heartRateSum;
      delete day.heartRateCount;
    }
    return normalizeStoredHealth({ summaries: days }).summaries;
  }

  let previousImport = null;

  function commitHealth(previous, next) {
    if (!commitImportedField("health", previous, next)) return false;
    renderHealth();
    renderHealthConnection();
    scheduleStats();
    reviewPanel.renderSearch();
    renderPlusPanel();
    return true;
  }

  function undoHealthImport() {
    const undo = previousImport;
    const status = elements.healthImportStatus;
    if (!undo || state.health !== undo.after || JSON.stringify(state.health) !== undo.snapshot) {
      status.textContent = "健康摘要已再次更改，未覆盖新记录。";
    } else if (!commitHealth(undo.after, undo.before)) {
      status.textContent = "暂时无法撤销，请确认本册已保存并检查本机空间。";
      return;
    } else {
      status.textContent = "已撤销本次导入，恢复到导入前的摘要。";
    }
    previousImport = null;
    $("#undoHealthImport").hidden = true;
    elements.healthInput.focus();
  }

  function importAppleHealthXml(text, replace) {
    const incoming = readHealthXml(text);
    if (!Object.keys(incoming).length) return "没有找到支持的健康记录，已保留原有摘要。";
    const before = state.health;
    const existing = before.summaries;
    const summaries = replace ? {} : { ...existing };
    const importedAt = new Date().toISOString();
    const conflicts = [];
    let added = 0;
    let updated = 0;
    for (const [date, fields] of Object.entries(incoming)) {
      const old = existing[date];
      const changes = Object.keys(fields).filter(key => fields[key] !== old?.[key]);
      if (!replace && !changes.length) continue;
      if (!old) added++;
      else {
        updated++;
        if (changes.some(key => old[key] != null)) conflicts.push(date);
      }
      summaries[date] = { ...(replace ? {} : old), ...fields, importedAt };
    }
    if (!added && !updated) return "这些摘要与本册一致，已保留原有记录。";
    const other = Object.keys(existing).length - updated;
    const counts = `新增 ${added} 天，更新 ${updated} 天，${replace ? "移除" : "保留"} ${other} 天`;
    const warning = replace
      ? "将替换全部健康摘要，文件未包含的日期和指标也会移除。"
      : `${conflicts.slice(0, 3).join("、")} 等 ${conflicts.length} 天有同项数值冲突。仅替换文件里出现的指标。`;
    if ((replace || conflicts.length) && !confirm(`${warning}\n${counts}。确认导入？`)) {
      return "已取消导入，已保留原有摘要。";
    }
    const after = { ...before, source: "健康数据 XML", summaries };
    if (!commitHealth(before, after)) return "未能保存，已保留原有摘要。请检查本机空间及其他窗口。";
    previousImport = { before, after, snapshot: JSON.stringify(after) };
    $("#undoHealthImport").hidden = false;
    return `已导入健康摘要。${counts}。离开本册前可撤销本次导入。`;
  }

  async function handleHealthImport(file) {
    if (!file) return;
    const status = elements.healthImportStatus;
    const mode = $("#replaceHealth");
    const replace = mode.checked;
    const book = state;
    mode.checked = false;
    elements.healthInput.disabled = true;
    status.textContent = "正在解析健康数据 XML…";
    try {
      const text = await file.text();
      status.textContent = book === state ? importAppleHealthXml(text, replace) : "手帐已切换，请重新选择文件。";
    } catch {
      status.textContent = "无法读取完整的健康摘要，请选择 Apple 健康导出的 export.xml。";
    } finally {
      elements.healthInput.disabled = false;
    }
  }

  function bindHealthControls() {
    elements.energyRange.addEventListener("input", () => updateMetric("energy", elements.energyRange.value));
    elements.stressRange.addEventListener("input", () => updateMetric("stress", elements.stressRange.value));
    elements.sleepRange.addEventListener("input", () => updateMetric("sleep", elements.sleepRange.value));
    elements.habitInputs.forEach((input) => {
      input.addEventListener("change", () => {
        currentEntry().habits[input.dataset.habit] = input.checked;
        scheduleStats();
        persistState();
      });
    });
    bindFileInput(elements.healthInput, handleHealthImport);
    $("#undoHealthImport").addEventListener("click", undoHealthImport);
    elements.connectHealthButton?.addEventListener("click", requestNativeHealthAccess);
    elements.syncHealthButton?.addEventListener("click", () => syncNativeHealth());
    elements.manageHealthButton?.addEventListener("click", manageNativeHealthAccess);
    elements.healthWeeklyReportButton?.addEventListener("click", generateHealthWeeklyReport);
  }

  return {
    bindHealthControls, getNativeHealthBridge, renderHealth, renderHealthConnection,
    renderMetrics, renderPlusPanel, syncNativeHealth,
  };
})();
