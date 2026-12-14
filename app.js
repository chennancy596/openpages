// Bootstrap only. index.html defers the journal features in dependency order.
function bindControls() {
  bindInstallPrompt();
  reviewPanel.bindReviewControls();
  bindCalendarControls();
  bindWritingControls();
  bindEditorTools();
  journalHealth.bindHealthControls();
  journalAppearance.bindAppearanceControls();
  journalLayouts.bindCollectionControls();
  bindBackupControls();
  journalSharing.bindSharingControls();
  bindHistoryControls();
  bindJournalExtras();
  journalStickers.bindStickerControls();
  bindShortcuts();
  bindPanelControls();
  journalInk.bindInkControls();
  bindStorageEvents();
  bindPackEvents();
  bindSegmentPills();
  bindCoverSheen();
  bindDelight();
}

async function startApp() {
  await hydrateStoredMedia();
  journalAppearance.applyGlobalSettings();
  setSaveState(state.lastSavedAt ? "saved" : "ready");
  syncUnlockedPacks();
  bindControls();
  setTool("type");
  journalInk.setupCanvas();
  loadEntryIntoForm();
  renderPackShelf();
  renderRibbon();
  if (!shouldShowCover()) {
    openNotebookWithoutCover();
    suggestSupportOnce();
  } else scheduleBookPreparation(900);
  window.addEventListener("resize", discardPreparedBook);
  bindWorkspaceShell();
  startBackgroundTasks();
}

function startBackgroundTasks() {
  registerServiceWorker();
  migrateInlineMedia();
  renderTrash();
  renderBackupStatus();
  renderAbout();
  renderStorageInfo();
  remindBackupIfDue();
  remindHomeScreenIfNeeded();
  if (state.health?.connection?.connected && journalHealth.getNativeHealthBridge()?.isNative) {
    window.setTimeout(() => journalHealth.syncNativeHealth({ silent: true }), 450);
  }
}

startApp();
