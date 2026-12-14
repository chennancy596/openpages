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
      ["步数", summary ? Math.round(summary.steps || 0).toLocaleString("zh-CN") : "--", "steps"],
      ["活动能量", summary && summary.activeEnergy ? `${Math.round(summary.activeEnergy)} kcal` : "--", "energy"],
      ["步行距离", summary && summary.distance ? `${(summary.distance / 1000).toFixed(2)} km` : "--", "distance"],
      ["睡眠", summary && summary.sleepHours ? `${summary.sleepHours.toFixed(1)} h` : "--", "sleep"],
      ["平均心率", summary && summary.heartRateAvg ? `${Math.round(summary.heartRateAvg)} bpm` : "--", "heart"],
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
    if (!elements.versionCount) return;
    const versions = currentEntry().versions || [];
    elements.versionCount.textContent = versions.length ? `本页 ${versions.length} 个版本` : "编辑时自动留存";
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

  function addHealthValue(getBucket, key, attrs) {
    const value = Number(attrs.value);
    if (!attrs.value?.trim() || !Number.isFinite(value) || value < 0) return;
    switch (attrs.type) {
      case "HKQuantityTypeIdentifierStepCount":
        getBucket(key).steps += value;
        break;
      case "HKQuantityTypeIdentifierActiveEnergyBurned":
        getBucket(key).activeEnergy += value;
        break;
      case "HKQuantityTypeIdentifierDistanceWalkingRunning":
        getBucket(key).distance += attrs.unit === "mi" ? value * 1609.344 : attrs.unit === "km" ? value * 1000 : value;
        break;
      case "HKQuantityTypeIdentifierHeartRate":
      case "HKQuantityTypeIdentifierRestingHeartRate":
        getBucket(key).heartRateSum += value;
        getBucket(key).heartRateCount += 1;
        break;
      default:
        break;
    }
  }

  function importAppleHealthXml(text) {
    const summaries = {};
    const getBucket = (key) => {
      if (!summaries[key]) {
        summaries[key] = {
          steps: 0,
          activeEnergy: 0,
          distance: 0,
          sleepHours: 0,
          heartRateSum: 0,
          heartRateCount: 0,
        };
      }
      return summaries[key];
    };

    const records = text.match(/<Record\b[^>]*>/g) || [];
    records.forEach((record) => {
      const attrs = readAttributes(record);
      const start = parseAppleDate(attrs.startDate);
      if (!start || !attrs.type) return;
      const key = toDateKey(start);
      if (attrs.type === "HKCategoryTypeIdentifierSleepAnalysis") {
        const end = parseAppleDate(attrs.endDate);
        if (end > start && attrs.value?.includes("Asleep")) {
          getBucket(key).sleepHours += (end - start) / 3600000;
        }
        return;
      }

      addHealthValue(getBucket, key, attrs);
    });

    if (!Object.keys(summaries).length) return 0;
    const cleaned = {};
    Object.entries(summaries).forEach(([key, bucket]) => {
      const heartRateAvg = bucket.heartRateCount ? bucket.heartRateSum / bucket.heartRateCount : 0;
      cleaned[key] = {
        steps: bucket.steps,
        activeEnergy: bucket.activeEnergy,
        distance: bucket.distance,
        sleepHours: bucket.sleepHours,
        heartRateAvg,
        importedAt: new Date().toISOString(),
      };
    });

    state.health = {
      source: "健康数据 XML",
      summaries: cleaned,
      connection: state.health?.connection || null,
    };
    renderHealth();
    renderHealthConnection();
    scheduleStats();
    reviewPanel.renderSearch();
    renderPlusPanel();
    persistState();
    return Object.keys(cleaned).length;
  }

  function handleHealthImport(file) {
    if (!file) return;
    elements.healthImportStatus.textContent = "正在解析健康数据 XML...";
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      try {
        const days = importAppleHealthXml(String(reader.result));
        elements.healthImportStatus.textContent = days
          ? `已导入 ${days} 天健康摘要。所有数据仍保存在本地浏览器。`
          : "没有找到支持的健康记录，已保留原有摘要。";
      } catch {
        elements.healthImportStatus.textContent = "导入失败，请选择健康数据导出的 export.xml。";
      }
    });
    reader.readAsText(file);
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
