const journalAppearance = (() => {
  function applyGlobalSettings() {
    const entry = currentEntry();
    elements.body.dataset.theme = state.theme;
    elements.body.dataset.page = entry.pageStyle || state.pageStyle;
    elements.body.dataset.cover = state.coverTheme || "olive";
    elements.body.dataset.coverStyle = state.coverStyle === "binder" ? "binder" : "tn";
    elements.body.dataset.paperTone = state.paperTone || "washi";
    elements.body.dataset.decorativePrints = state.decorativePrints === false ? "off" : "on";
    elements.body.style.setProperty("--custom-cover", state.customCoverColor || "#4f5b50");
    applyAppearanceTokens();
    elements.themeSelect.value = state.theme;
    elements.coverThemeSelect.value = state.coverTheme || "olive";
    if (elements.coverStyleSelect) elements.coverStyleSelect.value = state.coverStyle === "binder" ? "binder" : "tn";
    elements.customCoverColor.value = state.customCoverColor || "#4f5b50";
    elements.paperToneSelect.value = state.paperTone || "washi";
    elements.decorativePrintToggle.checked = state.decorativePrints !== false;
    if (elements.coverDisplaySelect) elements.coverDisplaySelect.value = state.coverDisplay || "always";
    elements.inkSizeRange.value = String(state.inkSize);
    elements.inkSmoothingRange.value = String(state.inkSmoothing ?? 30);
    elements.inkPaletteSelect.value = state.inkPalette || "stationery";
    $$("[data-page-style]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.pageStyle === (entry.pageStyle || state.pageStyle));
    });
    renderThemePreview();
    renderThemePresets();
    journalInk.renderInkPalette();
    journalInk.renderInkBrushes();
    journalHealth.renderHealthConnection();
  }

  function normalizeHex(value, fallback = "#4f5b50") {
    return /^#[0-9a-f]{6}$/i.test(value || "") ? value : fallback;
  }

  function mixHex(left, right, ratio) {
    const parse = (value) => [1, 3, 5].map((offset) => Number.parseInt(value.slice(offset, offset + 2), 16));
    const a = parse(normalizeHex(left));
    const b = parse(normalizeHex(right));
    const mixed = a.map((channel, index) =>
      Math.round(channel * (1 - ratio) + b[index] * ratio)
        .toString(16)
        .padStart(2, "0")
    );
    return `#${mixed.join("")}`;
  }

  function applyAppearanceTokens() {
    const theme = THEME_TOKENS[state.theme] || THEME_TOKENS.daylight;
    const paper = PAPER_TOKENS[state.paperTone] || PAPER_TOKENS.washi;
    const customCover = normalizeHex(state.customCoverColor);
    const cover = state.coverTheme === "custom"
      ? [mixHex(customCover, "#000000", 0.4), customCover, mixHex(customCover, "#ffffff", 0.24)]
      : COVER_TOKENS[state.coverTheme] || COVER_TOKENS.olive;
    const style = elements.body.style;
    style.setProperty("--desk", theme.desk);
    style.setProperty("--bg-soft", theme.soft);
    style.setProperty("--chrome-live", theme.chrome);
    style.setProperty("--cover-a", cover[0]);
    style.setProperty("--cover-b", cover[1]);
    style.setProperty("--cover-c", cover[2]);
    // On pale custom leather, stamp with dark ink so the title and open hint remain legible.
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(cover[1].slice(i, i + 2), 16));
    elements.body.dataset.foil = 0.2126 * r + 0.7152 * g + 0.0722 * b > 149 ? "ink" : "gold";
    style.setProperty("--paper", paper[0]);
    style.setProperty("--paper-edge", paper[1]);
    style.setProperty("--paper-rule", paper[2]);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.desk);
  }

  function selectedOptionLabel(select) {
    return select?.selectedOptions?.[0]?.textContent?.trim() || "";
  }

  function renderThemePreview() {
    const cover = selectedOptionLabel(elements.coverThemeSelect);
    const paper = selectedOptionLabel(elements.paperToneSelect);
    const light = selectedOptionLabel(elements.themeSelect);
    const entry = currentEntry();
    const paletteButton = elements.pagePalettePicker?.querySelector(`[data-page-palette="${entry.pagePalette || "shiro"}"]`);
    const palette = paletteButton?.title || (entry.pagePalette === "custom" ? "自定义" : "素纸");
    if (elements.themePreviewTitle) elements.themePreviewTitle.textContent = `${cover} · ${paper}`;
    if (elements.themePreviewMeta) elements.themePreviewMeta.textContent = `${light}桌面 · ${palette}页色`;
  }

  function matchingThemePreset() {
    const entry = currentEntry();
    return Object.entries(THEME_PRESETS).find(([, preset]) =>
      preset.theme === state.theme &&
      preset.coverTheme === state.coverTheme &&
      preset.paperTone === state.paperTone &&
      preset.pagePalette === entry.pagePalette
    )?.[0] || "";
  }

  function renderThemePresets() {
    if (!elements.themePresetPicker) return;
    const activePreset = matchingThemePreset();
    $$('[data-theme-preset]', elements.themePresetPicker).forEach((button) => {
      const isActive = button.dataset.themePreset === activePreset;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });
  }

  function applyThemePreset(presetId) {
    const preset = THEME_PRESETS[presetId];
    if (!preset) return;
    const entry = currentEntry();
    state.theme = preset.theme;
    state.coverTheme = preset.coverTheme;
    state.paperTone = preset.paperTone;
    state.inkPalette = preset.inkPalette;
    state.inkColor = preset.inkColor;
    entry.pagePalette = preset.pagePalette;
    entry.pageAccent = preset.pageAccent;
    applyBookChange(`已应用「${preset.label}」整本主题`, { page: true, cover: true });
  }

  function applyBookChange(message, { page = false, cover = false, close = true } = {}) {
    applyGlobalSettings();
    if (page) renderPageAppearance();
    if (cover) {
      journalJobs.cancel("appearance.cover");
      renderRibbon();
      renderPackShelf();
    }
    announceAppearance(message, close);
    persistState();
  }

  function mobileSettingsOpen() {
    return elements.rightDock?.dataset.mobilePanel === "open" &&
      elements.rightDock.classList.contains("is-open") &&
      window.matchMedia("(max-width: 760px)").matches;
  }

  function cancelAutoClose() {
    journalJobs.cancel("appearance.close");
  }

  function announceAppearance(message, close = false) {
    const status = elements.themeApplyState;
    const body = elements.body;
    if (body.classList.contains("is-theme-updating")) {
      // Restart both animations with one layout read, only when interrupted.
      body.classList.remove("is-theme-updating");
      status?.classList.remove("is-pulsing");
      void body.offsetWidth;
    }
    body.classList.add("is-theme-updating");
    if (status) {
      status.textContent = "已更新";
      status.classList.add("is-pulsing");
      journalJobs.delay("appearance.status", 900, () => { status.textContent = "已应用"; });
    }
    journalJobs.delay("appearance.motion", 520, () => {
      body.classList.remove("is-theme-updating");
      status?.classList.remove("is-pulsing");
    });
    cancelAutoClose();
    if (close && mobileSettingsOpen()) {
      journalJobs.delay("appearance.close", 140, () => {
        if (mobileSettingsOpen()) closeMobilePanel();
      });
    }
    notify(message);
  }

  function renderPageAppearance() {
    const entry = currentEntry();
    const pageStyle = entry.pageStyle || state.pageStyle || "dot";
    const palette = entry.pagePalette || "shiro";
    const illustration = entry.pageIllustration || state.pageIllustration || "botanical";
    const accent = palette === "custom" ? entry.pageAccent || "#667b72" : PAGE_PALETTES[palette] || PAGE_PALETTES.shiro;
    elements.journalSpread.dataset.pagePalette = palette;
    elements.journalSpread.dataset.pageIllustration = illustration;
    elements.journalSpread.classList.remove("is-active");
    elements.journalSpread.style.setProperty("--page-accent", accent);
    elements.body.style.setProperty("--current-page-accent", accent);
    elements.body.dataset.page = pageStyle;
    elements.customPageAccent.value = accent;
    $$('[data-page-palette]', elements.pagePalettePicker).forEach((button) => {
      button.classList.toggle("is-active", button.dataset.pagePalette === palette);
    });
    $$("[data-page-style]").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.pageStyle === pageStyle);
    });
    $$('[data-page-illustration]', elements.pageIllustrationPicker).forEach((button) => {
      const active = button.dataset.pageIllustration === illustration;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (elements.pagePaperMeta) {
      elements.pagePaperMeta.textContent = `${PAGE_STYLE_LABELS[pageStyle] || "点阵"} · ${PAGE_ILLUSTRATION_LABELS[illustration] || "植物标本"}`;
    }
    elements.customPageAccent.closest(".custom-page-color")?.classList.toggle("is-active", palette === "custom");
    renderThemePreview();
  }

  function setPagePalette(palette, accent) {
    const entry = currentEntry();
    entry.pagePalette = palette;
    if (accent) entry.pageAccent = accent;
    renderPageAppearance();
    persistState();
  }

  function setPageIllustration(illustration) {
    if (!PAGE_ILLUSTRATION_LABELS[illustration]) return;
    state.pageIllustration = illustration;
    currentEntry().pageIllustration = illustration;
    renderPageAppearance();
    revealPageMotif();
    announceAppearance(`本页插画：${PAGE_ILLUSTRATION_LABELS[illustration]}`);
    persistState();
  }

  function bindBookSelect(select, field, label, options) {
    select.addEventListener("change", () => {
      state[field] = select.value;
      applyBookChange(`${label}：${selectedOptionLabel(select)}`, options);
    });
  }

  function bindAppearanceControls() {
    // A new gesture, keyboard focus or reopening the drawer ends the previous interaction.
    elements.rightDock?.addEventListener("pointerdown", cancelAutoClose);
    elements.rightDock?.addEventListener("focusin", cancelAutoClose);
    bindBookSelect(elements.themeSelect, "theme", "桌面光线");
    bindBookSelect(elements.coverThemeSelect, "coverTheme", "本册封皮", { cover: true });
    bindBookSelect(elements.paperToneSelect, "paperTone", "内页纸色");

    elements.themePresetPicker?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-theme-preset]");
      if (!button) return;
      applyThemePreset(button.dataset.themePreset);
    });

    // A leather binder is a ring binder: choosing it brings the rings, and the traveler's notebook
    // goes back to a sewn gutter. The binding can still be changed on its own in 精选.
    elements.coverStyleSelect?.addEventListener("change", () => {
      state.coverStyle = elements.coverStyleSelect.value === "binder" ? "binder" : "tn";
      state.binding = state.coverStyle === "binder"
        ? { kind: "rings", finish: state.binding?.kind === "rings" ? state.binding.finish : "silver" }
        : { kind: "sewn", finish: state.binding?.finish || "silver" };
      applyBookChange(`封皮款式：${selectedOptionLabel(elements.coverStyleSelect)}`, { cover: true, close: false });
    });

    function previewCover() {
      if (state.coverTheme !== "custom") return;
      applyGlobalSettings();
      renderRibbon();
    }
    function updateCoverColor() {
      if (state.coverTheme === "custom" && state.customCoverColor === elements.customCoverColor.value) return;
      cancelAutoClose();
      state.customCoverColor = elements.customCoverColor.value;
      state.coverTheme = "custom";
      journalJobs.frame("appearance.cover", previewCover);
      persistState();
    }
    elements.customCoverColor.addEventListener("input", updateCoverColor);
    elements.customCoverColor.addEventListener("change", () => {
      updateCoverColor();
      if (journalJobs.has("appearance.cover")) {
        journalJobs.cancel("appearance.cover");
        previewCover();
      }
      announceAppearance("已应用自定义封皮", true);
    });
    elements.coverDisplaySelect?.addEventListener("change", () => {
      cancelAutoClose();
      state.coverDisplay = elements.coverDisplaySelect.value;
      state.coverDisplayChosen = true;
      persistState();
      notify(selectedOptionLabel(elements.coverDisplaySelect));
    });
    elements.decorativePrintToggle.addEventListener("change", () => {
      cancelAutoClose();
      state.decorativePrints = elements.decorativePrintToggle.checked;
      state.decorativePrintsChosen = true;
      applyGlobalSettings();
      persistState();
    });

    elements.pageStyleTabs.addEventListener("click", (event) => {
      const button = event.target.closest("[data-page-style]");
      if (!button) return;
      state.pageStyle = button.dataset.pageStyle;
      currentEntry().pageStyle = button.dataset.pageStyle;
      renderPageAppearance();
      persistState();
    });
    elements.pagePalettePicker.addEventListener("click", (event) => {
      const button = event.target.closest("[data-page-palette]");
      if (!button) return;
      setPagePalette(button.dataset.pagePalette);
      announceAppearance(`本页配色：${button.title}`);
    });
    elements.customPageAccent.addEventListener("input", () => {
      setPagePalette("custom", elements.customPageAccent.value);
    });
    elements.pageIllustrationPicker?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-page-illustration]");
      if (!button) return;
      setPageIllustration(button.dataset.pageIllustration);
    });
  }

  return { applyGlobalSettings, renderPageAppearance, bindAppearanceControls, normalizeHex, mixHex, selectedOptionLabel };
})();
