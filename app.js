const BOOK_LIST_KEY = "openpages.books.v1";
function localBooks() {
  const books = JSON.parse(localStorage.getItem(BOOK_LIST_KEY) || "[]");
  if (!Array.isArray(books)) throw new Error("Invalid bookshelf");
  return books.filter((book) => /^[a-f0-9-]{36}$/.test(book?.id) && typeof book.name === "string");
}

function requestedBook() {
  if (typeof location === "undefined") return "";
  try {
    const id = new URLSearchParams(location.search).get("book");
    return id && localBooks().some((book) => book.id === id) ? id : "";
  } catch { return ""; }
}

const bookId = requestedBook();
const STORAGE_KEY = "openpages.state.v1" + (bookId ? "." + bookId : "");
const APP_VERSION = "0.4.0-beta";
// Where 意见反馈 opens (a questionnaire, a 小红书 profile or a GitHub Issues page). Empty hides the link.
const FEEDBACK_URL = "";
// Where someone who wants to pay for 开页 can do so (an 爱发电 page, say). Empty keeps the button hidden.
const SUPPORT_URL = "https://afdian.com/a/OpenPages";
// Where each paid series is sold (an 爱发电 product page). Keep empty until the one-time product and delivery have been verified.
const PACK_SHOP_URLS = { washi: "", ribbon: "", ticket: "", flora: "", all: "" };
// A 兑换码 names its series by its prefix: WASHI-7K3M-Q9TX.
const PACK_CODE_PREFIXES = { WASHI: "washi", RIBBON: "ribbon", TICKET: "ticket", FLORA: "flora", ALL: "all" };
// Unlocked series are also kept outside the journal, so restoring an older backup never locks them.
const PACKS_KEY = "openpages.packs.v1";
const LOCAL_STORAGE_SOFT_LIMIT = 4_000_000;
const TEMPLATE_PACK_VERSION = 1;
const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"];
const STICKERS = {
  "tape-coral": { text: "Memo", className: "tape coral" },
  "tape-leaf": { text: "Today", className: "tape leaf" },
  "tape-indigo": { text: "青蓝", className: "tape indigo tape-pattern" },
  "tape-grid": { text: "Grid", className: "tape gridtape" },
  "tape-kraft": { text: "NOTE", className: "tape kraft" },
  "tape-moss": { text: "FOREST", className: "tape moss" },
  "tape-plum": { text: "余韵", className: "tape plum" },
  "tape-stripe": { text: "LINE", className: "tape stripe" },
  "note-butter": { text: "想法", className: "note butter" },
  "note-sky": { text: "灵感", className: "note sky" },
  "note-matcha": { text: "观察", className: "note matcha" },
  "note-mauve": { text: "余白", className: "note mauve" },
  "note-linen": { text: "日期", className: "note linen-note" },
  "note-bluegray": { text: "读书", className: "note bluegray" },
  "stamp-rose": { text: "DONE", className: "stamp rose" },
  "stamp-ink": { text: "OPEN", className: "stamp ink" },
  "stamp-vermilion": { text: "毕", className: "stamp vermilion" },
  "stamp-brass": { text: "旅", className: "stamp brass-stamp" },
  "stamp-tea": { text: "喫茶", className: "stamp tea-stamp" },
  "stamp-read": { text: "读", className: "stamp read-stamp" },
  "index-sage": { text: "INDEX", className: "index-tab sage-tab" },
  "index-rust": { text: "TODAY", className: "index-tab rust-tab" },
  "ticket-cream": { text: "TICKET", className: "ticket ticket-cream" },
  "ticket-blue": { text: "DATE", className: "ticket ticket-blue" },
  "ticket-green": { text: "MUSEUM", className: "ticket ticket-green" },
  "photo-frame": { text: "PHOTO", className: "photo-frame" },
  "seal-gold": { text: "月", className: "seal seal-gold" },
  "seal-copper": { text: "栞", className: "seal seal-copper" },
  "botanical-leaf": { text: "葉", className: "botanical botanical-leaf" },
  "botanical-flower": { text: "花", className: "botanical botanical-flower" },
  "art-fern": { text: "蕨", label: "蕨类植物标本", className: "art-sticker art-fern" },
  "art-sakura": { text: "樱", label: "樱花枝插画", className: "art-sticker art-sakura" },
  "art-ginkgo": { text: "银杏", label: "银杏叶插画", className: "art-sticker art-ginkgo" },
  "art-kissa": { text: "咖啡", label: "喫茶店咖啡杯", className: "art-sticker art-kissa" },
  "art-mountain": { text: "山", label: "远山与日出", className: "art-sticker art-mountain" },
  "art-window": { text: "雨", label: "雨日窗景", className: "art-sticker art-window" },
  "art-bird": { text: "旅", label: "飞鸟旅行插画", className: "art-sticker art-bird" },
  "art-lamp": { text: "灯", label: "夜读台灯插画", className: "art-sticker art-lamp" },
};
const DEFAULT_TASK_TEXTS = ["写下今天最重要的一件事", "给自己留一个小小的奖励"];
// Mood is recorded only when chosen; "" means not recorded.
const MOOD_LABELS = {
  sunny: "晴朗",
  calm: "平静",
  spark: "有灵感",
  busy: "忙碌",
  tired: "疲惫",
  low: "低落",
  tense: "紧绷",
};
// One prompt a day for the blank daily page, chosen by date so every window shows the same one.
// Written to be answerable in a sentence; none asks for a streak, a score or a goal.
const DAILY_PROMPTS = [
  "今天最想记住的一刻是：",
  "今天吃到的最好吃的东西：",
  "今天听到的一句话：",
  "此刻窗外是什么样子：",
  "今天让我笑出来的事：",
  "今天花时间最多的事，和它带来的感受：",
  "今天比昨天轻松一点的地方：",
  "今天想感谢的一个人，和原因：",
  "今天身体最明显的感受：",
  "今天做完的一件小事：",
  "今天一直在想的问题：",
  "如果给今天起个名字，会叫：",
  "今天读到、看到或听到的好东西：",
  "今天的天气和我的心情像不像：",
  "今天遇到的一个小麻烦，我是怎么过去的：",
  "今天想对自己说的一句话：",
  "今天去过的地方：",
  "今天和谁说了话，聊了什么：",
  "今天学会的一件事：",
  "今天想放下的一件事：",
  "今天最安静的时刻：",
  "明天想记得做的一件事：",
  "最近一直期待的事：",
  "今天收到或送出的一份心意：",
  "今天注意到的一个颜色、气味或声音：",
  "今天有没有哪一刻觉得自己做得不错：",
  "今天让我有点累的事：",
  "此刻最想吃什么：",
  "今天拍下的照片里，最想留住的是：",
  "如果今天重来一次，想换个做法的地方：",
  "这周到现在为止，最难忘的瞬间：",
  "今天读到的一个词或一句话：",
  "一件最近才开始喜欢的东西：",
  "今天的晚饭和一起吃饭的人：",
  "今天有什么事比预想中顺利：",
  "最近反复想起的一个人：",
  "今天为自己做的一件小事：",
  "今天路上看到的风景：",
  "今天的情绪像什么天气：",
  "一年后的我读到这一页，最想知道什么：",
];
const INK_PALETTES = {
  stationery: {
    label: "文具基础",
    colors: ["#2f3330", "#9f4f46", "#4f6973", "#64735e", "#6e6254", "#a98463"],
  },
  morandi: {
    label: "莫兰迪",
    colors: ["#8f9891", "#a9aaa1", "#9aa6ad", "#b7a0a0", "#928d80", "#6e7773"],
  },
  botanical: {
    label: "植物标本",
    colors: ["#39473a", "#62725b", "#8c9872", "#b8b88f", "#7a6857", "#a65a50"],
  },
  showa: {
    label: "昭和复古",
    colors: ["#2f4050", "#a54f3f", "#c8944b", "#66806a", "#7d5d48", "#d7cfb7"],
  },
  night: {
    label: "夜读墨色",
    colors: ["#161716", "#2d3436", "#44545f", "#5b4b63", "#78685a", "#b8b2a6"],
  },
};
const INK_BRUSHES = {
  fountain: { label: "钢笔", note: "斜角收锋", size: 1, alpha: 0.96 },
  ballpoint: { label: "圆珠笔", note: "细线墨珠", size: 0.72, alpha: 0.9 },
  monoline: { label: "针管笔", note: "绝对等宽", size: 0.9, alpha: 1 },
  pencil: { label: "铅笔", note: "石墨颗粒", size: 0.78, alpha: 0.52 },
  marker: { label: "马克笔", note: "斜切叠色", size: 3.2, alpha: 0.26 },
  brush: { label: "毛笔", note: "笔腹飞白", size: 1.55, alpha: 0.9 },
};
const PAGE_PALETTES = {
  shiro: "#667b72",
  moss: "#61745f",
  indigo: "#506d77",
  ume: "#9d5b65",
  tea: "#8a704f",
};
const PAGE_STYLE_LABELS = { dot: "点阵", line: "横线", grid: "方格", plain: "空白" };
const PAGE_ILLUSTRATION_LABELS = {
  none: "无印花",
  botanical: "植物标本",
  kissa: "喫茶日常",
  travel: "旅行速写",
  seasonal: "四季花信",
  night: "夜读书房",
  atelier: "文具工房",
};
const THEME_TOKENS = {
  daylight: { desk: "#e2e5e1", soft: "#f0f2ee", chrome: "#faf9f4" },
  sage: { desk: "#bdc9bd", soft: "#d9e2d9", chrome: "#e5ede6" },
  plum: { desk: "#d6c8cc", soft: "#eadfe2", chrome: "#f4eaec" },
  ink: { desk: "#202622", soft: "#303832", chrome: "#e7e0d5" },
};
const COVER_TOKENS = {
  olive: ["#39443b", "#5c685c", "#858a74"],
  camel: ["#412b1f", "#755137", "#a67d55"],
  blueblack: ["#172126", "#293b42", "#4a6069"],
  burgundy: ["#321d1f", "#5b3335", "#825154"],
  natural: ["#55402d", "#896745", "#b28c62"],
};
// Tinted papers are the faint tints of real stationery (Midori MD cream, pale TN refills): writing
// and hints keep their contrast on every one. They used to be strong enough to grey the text.
const PAPER_TOKENS = {
  washi: ["#f8f6ef", "#e2dfd6", "#aeb8b0"],
  ivory: ["#f3ead6", "#e0d3b8", "#b9a789"],
  gray: ["#eceeeb", "#d6dbd7", "#9aa59f"],
  blue: ["#e9f0f1", "#cfdde0", "#8fa9b0"],
  sakura: ["#f6eaeb", "#e6cfd3", "#b98f98"],
};
const THEME_PRESETS = {
  morning: {
    label: "清晨和纸",
    theme: "daylight",
    coverTheme: "olive",
    paperTone: "washi",
    pagePalette: "shiro",
    pageAccent: PAGE_PALETTES.shiro,
    inkPalette: "stationery",
    inkColor: "#2f3330",
  },
  garden: {
    label: "苔庭蓝墨",
    theme: "sage",
    coverTheme: "blueblack",
    paperTone: "blue",
    pagePalette: "indigo",
    pageAccent: PAGE_PALETTES.indigo,
    inkPalette: "botanical",
    inkColor: "#39473a",
  },
  plum: {
    label: "梅雨书房",
    theme: "plum",
    coverTheme: "burgundy",
    paperTone: "sakura",
    pagePalette: "ume",
    pageAccent: PAGE_PALETTES.ume,
    inkPalette: "showa",
    inkColor: "#a54f3f",
  },
  night: {
    label: "夜读皮革",
    theme: "ink",
    coverTheme: "camel",
    paperTone: "ivory",
    pagePalette: "tea",
    pageAccent: PAGE_PALETTES.tea,
    inkPalette: "night",
    inkColor: "#2d3436",
  },
};
const MODE_COPY = {
  daily: {
    eyebrow: "Daily Log",
    rightEyebrow: "Freehand",
    editorLabel: "文字手帐",
    placeholder: "写下今天的片段、清单、灵感或碎碎念。",
    mobileLeft: "左页",
    mobileRight: "右页",
    showMood: true,
    showTags: true,
    showToolbar: true,
    focusLabel: "",
    tagPlaceholder: "例如旅行、学习",
    prompts: [
      ["记一刻", "今天最想记住的一刻是："],
      ["感谢", "此刻我正在感谢："],
      ["给明天", "明天想留给自己的提示："],
    ],
  },
  bullet: {
    eyebrow: "Bullet Log",
    rightEyebrow: "Rapid Log",
    editorLabel: "子弹笔记",
    placeholder: "用符号快速记录：• 任务、○ 事件、- 笔记、> 迁移。也可以直接用右页速记。",
    mobileLeft: "说明页",
    mobileRight: "速记页",
    showMood: false,
    showTags: false,
    showToolbar: false,
    focusLabel: "",
    prompts: [],
  },
  weekly: {
    eyebrow: "Weekly Log",
    rightEyebrow: "Week Spread",
    editorLabel: "周记",
    placeholder: "写下本周主题、想留白的时间和周末回看。",
    mobileLeft: "周记",
    mobileRight: "一周安排",
    showMood: false,
    showTags: false,
    showToolbar: false,
    focusLabel: "本周主线",
    tagPlaceholder: "例如工作、休息",
    prompts: [],
  },
  memory: {
    eyebrow: "Memory Page",
    rightEyebrow: "Memory Board",
    editorLabel: "拼贴旁白",
    placeholder: "记录地点、声音、味道，或者给照片和票根写一句旁白。",
    mobileLeft: "旁白页",
    mobileRight: "拼贴页",
    showMood: false,
    showTags: true,
    showToolbar: true,
    focusLabel: "本页主题",
    tagPlaceholder: "例如展览、咖啡馆",
    prompts: [
      ["地点", "这一页发生在："],
      ["感官", "当时记住的声音、气味或触感："],
      ["一句旁白", "如果只留一句话，我想写："],
    ],
  },
  mood: {
    eyebrow: "Mood Log",
    rightEyebrow: "Body & Mood",
    editorLabel: "情绪记录",
    placeholder: "写下今天的情绪天气、身体感受和让自己稳定下来的事。",
    mobileLeft: "记录页",
    mobileRight: "指标页",
    showMood: true,
    showTags: false,
    showToolbar: false,
    focusLabel: "此刻需要",
    prompts: [
      ["触发点", "情绪发生变化之前，我注意到："],
      ["身体", "此刻身体最明显的感受是："],
      ["安定", "让我稍微稳定下来的是："],
    ],
  },
  monthly: {
    eyebrow: "Monthly Index",
    rightEyebrow: "Month & Memo",
    editorLabel: "本月旁注",
    placeholder: "写下这个月想保留的节奏、重要日期，或暂时没有归类的想法。",
    mobileLeft: "月记",
    mobileRight: "月历",
    showMood: false,
    showTags: false,
    showToolbar: false,
    focusLabel: "本月主题",
    tagPlaceholder: "例如工作、旅行",
    prompts: [],
  },
  reading: {
    eyebrow: "Reading Notes",
    rightEyebrow: "Book Record",
    editorLabel: "阅读札记",
    placeholder: "自由记录摘句、联想和读到这里时的生活。",
    mobileLeft: "札记页",
    mobileRight: "书目卡",
    showMood: false,
    showTags: true,
    showToolbar: true,
    focusLabel: "阅读主题",
    tagPlaceholder: "例如小说、设计",
    prompts: [
      ["摘句", "想留下的一句话："],
      ["联想", "它让我想到："],
      ["带走", "读完后想带走的是："],
    ],
  },
  travel: {
    eyebrow: "Travel Journal",
    rightEyebrow: "Route & Keepsakes",
    editorLabel: "旅途旁白",
    placeholder: "记录路上的气味、声音、偶遇和计划之外的片段。",
    mobileLeft: "旅途页",
    mobileRight: "行程页",
    showMood: false,
    showTags: true,
    showToolbar: true,
    focusLabel: "目的地",
    tagPlaceholder: "例如京都、海边",
    prompts: [
      ["路线", "今天走过的路线："],
      ["偶遇", "计划之外遇见了："],
      ["带回", "想从这段旅途带回生活的是："],
    ],
  },
  fiveyear: {
    eyebrow: "Five Year Diary",
    rightEyebrow: "Same Day, Different Year",
    editorLabel: "今年的今天",
    placeholder: "只写几行也可以。多年以后，这些普通句子会彼此照面。",
    mobileLeft: "今年",
    mobileRight: "历年同日",
    showMood: true,
    showTags: false,
    showToolbar: true,
    focusLabel: "今日一句",
    tagPlaceholder: "",
    prompts: [
      ["天气", "今天的天气和体感："],
      ["此刻", "此刻生活里最具体的一件事："],
      ["明年见", "想留给明年今天的一句话："],
    ],
  },
};
const LAYOUT_LABELS = {
  daily: "自由双页",
  bullet: "速记索引",
  weekly: "周计划",
  monthly: "月计划",
  memory: "图文拼贴",
  reading: "阅读札记",
  mood: "身心温度",
  travel: "旅途采集",
  fiveyear: "同日五年",
};
const TEMPLATE_APPEARANCES = {
  daily: { pageStyle: "dot", pagePalette: "shiro", pageIllustration: "botanical" },
  bullet: { pageStyle: "dot", pagePalette: "indigo", pageIllustration: "none" },
  reading: { pageStyle: "line", pagePalette: "indigo", pageIllustration: "night" },
  mood: { pageStyle: "dot", pagePalette: "ume", pageIllustration: "seasonal" },
  travel: { pageStyle: "grid", pagePalette: "tea", pageIllustration: "travel" },
  memory: { pageStyle: "plain", pagePalette: "moss", pageIllustration: "atelier" },
  fiveyear: { pageStyle: "line", pagePalette: "ume", pageIllustration: "seasonal" },
};
const CALENDAR_PAGE_MODES = new Set(["monthly", "weekly"]);
const PAGE_GROUP_FIELDS = [
  "title",
  "bookmarked",
  "mode",
  "mood",
  "text",
  "html",
  "focus",
  "tasks",
  "tags",
  "fragments",
  "bullets",
  "drafts",
  "photos",
  "metrics",
  "stamp",
  "pageStyle",
  "pagePalette",
  "pageAccent",
  "pageIllustration",
  "habits",
  "week",
  "modules",
  "stickers",
  "ink",
  "strokes",
  "leftInk",
  "marks",
  "versions",
];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const elements = {
  body: document.body,
  pageHeading: $("#pageHeading"),
  datePicker: $("#datePicker"),
  topDatePicker: $("#topDatePicker"),
  topDateText: $("#topDateText"),
  todayButton: $("#todayButton"),
  footerTodayButton: $("#footerTodayButton"),
  calendarScaleButtons: $$('[data-calendar-scale]'),
  prevDayButton: $("#prevDayButton"),
  nextDayButton: $("#nextDayButton"),
  prevSpreadButton: $("#prevSpreadButton"),
  nextSpreadButton: $("#nextSpreadButton"),
  addSpreadButton: $("#addSpreadButton"),
  spreadPosition: $("#spreadPosition"),
  spreadScopeLabel: $("#spreadScopeLabel"),
  leftPageNumber: $("#leftPageNumber"),
  rightPageNumber: $("#rightPageNumber"),
  miniMonthTitle: $("#miniMonthTitle"),
  miniDays: $("#miniDays"),
  entryTitle: $("#entryTitle"),
  entryModeLabel: $("#entryModeLabel"),
  rightPageModeLabel: $("#rightPageModeLabel"),
  moodSelect: $("#moodSelect"),
  moodChips: $("#moodChips"),
  dailyPrompt: $("#dailyPrompt"),
  dailyPromptText: $("#dailyPromptText"),
  useDailyPromptButton: $("#useDailyPromptButton"),
  nextDailyPromptButton: $("#nextDailyPromptButton"),
  editorLabel: $("#editorLabel"),
  bulletKey: $("#bulletKey"),
  bulletIndexNote: $("#bulletIndexNote"),
  syncBulletsButtons: $$("[data-sync-bullets]"),
  journalEditor: $("#journalEditor"),
  journalText: $("#journalText"),
  editorToolbar: $(".editor-toolbar"),
  focusInput: $("#focusInput"),
  modeFocus: $("#modeFocus"),
  modeFocusLabel: $("#modeFocusLabel"),
  modeFocusInput: $("#modeFocusInput"),
  entryContext: $("#entryContext"),
  entryContextMeta: $("#entryContextMeta"),
  tagInput: $("#tagInput"),
  tagList: $("#tagList"),
  fragmentInput: $("#fragmentInput"),
  addFragmentButton: $("#addFragmentButton"),
  fragmentList: $("#fragmentList"),
  bulletType: $("#bulletType"),
  bulletInput: $("#bulletInput"),
  addBulletButton: $("#addBulletButton"),
  bulletList: $("#bulletList"),
  photoInput: $("#photoInput"),
  photoGrid: $("#photoGrid"),
  energyRange: $("#energyRange"),
  stressRange: $("#stressRange"),
  sleepRange: $("#sleepRange"),
  energyValue: $("#energyValue"),
  stressValue: $("#stressValue"),
  sleepValue: $("#sleepValue"),
  healthInput: $("#healthInput"),
  healthGrid: $("#healthGrid"),
  healthSourceLabel: $("#healthSourceLabel"),
  healthImportStatus: $("#healthImportStatus"),
  healthConnectionState: $("#healthConnectionState"),
  healthConnectionCopy: $("#healthConnectionCopy"),
  connectHealthButton: $("#connectHealthButton"),
  syncHealthButton: $("#syncHealthButton"),
  manageHealthButton: $("#manageHealthButton"),
  healthWeeklyReportButton: $("#healthWeeklyReportButton"),
  saveVersionButton: $("#saveVersionButton"),
  restoreLastVersionButton: $("#restoreLastVersionButton"),
  versionCount: $("#versionCount"),
  saveDetails: $("#saveDetails"),
  pageHistory: $("#pageHistory"),
  pageHistoryMeta: $("#pageHistoryMeta"),
  pageHistoryList: $("#pageHistoryList"),
  savePageVersionButton: $("#savePageVersionButton"),
  taskInput: $("#taskInput"),
  addTaskButton: $("#addTaskButton"),
  dailyStampButton: $("#dailyStampButton"),
  dailyStampIcon: $("#dailyStampIcon"),
  exportDayButton: $("#exportDayButton"),
  migrateTasksButton: $("#migrateTasksButton"),
  deleteCurrentPageButton: $("#deleteCurrentPageButton"),
  workflowNote: $("#workflowNote"),
  taskList: $("#taskList"),
  taskCount: $("#taskCount"),
  habitInputs: $$("[data-habit]"),
  dateLabel: $("#dateLabel"),
  weekGrid: $("#weekGrid"),
  weekRangeLabel: $("#weekRangeLabel"),
  collectionView: $("#collectionView"),
  saveState: $("#saveState"),
  saveNowButton: $("#saveNowButton"),
  lastSavedTime: $("#lastSavedTime"),
  saveDetailsNote: $("#saveDetailsNote"),
  themeSelect: $("#themeSelect"),
  themePresetPicker: $("#themePresetPicker"),
  coverThemeSelect: $("#coverThemeSelect"),
  coverStyleSelect: $("#coverStyleSelect"),
  customCoverColor: $("#customCoverColor"),
  paperToneSelect: $("#paperToneSelect"),
  decorativePrintToggle: $("#decorativePrintToggle"),
  coverDisplaySelect: $("#coverDisplaySelect"),
  themePreviewTitle: $("#themePreviewTitle"),
  themePreviewMeta: $("#themePreviewMeta"),
  themeApplyState: $("#themeApplyState"),
  privacyButton: $("#privacyButton"),
  focusModeButton: $("#focusModeButton"),
  pageExtras: $("#pageExtras"),
  pageStyleTabs: $("#pageStyleTabs"),
  pagePalettePicker: $("#pagePalettePicker"),
  customPageAccent: $("#customPageAccent"),
  pageIllustrationPicker: $("#pageIllustrationPicker"),
  pagePaperMeta: $("#pagePaperMeta"),
  modeLibrary: $("#modeLibrary"),
  recordPageCategory: $("#recordPageCategory"),
  dayPageShelfMeta: $("#dayPageShelfMeta"),
  dayPageShelfList: $("#dayPageShelfList"),
  saveTemplateButton: $("#saveTemplateButton"),
  exportTemplatePackButton: $("#exportTemplatePackButton"),
  templatePackInput: $("#templatePackInput"),
  customTemplateList: $("#customTemplateList"),
  myTemplates: $("#myTemplates"),
  myTemplatesMeta: $("#myTemplatesMeta"),
  exportButton: $("#exportButton"),
  exportMarkdownButton: $("#exportMarkdownButton"),
  printDayButton: $("#printDayButton"),
  importInput: $("#importInput"),
  installAppButton: $("#installAppButton"),
  copyShareLinkButton: $("#copyShareLinkButton"),
  stickerCategoryTabs: $("#stickerCategoryTabs"),
  stickerPalette: $("#stickerPalette"),
  stickerLayer: $("#stickerLayer"),
  deleteStickerButton: $("#deleteStickerButton"),
  journalSpread: $("#journalSpread"),
  pageTurnSheet: $(".page-turn-sheet"),
  openCoverButton: $("#openCoverButton"),
  rightDock: $("#rightDock"),
  dockCloseButton: $("#dockCloseButton"),
  dockOverlay: $("#dockOverlay"),
  mobilePageButtons: $$("[data-mobile-page-target]"),
  inkCanvas: $("#inkCanvas"),
  penButton: $("#penButton"),
  eraserButton: $("#eraserButton"),
  clearInkButton: $("#clearInkButton"),
  undoInkButton: $("#undoInkButton"),
  redoInkButton: $("#redoInkButton"),
  inkPaletteSelect: $("#inkPaletteSelect"),
  inkColorPalette: $("#inkColorPalette"),
  inkBrushPicker: $("#inkBrushPicker"),
  customInkColor: $("#customInkColor"),
  addInkColorButton: $("#addInkColorButton"),
  inkSizeRange: $("#inkSizeRange"),
  inkSmoothingRange: $("#inkSmoothingRange"),
  stylusOnlyToggle: $("#stylusOnlyToggle"),
  inkOptionsToggle: $("#inkOptionsToggle"),
  penOptions: $("#penOptions"),
  inkFocusButton: $("#inkFocusButton"),
  searchInput: $("#searchInput"),
  searchResults: $("#searchResults"),
  reviewSummary: $("#reviewSummary"),
  reviewFilters: $("#reviewFilters"),
  reviewFilterToggle: $("#reviewFilterToggle"),
  reviewTypeFilter: $("#reviewTypeFilter"),
  reviewTagFilter: $("#reviewTagFilter"),
  reviewStartDate: $("#reviewStartDate"),
  reviewEndDate: $("#reviewEndDate"),
  reviewDateLabel: $("#reviewDateLabel"),
  reviewResetButton: $("#reviewResetButton"),
  reviewMoreButton: $("#reviewMoreButton"),
  bookmarkPageButton: $("#bookmarkPageButton"),
  linkedPlans: $("#linkedPlans"),
  linkedPlansMeta: $("#linkedPlansMeta"),
  linkedPlansList: $("#linkedPlansList"),
  onThisDay: $("#onThisDay"),
  onThisDayMeta: $("#onThisDayMeta"),
  onThisDayList: $("#onThisDayList"),
  lastBackupTime: $("#lastBackupTime"),
  storageWhere: $("#storageWhere"),
  storageUsage: $("#storageUsage"),
  aboutVersion: $("#aboutVersion"),
  aboutVersionValue: $("#aboutVersionValue"),
  feedbackLink: $("#feedbackLink"),
  supportLink: $("#supportLink"),
  sidebarSupportLink: $("#sidebarSupportLink"),
  trashMeta: $("#trashMeta"),
  trashList: $("#trashList"),
  recentPages: $("#recentPages"),
  streakDays: $("#streakDays"),
  entryCount: $("#entryCount"),
  fragmentCount: $("#fragmentCount"),
  actionToast: $("#actionToast"),
  dockSections: $$(".right-dock .dock-section"),
};

let state = loadState();
let knownStoredRevision = readStoredRevision();
const dirtyEntryKeys = new Set();
// Track field edits only until the journal write succeeds. Drafts themselves live in the
// page group, never in a second store shared between notebooks.
const pendingDraftEdits = new Map();
let draftConflict = false;
let selectedStickerId = null;
let drawMode = "pen";
let drawActive = false;
let dragSticker = null;
let saveTimer = null;
let hasPendingChanges = false;
let currentStroke = null;
let inkColor = state.inkColor || INK_PALETTES.stationery.colors[0];
let inkSize = state.inkSize || 4;
let inkBrush = state.inkBrush || "fountain";
let toastTimer = null;
let deferredInstallPrompt = null;
let inkRedoByDate = new Map();
let pageTurnInProgress = false;
let pageTurnSwapTimer = null;
let pageTurnFallbackTimer = null;
let pageTurnCompletion = null;
let reviewScope = "all";
let reviewLimit = 20;
let reviewFilterSignature = "";

function todayKey() {
  return toDateKey(new Date());
}

function toDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDate(key) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function isDayMap(entries) {
  return !!entries && typeof entries === "object" && !Array.isArray(entries);
}

function normalizeState(saved) {
  saved.customTemplates = saved.customTemplates || [];
  // Older imports could store [] here. Array properties keyed by dates
  // disappear in JSON, causing every subsequent edit to vanish on reload.
  if (!isDayMap(saved.entries)) saved.entries = {};
  saved.selectedDate = saved.selectedDate || todayKey();
  saved.calendarFocusDate = saved.calendarFocusDate || saved.selectedDate;
  saved.health = saved.health || { summaries: {}, source: "", connection: null };
  saved.health.summaries = saved.health.summaries || {};
  saved.health.connection = saved.health.connection || null;
  saved.inkPalette = saved.inkPalette || "stationery";
  saved.inkColor = saved.inkColor || INK_PALETTES.stationery.colors[0];
  saved.inkSize = saved.inkSize || 4;
  saved.inkBrush = INK_BRUSHES[saved.inkBrush] ? saved.inkBrush : "fountain";
  saved.inkSmoothing = Number.isFinite(saved.inkSmoothing) ? saved.inkSmoothing : 30;
  saved.customInkColors = Array.isArray(saved.customInkColors) ? saved.customInkColors : [];
  saved.theme = saved.theme || "daylight";
  saved.pageStyle = saved.pageStyle || "dot";
  saved.pageIllustration = saved.pageIllustration || "botanical";
  saved.coverTheme = saved.coverTheme || "olive";
  saved.coverStyle = saved.coverStyle === "binder" ? "binder" : "tn";
  saved.customCoverColor = saved.customCoverColor || "#4f5b50";
  saved.paperTone = saved.paperTone || "washi";
  // The faint printed illustrations behind the writing used to be on by default; they crowd the
  // page, so they now show only for someone who turned them on in the settings.
  saved.decorativePrints = saved.decorativePrintsChosen ? saved.decorativePrints !== false : false;
  // "daily" used to be the default and was saved with every journal; only a choice made in the
  // settings (coverDisplayChosen) is kept, so everyone else now opens the notebook by hand each time.
  if (saved.coverDisplay === "daily" && !saved.coverDisplayChosen) saved.coverDisplay = "always";
  saved.coverDisplay = ["daily", "always", "never"].includes(saved.coverDisplay) ? saved.coverDisplay : "always";
  saved.trash = Array.isArray(saved.trash) ? saved.trash : [];
  saved.unlockedPacks = Array.isArray(saved.unlockedPacks) ? saved.unlockedPacks.filter((id) => typeof id === "string") : [];
  saved.ribbon = saved.ribbon && typeof saved.ribbon === "object" ? saved.ribbon : {};
  saved.ribbon.style = typeof saved.ribbon.style === "string" ? saved.ribbon.style : "theme";
  saved.ribbon.charm = typeof saved.ribbon.charm === "string" ? saved.ribbon.charm : "cut";
  saved.binding = saved.binding && typeof saved.binding === "object" ? saved.binding : {};
  saved.binding.kind = saved.binding.kind === "rings" ? "rings" : "sewn";
  saved.binding.finish = typeof saved.binding.finish === "string" ? saved.binding.finish : "silver";
  return saved;
}

// Keeps an unreadable payload under a separate key so the next save cannot overwrite it.
function preserveUnreadableState(raw) {
  if (!raw) return;
  try {
    localStorage.setItem(`${STORAGE_KEY}.unreadable-${Date.now()}`, raw);
  } catch {
    // Storage full: the copy is skipped; loading continues with an empty journal.
  }
}

function loadState() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    const saved = JSON.parse(raw || "null");
    if (saved && saved.version === 1) {
      if (saved.entries != null && !isDayMap(saved.entries)) preserveUnreadableState(raw);
      return normalizeState(saved);
    }
    if (saved) preserveUnreadableState(raw);
  } catch {
    preserveUnreadableState(raw);
  }

  return {
    version: 1,
    selectedDate: todayKey(),
    calendarFocusDate: todayKey(),
    theme: "daylight",
    pageStyle: "dot",
    pageIllustration: "botanical",
    customTemplates: [],
    inkPalette: "stationery",
    inkColor: INK_PALETTES.stationery.colors[0],
    inkSize: 4,
    inkBrush: "fountain",
    inkSmoothing: 30,
    customInkColors: [],
    coverTheme: "olive",
    customCoverColor: "#4f5b50",
    paperTone: "washi",
    decorativePrints: false,
    coverDisplay: "always",
    health: { summaries: {}, source: "", connection: null },
    trash: [],
    entries: {},
  };
}

// Large media (photos, legacy ink images, handwriting strokes) lives in IndexedDB.
// localStorage keeps the journal text plus "opmedia:" references, so it stays far below its quota.
// The in-memory state always holds the full values, so rendering, export and snapshots are unchanged.
const MEDIA_DB_NAME = "openpages-media" + (bookId ? "-" + bookId : "");
const MEDIA_STORE = "media";
const MEDIA_REF_PREFIX = "opmedia:v1:";
const MEDIA_INLINE_LIMIT = 2048;
let mediaDbPromise = null;
let mediaStoreAvailable = false;
const persistedMediaIds = new Set();
const mediaWritesInFlight = new Set();
let storedMediaRefs = new Set();
let mediaCleanupTimer = null;
let mediaHydrated = false;
const strokeRefCache = new WeakMap();
const dataUrlRefCache = new Map();

function hashMediaValue(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(36)}${(h1 >>> 0).toString(36)}-${text.length.toString(36)}`;
}

function isMediaRef(value) {
  return typeof value === "string" && value.startsWith(MEDIA_REF_PREFIX);
}

function openMediaDb() {
  if (mediaDbPromise) return mediaDbPromise;
  mediaDbPromise = new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const request = indexedDB.open(MEDIA_DB_NAME, 1);
      request.addEventListener("upgradeneeded", () => request.result.createObjectStore(MEDIA_STORE));
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => resolve(null));
      request.addEventListener("blocked", () => resolve(null));
    } catch {
      resolve(null);
    }
  });
  return mediaDbPromise;
}

function mediaTransaction(mode, work) {
  return openMediaDb().then((db) => new Promise((resolve, reject) => {
    if (!db) return reject(new Error("IndexedDB unavailable"));
    const transaction = db.transaction(MEDIA_STORE, mode);
    const result = work(transaction.objectStore(MEDIA_STORE));
    transaction.addEventListener("complete", () => resolve(result));
    transaction.addEventListener("error", () => reject(transaction.error));
    transaction.addEventListener("abort", () => reject(transaction.error || new Error("aborted")));
  }));
}

// Serializes state for localStorage, moving large values out into references.
function serializeStateForStorage(snapshot) {
  if (!mediaStoreAvailable) return { json: JSON.stringify(snapshot), refs: new Set(), pending: new Map() };
  const refs = new Set();
  const pending = new Map();
  const reference = (value, id) => {
    refs.add(id);
    if (!persistedMediaIds.has(id)) pending.set(id, value);
    return `${MEDIA_REF_PREFIX}${id}`;
  };
  const json = JSON.stringify(snapshot, (key, value) => {
    if (isMediaRef(value)) {
      refs.add(value.slice(MEDIA_REF_PREFIX.length));
      return value;
    }
    if (typeof value === "string" && value.length > MEDIA_INLINE_LIMIT && value.startsWith("data:")) {
      if (!dataUrlRefCache.has(value)) dataUrlRefCache.set(value, hashMediaValue(value));
      return reference(value, dataUrlRefCache.get(value));
    }
    if (["strokes", "left", "right"].includes(key) && Array.isArray(value) && value.length) {
      // Finished strokes never change, so length plus the last stroke identifies an unchanged array.
      const cached = strokeRefCache.get(value);
      if (cached && cached.length === value.length && cached.last === value[value.length - 1]) {
        return cached.id ? reference(value, cached.id) : value;
      }
      const text = JSON.stringify(value);
      const id = text.length > MEDIA_INLINE_LIMIT ? hashMediaValue(text) : "";
      strokeRefCache.set(value, { length: value.length, last: value[value.length - 1], id });
      if (id) return reference(value, id);
    }
    return value;
  });
  return { json, refs, pending };
}

function writePendingMedia(pending) {
  const fresh = [...pending].filter(([id]) => !mediaWritesInFlight.has(id));
  if (!fresh.length) return;
  fresh.forEach(([id]) => mediaWritesInFlight.add(id));
  mediaTransaction("readwrite", (store) => fresh.forEach(([id, value]) => store.put(value, id)))
    .then(() => {
      fresh.forEach(([id]) => persistedMediaIds.add(id));
      fresh.forEach(([id]) => mediaWritesInFlight.delete(id));
      if (hasPendingChanges) flushState();
    })
    .catch((error) => {
      fresh.forEach(([id]) => mediaWritesInFlight.delete(id));
      hasPendingChanges = true;
      setSaveState("error");
      notify(error?.name === "QuotaExceededError" ? "设备空间不足，图片和手写未能保存，请先导出备份" : "图片和手写保存失败，请先导出备份");
    });
}

// Deletes stored media that the last successful save no longer references.
function scheduleMediaCleanup() {
  if (!mediaStoreAvailable || !mediaHydrated) return;
  clearTimeout(mediaCleanupTimer);
  mediaCleanupTimer = setTimeout(() => {
    const keep = new Set([...storedMediaRefs, ...mediaWritesInFlight]);
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || "";
      for (const match of raw.matchAll(/opmedia:v1:([0-9a-z-]+)/g)) keep.add(match[1]);
    } catch {
      return;
    }
    mediaTransaction("readwrite", (store) => {
      const request = store.openKeyCursor();
      request.addEventListener("success", () => {
        const cursor = request.result;
        if (!cursor) return;
        if (!keep.has(cursor.key)) {
          store.delete(cursor.key);
          persistedMediaIds.delete(cursor.key);
          dataUrlRefCache.forEach((id, value) => { if (id === cursor.key) dataUrlRefCache.delete(value); });
        }
        cursor.continue();
      });
    }).catch(() => {});
  }, 8000);
}

function collectMediaRefs(value, found = new Set()) {
  if (isMediaRef(value)) found.add(value.slice(MEDIA_REF_PREFIX.length));
  else if (Array.isArray(value)) value.forEach((item) => collectMediaRefs(item, found));
  else if (value && typeof value === "object") Object.values(value).forEach((item) => collectMediaRefs(item, found));
  return found;
}

function replaceMediaRefs(value, media, missing) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      if (isMediaRef(item)) value[index] = resolveMediaRef(item, media, missing, null);
      else replaceMediaRefs(item, media, missing);
    });
  } else if (value && typeof value === "object") {
    Object.entries(value).forEach(([key, item]) => {
      if (isMediaRef(item)) value[key] = resolveMediaRef(item, media, missing, key);
      else replaceMediaRefs(item, media, missing);
    });
  }
}

function resolveMediaRef(ref, media, missing, key) {
  const id = ref.slice(MEDIA_REF_PREFIX.length);
  if (media.has(id)) return clonePageValue(media.get(id));
  missing.add(id);
  // Strokes must stay an array for the canvas code; images keep the reference so nothing else is overwritten.
  return ["strokes", "left", "right"].includes(key) ? [] : ref;
}

// Loads referenced media back into the in-memory state before the first render.
async function hydrateStoredMedia() {
  const db = await openMediaDb();
  mediaStoreAvailable = Boolean(db);
  if (!db) return;
  navigator.storage?.persist?.().catch(() => {});
  storedMediaRefs = collectMediaRefs(state);
  const missing = await resolveMediaInto(state);
  if (!missing) {
    // Reading failed: new media is stored inline and nothing is deleted from IndexedDB this session.
    mediaStoreAvailable = false;
    window.setTimeout(() => notify("图片和手写暂时读取失败，请刷新页面；本次不会清理已存内容"), 600);
    return;
  }
  mediaHydrated = true;
  if (missing.size) window.setTimeout(() => notify(`有 ${missing.size} 份图片或手写没有找到，可从备份导入恢复`), 600);
}

// Replaces media references in `target` with the stored values.
// Resolves to the set of ids that were not found, or null when IndexedDB could not be read.
async function resolveMediaInto(target) {
  const refs = collectMediaRefs(target);
  if (!refs.size) return new Set();
  const media = new Map();
  try {
    await mediaTransaction("readonly", (store) => {
      refs.forEach((id) => {
        const request = store.get(id);
        request.addEventListener("success", () => {
          if (request.result !== undefined) media.set(id, request.result);
        });
      });
    });
  } catch {
    return null;
  }
  media.forEach((_, id) => persistedMediaIds.add(id));
  const missing = new Set();
  replaceMediaRefs(target, media, missing);
  return missing;
}

// Moves media still stored inline in localStorage into IndexedDB on first launch after the upgrade.
function migrateInlineMedia() {
  if (!mediaStoreAvailable) return;
  const raw = localStorage.getItem(STORAGE_KEY) || "";
  if (raw.includes('"data:') || raw.includes('"strokes":[{')) flushState();
}

function persistState() {
  autoSaveVersionBeforeEdit();
  syncCurrentPageGroup();
  dirtyEntryKeys.add(state.selectedDate);
  scheduleStateWrite();
}

function scheduleStateWrite() {
  hasPendingChanges = true;
  setSaveState("saving");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    // The write (tens of ms for a year of pages) runs when the browser is idle, not between keystrokes.
    if (typeof requestIdleCallback === "function") {
      requestIdleCallback(() => { if (hasPendingChanges) flushState(); }, { timeout: 800 });
    } else {
      flushState();
    }
  }, 180);
}

// The lastSavedAt of the journal currently in localStorage, read without parsing the whole payload.
// Only the top-level key is unescaped in the JSON, so text inside entries cannot match.
function readStoredRevision() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || "";
    return raw.match(/"lastSavedAt":"([^"]+)"/)?.[1] || null;
  } catch {
    return null;
  }
}

// A draft-only edit must not replace a newer body or a different input written in
// another window. Match spreads by id, as pages can be added or deleted elsewhere.
function mergeWindowDrafts(date, local, remote, draftOnly) {
  if (!local || !remote) return local || remote;
  normalizeEntry(remote, date);
  normalizeEntry(local, date);
  const target = draftOnly ? remote : local;
  const selectedId = local.pageGroups[local.activePageGroup].id;
  for (const group of local.pageGroups) {
    const changes = pendingDraftEdits.get(date + ":" + group.id);
    const incoming = remote.pageGroups.find(other => other.id === group.id);
    if (!incoming) {
      if (draftOnly && changes && hasEntryDrafts(group)) {
        // The other window deleted the spread or started with a different blank page.
        // Retain just the new draft, never revive deleted writing.
        const fresh = { ...createEntry(date), mode: group.mode, drafts: group.drafts };
        target.pageGroups.push(capturePageGroup(fresh, group));
      }
      continue;
    }
    const merged = { ...incoming.drafts };
    const conflicts = {};
    for (const field of changes?.fields || []) {
      const ours = group.drafts[field];
      const theirs = merged[field];
      if (theirs && theirs !== ours && theirs !== changes.base[field]) {
        conflicts[field] = theirs;
        if (field === "bullet") conflicts.bulletType = merged.bulletType;
      }
      if (ours) merged[field] = ours;
      else delete merged[field];
      if (field === "bullet") {
        if (ours) merged.bulletType = group.drafts.bulletType;
        else delete merged.bulletType;
      }
    }
    if (hasEntryDrafts({ drafts: conflicts })) {
      const copy = { ...createEntry(date), mode: group.mode, drafts: conflicts, title: "另一个窗口的草稿" };
      target.pageGroups.push(capturePageGroup(copy));
      draftConflict = true;
    }
    (draftOnly ? incoming : group).drafts = merged;
  }
  if (draftOnly) {
    const index = target.pageGroups.findIndex(group => group.id === selectedId);
    if (index !== -1) target.activePageGroup = index;
    applyPageGroup(target, target.pageGroups[target.activePageGroup], date);
  } else {
    // A different window may have added a spread after this one opened.
    for (const other of remote.pageGroups) {
      if (!hasEntryDrafts(other) || target.pageGroups.some(group => group.id === other.id)) continue;
      if (state.trash.some(item => item.date === date && trashedGroups(item).some(group => group.id === other.id))) continue;
      target.pageGroups.push(other);
    }
    target.drafts = { ...target.pageGroups[target.activePageGroup].drafts };
  }
  return target;
}

// Another window (tab, installed PWA) of the same origin saved the journal.
// This window adopts the stored journal but keeps the pages it has unsaved edits for,
// so neither window silently overwrites what the other wrote.
// `saved` must already be parsed; `refs` are the media references it held on disk.
function adoptExternalState(saved, refs, { keepEdited = false } = {}) {
  normalizeState(saved);
  const key = state.selectedDate;
  const localEntry = state.entries[key];
  if (keepEdited) {
    const draftDates = new Set([...pendingDraftEdits.values()].map(edit => edit.date));
    new Set([...dirtyEntryKeys, ...draftDates, key]).forEach((dirtyKey) => {
      if (!state.entries[dirtyKey]) return;
      const draftOnly = draftDates.has(dirtyKey) && !dirtyEntryKeys.has(dirtyKey);
      saved.entries[dirtyKey] = mergeWindowDrafts(dirtyKey, state.entries[dirtyKey], saved.entries[dirtyKey], draftOnly);
    });
    const remoteTrash = new Set(saved.trash.map((item) => item.id));
    saved.trash = [...saved.trash, ...state.trash.filter((item) => !remoteTrash.has(item.id))];
  } else if (localEntry && saved.entries[key]) {
    const remoteEntry = saved.entries[key];
    normalizeEntry(remoteEntry, key);
    const index = Number(localEntry.activePageGroup) || 0;
    if (index !== remoteEntry.activePageGroup && remoteEntry.pageGroups[index]) {
      remoteEntry.activePageGroup = index;
      applyPageGroup(remoteEntry, remoteEntry.pageGroups[index], key);
    }
  }
  saved.selectedDate = state.selectedDate;
  saved.calendarFocusDate = state.calendarFocusDate;
  saved.unlockedPacks = [...new Set([...(saved.unlockedPacks || []), ...(state.unlockedPacks || [])])];
  if (keepEdited && state.ribbon) saved.ribbon = state.ribbon;
  if (keepEdited && state.binding) saved.binding = state.binding;
  const currentPageChanged = localEntry !== saved.entries[key]
    && JSON.stringify(localEntry?.pageGroups || null) !== JSON.stringify(saved.entries[key]?.pageGroups || null);
  state = saved;
  if (keepEdited && !currentPageChanged && state.entries[key]) restoreEntryDrafts(state.entries[key]);
  knownStoredRevision = saved.lastSavedAt || null;
  storedMediaRefs = refs;
  return currentPageChanged;
}

function parseStoredJournal(raw) {
  try {
    const saved = JSON.parse(raw || "null");
    return saved?.version === 1 && isDayMap(saved.entries) ? saved : null;
  } catch {
    return null;
  }
}

function handleExternalStorageChange(event) {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  const revision = event.newValue.match(/"lastSavedAt":"([^"]+)"/)?.[1] || null;
  if (revision !== knownStoredRevision) syncExternalState(event.newValue);
  // The prepared stand-in pages would show the old content.
  discardPreparedBook();
}

async function syncExternalState(raw) {
  const saved = parseStoredJournal(raw);
  if (!saved) return;
  const refs = collectMediaRefs(saved);
  // Media is loaded before the swap, so this window never renders or re-saves bare references.
  if (refs.size && !(await resolveMediaInto(saved))) return;
  // Skip if this version is already known, or a newer save replaced it while media was loading.
  if (saved.lastSavedAt === knownStoredRevision || saved.lastSavedAt !== readStoredRevision()) return;
  syncEntryFromForm();
  const editing = hasPendingChanges || drawActive || pageTurnInProgress;
  const oldPacks = (state.unlockedPacks || []).join();
  const currentPageChanged = adoptExternalState(saved, refs, { keepEdited: editing });
  if (oldPacks !== state.unlockedPacks.join()) {
    renderPackShelf();
    renderRibbon();
  }
  // Edits still pending here are written on top of the adopted journal.
  if (editing) {
    if (pendingDraftEdits.size) scheduleStateWrite();
    else persistState();
  }
  applyGlobalSettings();
  if (currentPageChanged) {
    loadEntryIntoForm();
    notify("另一个窗口更新了这一页，已显示最新内容");
  } else {
    renderPageGroupNavigation();
    renderCalendar();
    scheduleStats();
    renderSearch();
    renderPageHistory();
  }
  renderTrash();
  renderBackupStatus();
}

// A window frozen in the background can miss storage events; check again when it returns.
function checkStoredRevision() {
  const revision = readStoredRevision();
  if (!revision || revision === knownStoredRevision) return;
  try {
    syncExternalState(localStorage.getItem(STORAGE_KEY));
  } catch {
    // Unreadable storage: keep the in-memory journal.
  }
}

function flushState(manual = false) {
  clearTimeout(saveTimer);
  try {
    const storedRevision = readStoredRevision();
    const stored = storedRevision && storedRevision !== knownStoredRevision
      ? parseStoredJournal(localStorage.getItem(STORAGE_KEY))
      : null;
    if (stored) {
      // Another window saved since this one last read storage. Merge first so its pages survive;
      // their media stays as references, which the serializer writes back unchanged.
      const media = collectMediaRefs(stored);
      const pageChanged = adoptExternalState(stored, media, { keepEdited: true });
      if (pageChanged) loadEntryIntoForm();
      resolveMediaInto(state).then(() => {
        if (pageChanged && media.size && stored === state) loadEntryIntoForm();
        renderCalendar();
        scheduleStats();
        renderTrash();
      });
    }
    syncAllPageGroups();
    const savedAt = new Date().toISOString();
    const payload = serializeStateForStorage({ ...state, lastSavedAt: savedAt });
    if (payload.pending.size) {
      // Media goes to IndexedDB first; the text save follows once it is stored.
      hasPendingChanges = true;
      setSaveState("saving");
      writePendingMedia(payload.pending);
      return false;
    }
    localStorage.setItem(STORAGE_KEY, payload.json);
    warnIfStorageNearlyFull(payload.json.length);
    state.lastSavedAt = savedAt;
    knownStoredRevision = savedAt;
    dirtyEntryKeys.clear();
    pendingDraftEdits.clear();
    storedMediaRefs = payload.refs;
    hasPendingChanges = false;
    setSaveState("saved");
    if (draftConflict) notify("两处同时编辑，另一份草稿已保存在同日续页");
    else if (manual === true) notify(hasEntryDrafts(state.entries[state.selectedDate])
      ? "已保存到本机，输入框里的草稿还没有添加"
      : "全部改动已保存到本机");
    draftConflict = false;
    scheduleMediaCleanup();
    return true;
  } catch (error) {
    hasPendingChanges = true;
    setSaveState("error");
    notify(error?.name === "QuotaExceededError" ? "本地空间不足，请先导出备份并删除大图" : "保存失败，请先导出备份");
    return false;
  }
}

function setSaveState(stateName) {
  const config = {
    // A blank page is created for today on launch; only pages with writing count as records.
    ready: { text: Object.entries(state.entries).some(([key, entry]) => !entry.sample && hasMeaningfulContent(entry, key)) ? "已载入本机记录" : "新手帐 · 保存在本机" },
    saving: { text: "正在保存…" },
    saved: { text: "已保存到本机" },
    error: { text: "保存失败 · 未写入" },
  }[stateName] || { text: "等待记录" };
  elements.saveState.dataset.state = stateName;
  elements.saveState.dataset.short = { saving: "存入中", saved: "已存", error: "未存" }[stateName] || "本机";
  elements.saveDetails?.querySelector("summary")?.setAttribute("aria-label", config.text + "，查看保存详情");
  elements.saveState.textContent = config.text;
  elements.saveState.setAttribute("aria-label", config.text);
  elements.saveState.title = config.text;
  if (elements.saveNowButton) elements.saveNowButton.textContent = stateName === "error" ? "重试保存" : "保存";
  if (elements.lastSavedTime) {
    const date = new Date(state.lastSavedAt || "");
    elements.lastSavedTime.textContent = Number.isNaN(date.getTime()) ? "暂无时间记录" : date.toLocaleString("zh-CN", { month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
  }
  if (elements.saveDetailsNote) elements.saveDetailsNote.textContent = stateName === "error"
    ? "最新改动尚未写入本机。请重试或导出备份，暂时不要关闭页面。"
    : "清除浏览器数据会移除本机记录。整本备份包含未提交的草稿，请妥善保管。";
}

function saveNow() {
  settlePageTurn();
  syncEntryFromForm();
  return flushState(true);
}

function handleSaveShortcut(event) {
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing || event.key.toLowerCase() !== "s") return;
  event.preventDefault();
  saveNow();
}

function handleBeforeUnload(event) {
  if (!hasPendingChanges || flushState()) return;
  event.preventDefault();
  event.returnValue = "";
}

function scheduleToastHide(delay) {
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    // Passive hints wait until the phone keyboard closes. Save errors and undo actions stay live.
    if (elements.actionToast.matches(".is-hint") && elements.body.classList.contains("is-writing") && isTouchNotebook()) return;
    // An action toast stays while the pointer or keyboard focus is on it.
    if (elements.actionToast.matches(".has-action:is(:hover, :focus-within)")) return scheduleToastHide(1500);
    elements.actionToast.classList.remove("is-visible", "has-action");
  }, delay);
}

// `action` adds one button (e.g. 撤销) and keeps the toast up long enough to reach it.
function notify(message, action = null) {
  if (!elements.actionToast) return;
  elements.actionToast.classList.remove("is-hint");
  elements.actionToast.replaceChildren(document.createTextNode(message));
  elements.actionToast.classList.toggle("has-action", Boolean(action));
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = action.label;
    button.addEventListener("click", () => {
      elements.actionToast.classList.remove("is-visible", "has-action");
      action.run();
    }, { once: true });
    elements.actionToast.append(button);
  }
  elements.actionToast.classList.add("is-visible");
  scheduleToastHide(action ? 8000 : 2200);
  // A light tap confirms the person's own action; toasts the app shows by itself stay silent.
  if ("vibrate" in navigator && navigator.userActivation?.isActive) navigator.vibrate(8);
}

// The cover is shown on every launch by default, and the notebook is opened by hand. The setting can
// show it only on the first launch of each day instead. The day is remembered per device, outside the journal and its backups.
const COVER_OPENED_KEY = "openpages.cover.openedOn";

function shouldShowCover() {
  if (state.coverDisplay === "always") return true;
  if (state.coverDisplay === "never") return false;
  try {
    return localStorage.getItem(COVER_OPENED_KEY) !== todayKey();
  } catch {
    return true;
  }
}

function rememberCoverOpened() {
  try {
    localStorage.setItem(COVER_OPENED_KEY, todayKey());
  } catch {
    // Storage blocked: the cover is shown again next time.
  }
}

// Switching closed → open changes the notebook's size and many colours and shadows at once.
// Transitions are held off across that switch, otherwise shadows on the whole spread repaint every
// frame for half a second right after the cover opens.
function settleBookState(afterwards) {
  let done = false;
  const release = () => {
    if (done) return;
    done = true;
    elements.body.classList.remove("is-book-settling");
    afterwards?.();
  };
  requestAnimationFrame(() => requestAnimationFrame(release));
  // Frames do not run while the page is hidden; transitions are never held off for long.
  window.setTimeout(release, 160);
}

function openNotebookWithoutCover() {
  window.clearTimeout(prepareBookTimer);
  // A stand-in cover prepared for an animated opening is put away first.
  if (preparedBook) {
    const { book, animations, inertNodes } = preparedBook;
    preparedBook = null;
    animations.forEach((animation) => animation.cancel());
    inertNodes.forEach((node) => { node.inert = false; });
    book.overlay.remove();
    elements.body.classList.remove("is-cover-leaving");
  }
  elements.body.classList.add("is-book-settling");
  elements.body.dataset.book = "open";
  elements.journalSpread.classList.add("is-opened-once");
  settleBookState();
}

// Opening and closing the notebook, played on a stand-in book above the real layout:
// the cover turns on its spine to lie flat on the left, the notebook slides to centre on its spine, then
// comes up to full size, showing the person's real pages all the way. The open layout is laid out and
// painted underneath before anything moves, and every moving part changes only transform or opacity.
// Closing plays the same timeline backwards.
const BOOK_TIMELINE = {
  total: 1260,
  move: { delay: 0, duration: 1150 },
  turn: { delay: 40, duration: 700 },
  backdrop: { delay: 560, duration: 560 },
  handOff: { delay: 1100, duration: 160 },
};

function focusEditorAfterOpening() {
  if (elements.body.dataset.inputMode === "write" && !usesWideLeaf() && window.matchMedia("(pointer: fine)").matches) {
    elements.journalEditor.focus({ preventScroll: true });
  }
}

function copyCoverMaterial(target, source) {
  const style = getComputedStyle(source);
  for (const property of ["backgroundColor", "backgroundImage", "backgroundSize", "backgroundPosition", "backgroundRepeat"]) {
    target.style[property] = style[property];
  }
}

// Builds the stand-in book over the open layout, which must already be in place. `closedRect` is where
// the closed cover sits; `backdrop` is the colour behind the closed notebook.
function buildBookStage(closedRect, backdrop) {
  const spread = elements.journalSpread;
  const cover = elements.openCoverButton;
  const boardSource = spread.querySelector(".notebook-cover") || spread;
  const board = boardSource.getBoundingClientRect();
  const pages = $$(".paper-page", spread).filter((page) => page.offsetWidth).map((page) => ({ page, rect: page.getBoundingClientRect() }));
  if (!board.width || !pages.length) return null;
  const twoPages = pages.length > 1;
  const spineX = twoPages ? (pages[0].rect.right + pages[1].rect.left) / 2 : board.left;
  const block = { left: spineX, top: board.top, width: board.right - spineX, height: board.height };
  const rightPage = pages[pages.length - 1];
  // One scale for both axes, so the pages are never squashed on the way up; the cover may then be a
  // little wider than the pages under it, as a real cover is.
  const scale = closedRect.height / block.height;
  const leafWidth = closedRect.width / scale;

  const overlay = document.createElement("div");
  overlay.className = "book-overlay";
  overlay.setAttribute("aria-hidden", "true");
  const shade = document.createElement("div");
  shade.className = "book-overlay__backdrop";
  shade.style.backgroundColor = backdrop;

  const stage = document.createElement("div");
  stage.className = "book-stage";
  Object.assign(stage.style, {
    left: `${block.left}px`, top: `${block.top}px`, width: `${block.width}px`, height: `${block.height}px`,
    perspective: `${Math.round(block.width * 4)}px`, perspectiveOrigin: twoPages ? "0 50%" : "50% 50%",
  });

  // A page is styled by the spread around it (its mode, palette, illustration, which page shows on a
  // phone), so each copy sits in an unstyled element carrying the spread's class and attributes.
  const placePage = (parent, page, originX, originY) => {
    const holder = document.createElement("div");
    holder.className = "book-stage__page";
    Object.assign(holder.style, { left: `${page.rect.left - originX}px`, top: `${page.rect.top - originY}px`, width: `${page.rect.width}px`, height: `${page.rect.height}px` });
    const context = document.createElement("div");
    context.className = "journal-spread book-stage__context";
    Object.assign(context.dataset, spread.dataset);
    context.append(clonePageForFlip(page.page));
    holder.append(context);
    parent.append(holder);
  };

  const boardRight = document.createElement("div");
  boardRight.className = `book-stage__board${twoPages ? " book-stage__board--right" : ""}`;
  copyCoverMaterial(boardRight, boardSource);
  placePage(boardRight, rightPage, block.left, block.top);
  const cast = document.createElement("div");
  cast.className = "book-stage__cast";
  boardRight.append(cast);

  const leaf = document.createElement("div");
  leaf.className = "book-stage__leaf";
  leaf.style.width = `${leafWidth}px`;
  const front = document.createElement("div");
  front.className = "book-stage__face";
  const coverHolder = document.createElement("div");
  coverHolder.className = "book-stage__cover";
  Object.assign(coverHolder.style, {
    width: `${closedRect.width}px`, height: `${closedRect.height}px`,
    transform: `scale(${1 / scale})`,
  });
  const coverCopy = cover.cloneNode(true);
  coverCopy.removeAttribute("id");
  coverCopy.tabIndex = -1;
  coverHolder.append(coverCopy);
  const frontShade = document.createElement("div");
  frontShade.className = "book-stage__shade";
  coverHolder.append(frontShade);
  front.append(coverHolder);

  // The inside of the cover. Turned with the leaf, it lies flat to the left of the spine, where the left page is.
  const back = document.createElement("div");
  back.className = "book-stage__face book-stage__face--back";
  back.style.width = `${block.width}px`;
  copyCoverMaterial(back, boardSource);
  if (twoPages) placePage(back, pages[0], spineX - block.width, block.top);
  // Turned about its own centre and then with the leaf, the back face lies just left of the spine.
  const backShade = document.createElement("div");
  backShade.className = "book-stage__shade";
  back.append(backShade);
  leaf.append(front, back);

  stage.append(boardRight, leaf);
  overlay.append(shade, stage);

  const closedTransform = `translate(${closedRect.left - block.left}px, ${closedRect.top - block.top}px) scale(${scale})`;
  // Lying open at the closed size, centred on its spine where the closed notebook was.
  const centredX = twoPages ? closedRect.left + closedRect.width / 2 - block.left : closedRect.left - block.left;
  const openSmallTransform = `translate(${centredX}px, ${closedRect.top - block.top}px) scale(${scale})`;
  return { overlay, shade, stage, board: boardRight, leaf, cast, frontShade, backShade, closedTransform, openSmallTransform };
}

// Creates the timeline forwards (opening) or backwards (closing); every animation starts at once.
function createBookAnimations(book, reverse) {
  const t = BOOK_TIMELINE;
  const timing = ({ delay, duration }, easing) => ({
    delay: reverse ? t.total - delay - duration : delay,
    duration, easing, fill: "both", direction: reverse ? "reverse" : "normal",
  });
  const turnEasing = "cubic-bezier(0.36, 0.02, 0.22, 1)";
  return [
    book.stage.animate([
      { transform: book.closedTransform, easing: "cubic-bezier(0.45, 0, 0.55, 1)" },
      { transform: book.openSmallTransform, offset: 0.52, easing: "cubic-bezier(0.3, 0.05, 0.12, 1)" },
      { transform: "translate(0px, 0px) scale(1)" },
    ], timing(t.move, "linear")),
    book.leaf.animate([{ transform: "rotateY(0deg)" }, { transform: "rotateY(-180deg)" }], timing(t.turn, turnEasing)),
    // Light: the cover darkens as it turns away, its inside brightens as it settles, and it shades the
    // first page while it is still low over it.
    book.frontShade.animate([{ opacity: 0 }, { opacity: 0.3, offset: 0.5 }, { opacity: 0.3 }], timing(t.turn, turnEasing)),
    book.backShade.animate([{ opacity: 0.32 }, { opacity: 0.32, offset: 0.5 }, { opacity: 0 }], timing(t.turn, turnEasing)),
    book.cast.animate([{ opacity: 0 }, { opacity: 0.55, offset: 0.16 }, { opacity: 0.18, offset: 0.5 }, { opacity: 0 }], timing(t.turn, turnEasing)),
    // The pages under the cover are square-cornered where the cover is rounded: at rest they would show
    // at its corners, so they come in only as the cover lifts.
    book.board.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1 }], timing(t.turn, turnEasing)),
    book.shade.animate([{ opacity: 1 }, { opacity: 0 }], timing(t.backdrop, "ease-in-out")),
    book.stage.animate([{ opacity: 1 }, { opacity: 0 }], timing(t.handOff, "linear")),
  ];
}

// The animations are made, and held at their first frame, as soon as the stand-in book is in the page:
// without them its plain styles would show for a frame or two (the cover at full size, an opaque
// backdrop). `start` lets them run and resolves when they have finished.
function holdBookStage(book, reverse) {
  const animations = createBookAnimations(book, reverse);
  animations.forEach((animation) => animation.pause());
  return {
    animations,
    start: () => {
      animations.forEach((animation) => animation.play());
      return Promise.all(animations.map((animation) => animation.finished));
    },
  };
}

// The first time the open notebook is drawn costs a few hundred milliseconds (its layout, paper and
// cover textures, the stand-in book), and in a click that shows as the cover sticking before it moves.
// So while the closed cover is on screen and nothing else happens, all of it is prepared underneath:
// the open layout, and the stand-in book posed exactly as the closed cover, with its animations made
// and held at their first frame. The click then only has to let them run.
let preparedBook = null;
let prepareBookTimer = 0;
// Where the closed cover sits, remembered from the last opening so closing need not lay out the closed
// notebook again while the window keeps its size.
let closedCoverGeometry = null;

function rememberClosedCover(rect, backdrop) {
  closedCoverGeometry = { rect, backdrop, width: window.innerWidth, height: window.innerHeight };
}

function scheduleBookPreparation(delay = 700) {
  window.clearTimeout(prepareBookTimer);
  prepareBookTimer = window.setTimeout(() => {
    if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(prepareNotebookOpening, { timeout: 1200 });
    else prepareNotebookOpening();
  }, delay);
}

// An upright cover cannot turn onto a landscape leaf at the same scale.
// Cross-fade only at this breakpoint, leaving the regular page turns intact.
function usesWideLeaf() {
  return window.matchMedia("(min-aspect-ratio: 5/4) and (max-height: 620px) and (max-width: 1100px)").matches;
}

function fadeWideLeaf() {
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    elements.journalSpread.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
  }
}

function prepareNotebookOpening() {
  if (preparedBook || elements.body.dataset.book !== "closed" || usesWideLeaf()) return;
  const cover = elements.openCoverButton;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof cover?.animate !== "function") return;
  const closedRect = cover.getBoundingClientRect();
  if (!closedRect.width) return;
  const backdrop = getComputedStyle(elements.body).backgroundColor;
  const coverHadFocus = document.activeElement === cover;
  rememberClosedCover(closedRect, backdrop);

  elements.body.classList.add("is-book-settling", "is-cover-leaving");
  elements.body.dataset.book = "open";
  elements.journalSpread.classList.add("is-opened-once");
  $(".view-stage").scrollTop = 0;
  const book = buildBookStage(closedRect, backdrop);
  if (!book) {
    elements.body.dataset.book = "closed";
    elements.body.classList.remove("is-cover-leaving");
    settleBookState();
    return;
  }
  // Until it opens, the stand-in cover is the cover: it takes the clicks, the keys and the focus, and the
  // notebook under it cannot be reached.
  const inertNodes = [...elements.body.children].filter((node) => node !== book.overlay && !node.inert && node.tagName !== "SCRIPT");
  inertNodes.forEach((node) => { node.inert = true; });
  book.overlay.classList.add("is-prepared");
  book.overlay.removeAttribute("aria-hidden");
  Object.assign(book.leaf, { tabIndex: 0 });
  book.leaf.setAttribute("role", "button");
  book.leaf.setAttribute("aria-label", cover.getAttribute("aria-label") || "打开手帐封面");
  book.leaf.addEventListener("click", openNotebook);
  book.leaf.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    openNotebook();
  });
  elements.body.append(book.overlay);
  const { animations } = holdBookStage(book, false);
  preparedBook = { book, animations, inertNodes };
  if (coverHadFocus) book.leaf.focus({ preventScroll: true });
  settleBookState();
}

// Puts the real closed cover back, for a new window size or new content; it is prepared again later.
function discardPreparedBook() {
  if (!preparedBook) return;
  const { book, animations, inertNodes } = preparedBook;
  preparedBook = null;
  const hadFocus = document.activeElement === book.leaf;
  animations.forEach((animation) => animation.cancel());
  inertNodes.forEach((node) => { node.inert = false; });
  book.overlay.remove();
  elements.body.classList.add("is-book-settling");
  elements.body.classList.remove("is-cover-leaving");
  elements.body.dataset.book = "closed";
  settleBookState();
  if (hadFocus) elements.openCoverButton.focus({ preventScroll: true });
  scheduleBookPreparation();
}

function openNotebook() {
  if (preparedBook) {
    openPreparedNotebook();
    return;
  }
  if (elements.body.dataset.book === "open" || elements.body.dataset.book === "opening") return;
  window.clearTimeout(prepareBookTimer);
  rememberCoverOpened();
  const cover = elements.openCoverButton;
  const closedRect = cover?.getBoundingClientRect();
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || usesWideLeaf() || !closedRect?.width || typeof cover.animate !== "function") {
    openNotebookWithoutCover();
    if (!reduceMotion && usesWideLeaf()) fadeWideLeaf();
    focusEditorAfterOpening();
    suggestSupportOnce();
    return;
  }
  const backdrop = getComputedStyle(elements.body).backgroundColor;
  rememberClosedCover(closedRect, backdrop);

  elements.body.classList.add("is-book-settling", "is-cover-leaving");
  elements.body.dataset.book = "open";
  elements.journalSpread.classList.add("is-opened-once");
  $(".view-stage").scrollTop = 0;
  const book = buildBookStage(closedRect, backdrop);
  if (!book) {
    elements.body.classList.remove("is-cover-leaving");
    settleBookState();
    focusEditorAfterOpening();
    return;
  }
  elements.body.append(book.overlay);
  const held = holdBookStage(book, false);
  const finish = finishOpeningOnce(book);
  // Two frames: the open layout and the stand-in book are painted while still, before anything moves.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!finish.done) held.start().then(finish, finish);
  }));
  // Frames do not run while the page is hidden; the notebook must never stay covered.
  window.setTimeout(finish, BOOK_TIMELINE.total + 1000);
}

function openPreparedNotebook() {
  const { book, animations, inertNodes } = preparedBook;
  preparedBook = null;
  rememberCoverOpened();
  book.overlay.classList.remove("is-prepared");
  book.overlay.setAttribute("aria-hidden", "true");
  book.leaf.removeAttribute("role");
  book.leaf.removeAttribute("tabindex");
  // The notebook becomes reachable once it is open: changing that now restyles the whole page in the
  // first frame of the turn.
  const finish = finishOpeningOnce(book, () => inertNodes.forEach((node) => { node.inert = false; }));
  animations.forEach((animation) => animation.play());
  Promise.all(animations.map((animation) => animation.finished)).then(finish, finish);
  window.setTimeout(finish, BOOK_TIMELINE.total + 1000);
}

function finishOpeningOnce(book, beforeFocus) {
  const finish = () => {
    if (finish.done) return;
    finish.done = true;
    book.overlay.remove();
    beforeFocus?.();
    // is-cover-opened keeps the arrival animations off: removing the suppression would start them now.
    elements.body.classList.add("is-cover-opened");
    elements.body.classList.remove("is-cover-leaving", "is-book-settling");
    focusEditorAfterOpening();
    suggestSupportOnce();
  };
  finish.done = false;
  return finish;
}

function closeNotebook() {
  if (elements.body.dataset.book !== "open" || elements.body.classList.contains("is-cover-leaving")) return;
  settlePageTurn();
  closeMobilePanel();
  if (elements.body.classList.contains("is-focus-mode")) toggleFocusMode(false);
  const cover = elements.openCoverButton;
  const showClosed = () => {
    flushState();
    elements.body.classList.add("is-book-settling");
    elements.body.dataset.book = "closed";
    settleBookState();
    cover?.focus({ preventScroll: true });
    scheduleBookPreparation();
  };
  if (usesWideLeaf() || window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof cover?.animate !== "function") {
    showClosed();
    if (usesWideLeaf()) fadeWideLeaf();
    return;
  }

  // Where the cover will rest, and the colour behind it. Unless the window changed size since it was
  // last open, both are known; otherwise they are read from the closed layout and switched back within
  // the same task, so it is laid out once but never painted.
  let closedRect;
  let backdrop;
  const known = closedCoverGeometry;
  if (known && known.width === window.innerWidth && known.height === window.innerHeight) {
    ({ rect: closedRect, backdrop } = known);
  } else {
    elements.body.classList.add("is-book-settling");
    elements.body.dataset.book = "closed";
    closedRect = cover.getBoundingClientRect();
    backdrop = getComputedStyle(elements.body).backgroundColor;
    elements.body.dataset.book = "open";
    rememberClosedCover(closedRect, backdrop);
  }
  const book = closedRect.width ? buildBookStage(closedRect, backdrop) : null;
  if (!book) {
    showClosed();
    return;
  }
  elements.body.append(book.overlay);
  const held = holdBookStage(book, true);
  elements.body.classList.add("is-cover-leaving");

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    // The backdrop is opaque and the stand-in cover rests exactly where the real one will be drawn.
    elements.body.classList.add("is-book-settling");
    elements.body.dataset.book = "closed";
    cover.focus({ preventScroll: true });
    settleBookState(() => {
      book.overlay.remove();
      elements.body.classList.remove("is-cover-leaving");
      scheduleBookPreparation();
    });
  };
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (finished) return;
    held.start().then(finish, finish);
    // Saved once the cover is already moving: the turn runs off the main thread, the save on it.
    flushState();
  }));
  window.setTimeout(() => { if (!finished) flushState(); finish(); }, BOOK_TIMELINE.total + 1000);
}

function appendEmptyState(parent, text, tagName = "li") {
  const empty = document.createElement(tagName);
  empty.className = "empty-state";
  empty.textContent = text;
  parent.append(empty);
}

function currentEntry() {
  const key = state.selectedDate;
  if (!state.entries[key]) {
    state.entries[key] = createEntry(key);
  }
  normalizeEntry(state.entries[key], key);
  return state.entries[key];
}

function createEntry(key) {
  const date = parseDate(key);
  return {
    title: defaultDayTitle(key),
    bookmarked: false,
    mode: "daily",
    // A week or month page can give its left page to handwriting instead of typed notes.
    leftInk: false,
    // Handwriting laid over a week's or month's right page: strokes in units of the page's width.
    marks: { left: [], right: [] },
    mood: "",
    text: "",
    html: "",
    focus: "",
    // No example tasks: a new page starts empty and the input carries the suggestion instead.
    tasks: [],
    tags: [],
    fragments: [],
    bullets: [],
    drafts: {},
    photos: [],
    metrics: { energy: 3, stress: 2, sleep: 7 },
    stamp: "",
    pageStyle: state?.pageStyle || "dot",
    pagePalette: "shiro",
    pageAccent: "#667b72",
    pageIllustration: state?.pageIllustration || "botanical",
    habits: { water: false, sleep: false, move: false, read: false },
    week: {},
    modules: {},
    stickers: [],
    ink: "",
    strokes: [],
    versions: [],
  };
}

function normalizeEntry(entry, key) {
  const fresh = createEntry(key);
  for (const [field, value] of Object.entries(fresh)) {
    if (entry[field] === undefined) entry[field] = value;
  }
  if (!Array.isArray(entry.tags)) entry.tags = [];
  if (!Array.isArray(entry.fragments)) entry.fragments = [];
  if (!Array.isArray(entry.bullets)) entry.bullets = [];
  if (!entry.drafts || typeof entry.drafts !== "object" || Array.isArray(entry.drafts)) entry.drafts = {};
  if (!Array.isArray(entry.photos)) entry.photos = [];
  // A media reference stands in for strokes until it is loaded from IndexedDB.
  if (!Array.isArray(entry.strokes) && !isMediaRef(entry.strokes)) entry.strokes = [];
  if (!Array.isArray(entry.versions)) entry.versions = [];
  if (!entry.metrics) entry.metrics = fresh.metrics;
  if (entry.stamp === undefined) entry.stamp = "";
  if (!entry.habits) entry.habits = fresh.habits;
  if (!entry.modules || typeof entry.modules !== "object") entry.modules = {};
  if (!entry.html && entry.text) entry.html = escapeHtml(entry.text).replace(/\n/g, "<br>");
  if (entry.mode === "bullet" && isLegacyBulletScaffold(entry.text || plainTextFromHtml(entry.html || ""))) {
    entry.text = "";
    entry.html = "";
  }
  ensurePageGroups(entry, key);
  const legacyTitle = `${parseDate(key).getMonth() + 1}月${parseDate(key).getDate()}日手帐`;
  [entry, ...entry.pageGroups].forEach((page) => {
    if (page.title === legacyTitle) page.title = defaultDayTitle(key);
    if (page.mode === "weekly" && /^\d+\/\d+ - \d+\/\d+ · 周计划$/.test(page.title || "")) page.title = defaultWeekTitle(key);
  });
  stripLegacyDateScaffold(entry);
  entry.pageGroups.forEach((group) => stripLegacyDateScaffold(group));
}

function stripLegacyDateScaffold(page) {
  const text = (page.text || plainTextFromHtml(page.html || "")).trim();
  const generated = {
    monthly: "本月想记住：\n\n重要日期：\n\n暂不安排：",
    weekly: "本周主题：\n\n想留白的时间：\n\n周末回看：",
  };
  const legacyFocus = {
    monthly: "给这个月留一条清楚的主线",
    weekly: "安排节奏，不把每天塞满",
  };
  if (generated[page.mode] && text === generated[page.mode]) {
    page.text = "";
    page.html = "";
  }
  if (legacyFocus[page.mode] && page.focus === legacyFocus[page.mode]) page.focus = "";
  if (page.mode === "monthly" && Array.isArray(page.tags)) page.tags = page.tags.filter((tag) => tag !== "月间");
  if (page.mode === "weekly" && Array.isArray(page.tags)) page.tags = page.tags.filter((tag) => tag !== "周计划");
}

function clonePageValue(value) {
  if (value === undefined || value === null) return value;
  return JSON.parse(JSON.stringify(value));
}

function pageScopeForMode(mode = "daily") {
  if (mode === "monthly") return "month";
  if (mode === "weekly") return "week";
  return "day";
}

function rememberPageGroup(entry, index = entry.activePageGroup || 0) {
  const group = entry.pageGroups?.[index];
  if (!group) return;
  if (!entry.lastPageGroupByScope || typeof entry.lastPageGroupByScope !== "object") {
    entry.lastPageGroupByScope = {};
  }
  entry.lastPageGroupByScope[pageScopeForMode(group.mode)] = group.id;
}

function findLastPageGroupIndex(entry, predicate) {
  for (let index = entry.pageGroups.length - 1; index >= 0; index -= 1) {
    if (predicate(entry.pageGroups[index], index)) return index;
  }
  return -1;
}

function findPageGroupForScale(entry, scale, key = state.selectedDate) {
  const wantedScope = scale === "month" ? "month" : scale === "week" ? "week" : "day";
  const rememberedId = entry.lastPageGroupByScope?.[wantedScope];
  let index = entry.pageGroups.findIndex(
    (group) => group.id === rememberedId && pageScopeForMode(group.mode) === wantedScope,
  );
  if (index >= 0) {
    if (wantedScope !== "day" || hasUserContent(entry.pageGroups[index], key)) return index;
    const meaningful = findLastPageGroupIndex(entry,
      (group) => pageScopeForMode(group.mode) === "day" && hasUserContent(group, key),
    );
    if (meaningful >= 0) return meaningful;
    return index;
  }

  const activeIndex = entry.activePageGroup || 0;
  if (pageScopeForMode(entry.pageGroups[activeIndex]?.mode) === wantedScope) {
    if (wantedScope !== "day" || hasUserContent(entry.pageGroups[activeIndex], key)) return activeIndex;
    const meaningful = findLastPageGroupIndex(entry,
      (group) => pageScopeForMode(group.mode) === "day" && hasUserContent(group, key),
    );
    if (meaningful >= 0) return meaningful;
    return activeIndex;
  }

  if (wantedScope === "day") {
    index = findLastPageGroupIndex(entry,
      (group) => pageScopeForMode(group.mode) === "day" && hasUserContent(group, key),
    );
    if (index >= 0) return index;
  }
  index = entry.pageGroups.findIndex((group) => pageScopeForMode(group.mode) === wantedScope);
  return index;
}

function capturePageGroup(entry, existing = {}) {
  const group = {
    id: existing.id || crypto.randomUUID(),
    createdAt: existing.createdAt || new Date().toISOString(),
  };
  PAGE_GROUP_FIELDS.forEach((field) => {
    group[field] = clonePageValue(entry[field]);
  });
  return group;
}

function ensurePageGroups(entry, key) {
  if (!Array.isArray(entry.pageGroups) || !entry.pageGroups.length) {
    entry.pageGroups = [capturePageGroup(entry)];
  }
  entry.pageGroups = entry.pageGroups.filter((group) => group && typeof group === "object");
  if (!entry.pageGroups.length) entry.pageGroups.push(capturePageGroup(entry));
  entry.pageGroups.forEach((group) => {
    if (!group.id) group.id = crypto.randomUUID();
    if (!group.createdAt) group.createdAt = new Date().toISOString();
    if (!group.drafts || typeof group.drafts !== "object" || Array.isArray(group.drafts)) group.drafts = {};
    const fresh = createEntry(key);
    PAGE_GROUP_FIELDS.forEach((field) => {
      if (group[field] === undefined) group[field] = clonePageValue(fresh[field]);
    });
  });
  const index = Number(entry.activePageGroup);
  entry.activePageGroup = Number.isInteger(index)
    ? Math.min(Math.max(index, 0), entry.pageGroups.length - 1)
    : 0;
  if (!entry.lastPageGroupByScope || typeof entry.lastPageGroupByScope !== "object") {
    entry.lastPageGroupByScope = {};
  }
  rememberPageGroup(entry, entry.activePageGroup);
}

function applyPageGroup(entry, group, key) {
  const fresh = createEntry(key);
  PAGE_GROUP_FIELDS.forEach((field) => {
    entry[field] = clonePageValue(group[field] === undefined ? fresh[field] : group[field]);
  });
  const index = entry.pageGroups?.findIndex((candidate) => candidate.id === group.id) ?? -1;
  if (index >= 0) rememberPageGroup(entry, index);
}

function syncPageGroup(entry, key) {
  if (!entry) return;
  ensurePageGroups(entry, key);
  const index = entry.activePageGroup || 0;
  entry.pageGroups[index] = capturePageGroup(entry, entry.pageGroups[index]);
}

function syncCurrentPageGroup() {
  const entry = state.entries?.[state.selectedDate];
  if (entry) syncPageGroup(entry, state.selectedDate);
}

function syncAllPageGroups() {
  Object.entries(state.entries || {}).forEach(([key, entry]) => {
    normalizeEntry(entry, key);
    syncPageGroup(entry, key);
  });
}

function pageHistoryKey() {
  const entry = currentEntry();
  return `${state.selectedDate}:${entry.pageGroups?.[entry.activePageGroup || 0]?.id || 0}`;
}

function plainTextFromHtml(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template.content.textContent || "";
}

function isLegacyBulletScaffold(text) {
  const compact = (text || "")
    .replace(/\s+/g, " ")
    .replace(/・/g, " ")
    .trim();
  return /^Key\s+•\s*任务\s*○\s*事件\s*-\s*笔记\s*>\s*迁移\s*Daily Log\s*•\s*○\s*-\s*Collection$/i.test(compact);
}

const WEEKDAY_NAMES = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

// "10月21日", for messages; dates are never shown in their stored form (2026-10-21).
function shortDateLabel(key) {
  const date = parseDate(key);
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function defaultDayTitle(key) {
  const date = parseDate(key);
  return `${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAY_NAMES[date.getDay()]}`;
}

// Titles the app generated for a day page: old ("10月16日手帐"), current ("10月16日 星期五"), or a continuation.
function isDefaultDayTitle(title) {
  return /^\d+月\d+日手帐$/.test(title || "")
    || /^\d+月\d+日 星期[一二三四五六日]$/.test(title || "")
    || /^\d+月\d+日 · 续页 \d+$/.test(title || "");
}

// One spelling for a week everywhere: "10月12日–18日", or "10月26日–11月1日" across months.
function weekRangeText(weekStartKey) {
  const start = parseDate(weekStartKey);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const endLabel = end.getMonth() === start.getMonth() ? `${end.getDate()}日` : `${end.getMonth() + 1}月${end.getDate()}日`;
  return `${start.getMonth() + 1}月${start.getDate()}日–${endLabel}`;
}

function defaultWeekTitle(weekStartKey) {
  return `${weekRangeText(weekStartKey)} · 周计划`;
}

// The top bar names the date in the app's own format; the native date field differs by
// browser and system language (e.g. 16/10/2026), so it stays underneath as the picker.
function renderTopDate() {
  if (!elements.topDateText) return;
  const key = calendarFocusKey();
  const date = parseDate(key);
  const scope = pageScopeForMode(currentEntry().mode);
  const year = key.slice(0, 4) === todayKey().slice(0, 4) ? "" : `${date.getFullYear()}年`;
  let text = `${year}${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAY_NAMES[date.getDay()].replace("星期", "周")}`;
  if (scope === "month") text = `${date.getFullYear()}年${date.getMonth() + 1}月`;
  const weekStart = scope === "week" ? calendarStorageKey("week", key) : null;
  if (weekStart) text = `${year}${weekRangeText(weekStart)}`;
  elements.topDateText.textContent = text;
  // The full date remains available in the native picker and on the paper.
  const month = date.getMonth() + 1;
  const compact = weekStart ? `${Number(weekStart.slice(5, 7))}/${Number(weekStart.slice(8))}起` :
    scope === "month" ? `${date.getFullYear()}/${month}` : `${month}/${date.getDate()}`;
  elements.topDateText.dataset.compact = compact;
  elements.topDateText.dataset.short = scope === "day" ? `${month}月${date.getDate()}日` : compact;
  elements.topDateText.title = text;
  if (elements.todayButton) {
    const scale = scope === "month" ? "month" : scope === "week" ? "week" : "day";
    const onToday = calendarStorageKey(scale, key) === calendarStorageKey(scale, todayKey());
    elements.todayButton.hidden = onToday;
    if (elements.footerTodayButton) elements.footerTodayButton.hidden = onToday;
  }
}

function goToToday() {
  settlePageTurn();
  const scope = pageScopeForMode(currentEntry().mode);
  navigateToCalendarPage(todayKey(), scope === "month" ? "month" : scope === "week" ? "week" : "day");
}

function formatDateLabel(key) {
  const date = parseDate(key);
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(date);
}

function setView(view) {
  pulsePage();
  elements.body.dataset.view = view;
  const titles = {
    today: "今日手帐",
    planner: "周计划",
    library: "素材库",
    open: "设置与数据",
  };
  elements.pageHeading.textContent = titles[view] || titles.today;
  if (view === "today") renderCalendarScaleNavigation();

  $$("[data-view-target]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.viewTarget === view);
  });

  if (view === "library") openMobilePanel("stickers");
  if (view === "open") openMobilePanel("open");
}

function loadEntryIntoForm() {
  const entry = currentEntry();
  restoreEntryDrafts(entry);
  const focusedDate = calendarFocusKey();
  elements.datePicker.value = focusedDate;
  elements.topDatePicker.value = focusedDate;
  renderTopDate();
  elements.entryTitle.value = entry.title;
  elements.moodSelect.value = entry.mood || "";
  elements.journalEditor.innerHTML = sanitizeEditorHtml(entry.html || "");
  refreshEditorHint();
  // A page with nothing written is truly empty, not an empty paragraph the caret cannot enter.
  if (elements.journalEditor.classList.contains("is-blank")) elements.journalEditor.replaceChildren();
  elements.journalText.value = entry.text || "";
  elements.focusInput.value = entry.focus;
  elements.modeFocusInput.value = entry.focus;
  elements.dateLabel.textContent = formatDateLabel(state.selectedDate);
  renderPageGroupNavigation();
  renderCalendar();
  renderTasks();
  renderHabits();
  renderWeek();
  renderTags();
  renderFragments();
  renderBullets();
  renderPhotos();
  renderMetrics();
  renderHealth();
  renderStamp();
  renderMode();
  setMobilePage(defaultMobilePage(entry.mode));
  renderPageAppearance();
  renderDayPageShelf();
  renderLinkedPlans();
  renderOnThisDay();
  renderCustomTemplates();
  renderStickers();
  scheduleStats();
  renderSearch();
  renderPlusPanel();
  renderPageHistory();
  renderMood();
  renderDailyPrompt();
  renderToolDock();
  restoreInk();
}

// A day entry can also hold the week or month plan that starts on it. Navigation, counts and
// page numbers only cover pages of the kind being shown, so a diary never turns into a plan.
function scopedGroupIndexes(entry, scope) {
  return entry.pageGroups
    .map((group, index) => (pageScopeForMode(group.mode) === scope ? index : -1))
    .filter((index) => index >= 0);
}

// Each page group is a spread of two numbered pages: position 0 is pages 1–2.
function pageRangeLabel(position) {
  return `${position * 2 + 1}–${position * 2 + 2}`;
}

function stepPageGroup(step) {
  const entry = currentEntry();
  const index = entry.activePageGroup || 0;
  const scoped = scopedGroupIndexes(entry, pageScopeForMode(entry.pageGroups[index]?.mode || entry.mode));
  const target = scoped[scoped.indexOf(index) + step];
  if (target !== undefined) selectPageGroup(target);
}

// CJK characters count one each, other scripts count by word, as in most Chinese editors.
function countWords(text) {
  const cjk = /[\u3400-\u9fff\uf900-\ufaff]/g;
  const characters = (text.match(cjk) || []).length;
  const words = (text.replace(cjk, " ").match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;
  return characters + words;
}

function renderSpreadScope(scope = pageScopeForMode(currentEntry().mode)) {
  if (!elements.spreadScopeLabel) return;
  const date = parseDate(state.selectedDate);
  const label = scope === "month" ? `${date.getMonth() + 1}月计划` : scope === "week" ? "本周计划" : `${date.getMonth() + 1}月${date.getDate()}日`;
  const words = countWords(currentEntry().text || "");
  // On phones the top bar already shows the date, so the footer keeps only the count there.
  elements.spreadScopeLabel.innerHTML = `<span class="spread-scope__date">${escapeHtml(label)}</span>${words ? `<span class="spread-scope__words">${words} 字</span>` : ""}`;
}

function renderPageGroupNavigation() {
  const entry = currentEntry();
  const index = entry.activePageGroup || 0;
  const mode = entry.pageGroups[index]?.mode || entry.mode || "daily";
  const scope = pageScopeForMode(mode);
  const scoped = scopedGroupIndexes(entry, scope);
  const position = Math.max(0, scoped.indexOf(index));
  const total = Math.max(1, scoped.length);
  const leftPage = position * 2 + 1;
  const rightPage = leftPage + 1;
  renderSpreadScope(scope);
  if (elements.spreadPosition) {
    const label = LAYOUT_LABELS[mode] || MODE_COPY[mode]?.editorLabel || "自由内页";
    elements.spreadPosition.textContent = `${pageRangeLabel(position)} / ${total * 2} 页`;
    elements.spreadPosition.title = label;
  }

  if (elements.leftPageNumber) elements.leftPageNumber.textContent = String(leftPage).padStart(3, "0");
  if (elements.rightPageNumber) elements.rightPageNumber.textContent = String(rightPage).padStart(3, "0");
  if (elements.prevSpreadButton) elements.prevSpreadButton.disabled = position === 0;
  if (elements.nextSpreadButton) elements.nextSpreadButton.disabled = position >= total - 1;
  if (elements.addSpreadButton) {
    // Plans are one spread per week or month; adding pages belongs to diary days.
    elements.addSpreadButton.hidden = scope !== "day";
    elements.addSpreadButton.disabled = false;
    elements.addSpreadButton.setAttribute("aria-label", `在后面续两页，当前第 ${pageRangeLabel(position)} 页，共 ${total * 2} 页`);
  }
  if (elements.bookmarkPageButton) {
    const label = entry.bookmarked ? "移除当前内页书签" : "为当前内页添加书签";
    elements.bookmarkPageButton.setAttribute("aria-pressed", String(Boolean(entry.bookmarked)));
    elements.bookmarkPageButton.setAttribute("aria-label", label);
    elements.bookmarkPageButton.title = label;
    elements.bookmarkPageButton.disabled = pageTurnInProgress;
  }
}

function togglePageBookmark() {
  currentEntry().bookmarked = !currentEntry().bookmarked;
  persistState();
  renderPageGroupNavigation();
  renderSearch();
  scheduleStats();
  notify(currentEntry().bookmarked ? "已夹入书签" : "已移除书签");
}

function linkedPlansForDate(key) {
  const links = [];
  for (const scale of ["week", "month"]) {
    const sourceKey = calendarStorageKey(scale, key);
    const source = state.entries[sourceKey];
    if (!source) continue;
    pageGroupsForRead(source, sourceKey).forEach((group, index) => {
      if (pageScopeForMode(group.mode) !== scale) return;
      const text = scale === "week" ? group.week?.[key] : group.modules?.monthly?.priorities;
      if (String(text || "").trim()) links.push({ key: sourceKey, index, scale, text: String(text) });
    });
  }
  return links;
}

function renderLinkedPlans() {
  if (!elements.linkedPlans) return;
  const originKey = state.selectedDate;
  const links = pageScopeForMode(currentEntry().mode) === "day" ? linkedPlansForDate(state.selectedDate) : [];
  elements.linkedPlans.hidden = !links.length;
  elements.linkedPlansMeta.textContent = links.length ? `${links.length} 条` : "";
  elements.linkedPlansList.replaceChildren();
  links.forEach(({ key, index, scale, text }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = `<small>${scale === "week" ? "周计划 · 当天安排" : "月计划 · 本月重点"}</small><span>${escapeHtml(text)}</span><svg aria-hidden="true"><use href="#icon-redo"></use></svg>`;
    button.title = scale === "week" ? "打开原周计划" : "打开原月计划";
    button.addEventListener("click", () => openPageGroupForDate(key, index, { focusDate: originKey }));
    elements.linkedPlansList.append(button);
  });
}

// Day One style "On this day": earlier years' day pages for the same date, only when they have content.
function onThisDayPages(key) {
  const selected = parseDate(key);
  const pages = [];
  for (let offset = 1; offset <= 10; offset += 1) {
    const date = new Date(selected);
    date.setFullYear(selected.getFullYear() - offset);
    if (date.getDate() !== selected.getDate()) continue;
    const pastKey = toDateKey(date);
    const entry = state.entries[pastKey];
    if (!entry) continue;
    const index = pageGroupsForRead(entry, pastKey).findIndex((group) => pageScopeForMode(group.mode) === "day" && hasUserContent(group, pastKey));
    if (index < 0) continue;
    const group = entry.pageGroups[index];
    const text = plainTextFromHtml(group.html || "").trim() || group.text?.trim() || group.focus?.trim() || "";
    const excerpt = text.replace(/\s+/g, " ").slice(0, 80) || (group.photos?.length ? `${group.photos.length} 张照片` : group.strokes?.length ? "手写记录" : "");
    pages.push({ key: pastKey, index, years: offset, title: group.title || "", excerpt });
  }
  return pages;
}

function renderOnThisDay() {
  if (!elements.onThisDay) return;
  const pages = pageScopeForMode(currentEntry().mode) === "day" ? onThisDayPages(state.selectedDate) : [];
  elements.onThisDay.hidden = !pages.length;
  elements.onThisDayMeta.textContent = pages.length ? `${pages.length} 年` : "";
  elements.onThisDayList.replaceChildren();
  pages.forEach(({ key, index, years, title, excerpt }) => {
    const button = document.createElement("button");
    button.type = "button";
    const then = parseDate(key);
    button.innerHTML = `<small>${years} 年前 · ${then.getFullYear()}年 ${WEEKDAY_NAMES[then.getDay()]}</small><span>${escapeHtml(excerpt || title || "打开那一天")}</span><svg aria-hidden="true"><use href="#icon-redo"></use></svg>`;
    button.title = `打开${shortDateLabel(key)}的日页`;
    button.addEventListener("click", () => {
      elements.onThisDay.open = false;
      openPageGroupForDate(key, index);
    });
    elements.onThisDayList.append(button);
  });
}

function renderDayPageShelf() {
  if (!elements.dayPageShelfList || !elements.dayPageShelfMeta) return;
  const key = calendarStorageKey("day", calendarFocusKey());
  const date = parseDate(key);
  const entry = state.entries[key];
  elements.dayPageShelfList.replaceChildren();
  if (elements.recordPageCategory) {
    elements.recordPageCategory.textContent = `追加到 ${date.getMonth() + 1}月${date.getDate()}日`;
  }
  if (!entry) {
    elements.dayPageShelfMeta.textContent = `${date.getMonth() + 1}月${date.getDate()}日 · 还没有内页`;
    const empty = document.createElement("span");
    empty.className = "day-page-shelf__empty";
    empty.textContent = "还没有记录内页";
    elements.dayPageShelfList.append(empty);
    return;
  }

  normalizeEntry(entry, key);
  const dayPages = entry.pageGroups
    .map((group, index) => ({ group, index }))
    .filter(({ group }) => pageScopeForMode(group.mode) === "day");
  elements.dayPageShelfMeta.textContent = `${date.getMonth() + 1}月${date.getDate()}日 · 共 ${dayPages.length * 2} 页`;
  dayPages.forEach(({ group, index }, shelfIndex) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "day-page-shelf__item";
    button.classList.toggle("is-active", key === state.selectedDate && index === (entry.activePageGroup || 0));
    const label = LAYOUT_LABELS[group.mode] || MODE_COPY[group.mode]?.editorLabel || "自由内页";
    button.innerHTML = `<span>${pageRangeLabel(shelfIndex)}</span><strong>${escapeHtml(label)}</strong>`;
    button.setAttribute("aria-label", `打开${shortDateLabel(key)}的${label}`);
    button.addEventListener("click", () => openPageGroupForDate(key, index));
    elements.dayPageShelfList.append(button);
  });
}

function renderStamp() {
  const entry = currentEntry();
  const stampMap = {
    sunny: "晴",
    calm: "静",
    busy: "忙",
    tired: "休",
    spark: "灵",
    low: "雨",
    tense: "紧",
  };
  elements.dailyStampIcon.textContent = entry.stamp || stampMap[entry.mood] || "印";
  elements.dailyStampButton.classList.toggle("is-stamped", Boolean(entry.stamp));
}

function applyDailyStamp() {
  const entry = currentEntry();
  const options = ["晴", "静", "书", "行", "休", "灵", "毕"];
  const current = options.indexOf(entry.stamp);
  entry.stamp = options[(current + 1) % options.length];
  renderStamp();
  scheduleStats();
  notify(`已盖今日印章：${entry.stamp}`);
  persistState();
}

function migrateOpenTasks() {
  const entry = currentEntry();
  const openTasks = entry.tasks.filter((task) => !task.done && !DEFAULT_TASK_TEXTS.includes(task.text));
  if (!openTasks.length) {
    elements.workflowNote.textContent = "今天没有未完成任务。";
    notify("今天没有需要迁移的任务");
    return;
  }
  const next = parseDate(state.selectedDate);
  next.setDate(next.getDate() + 1);
  const nextKey = toDateKey(next);
  if (!state.entries[nextKey]) state.entries[nextKey] = createEntry(nextKey);
  normalizeEntry(state.entries[nextKey], nextKey);
  const nextEntry = state.entries[nextKey];
  openTasks.forEach((task) => {
    if (!nextEntry.tasks.some((candidate) => candidate.text === task.text)) {
      nextEntry.tasks.push({ id: crypto.randomUUID(), text: task.text, done: false, migratedFrom: state.selectedDate });
    }
  });
  entry.fragments.unshift({
    id: crypto.randomUUID(),
    text: `${openTasks.length} 个未完成任务已挪到${shortDateLabel(nextKey)}`,
    createdAt: new Date().toISOString(),
  });
  elements.workflowNote.textContent = `已把 ${openTasks.length} 个任务挪到${shortDateLabel(nextKey)}。`;
  renderFragments();
  renderCalendar();
  notify(`已迁移 ${openTasks.length} 个任务`);
  persistState();
}

// Measure the rotated border box, without overwriting the preferred size when
// the notebook temporarily gets shorter (e.g. rotating a phone).
function stickerFootprint(width, height, sticker, paperWidth, paperHeight) {
  const angle = (Number(sticker.rotate) || 0) * Math.PI / 180;
  const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle));
  const w = width * cos + height * sin, h = width * sin + height * cos;
  const limit = Math.min(1.8, Math.max(1, paperWidth - 12) / w, Math.max(1, paperHeight - 12) / h);
  const scale = Math.min(limit, clamp(Number(sticker.scale) || 1, 0.6, 1.8));
  return { w: w * scale, h: h * scale, scale, limit };
}

// Only taps need automatic placement. Search near the usual insertion point,
// favouring space between items and using least overlap on a crowded page.
function stickerSpot(width, height, box, occupied, preferredY) {
  const minX = box.w / 2 + 6, minY = box.h / 2 + 6;
  const maxX = width - minX, maxY = height - minY;
  // With room for just two columns, leave the other one free for a second photo.
  const twoColumns = width >= box.w * 2 + 22 && width < box.w * 3 + 24;
  const startX = twoColumns ? width / 4 : width / 2;
  const startY = clamp(preferredY, minY, maxY);
  let best;
  function consider(x, y) {
    const left = x - box.w / 2 - 5, top = y - box.h / 2 - 5;
    let overlap = 0, covered = 0;
    for (const rect of occupied) {
      const w = Math.min(rect.right, left + box.w + 10) - Math.max(rect.left, left);
      const h = Math.min(rect.bottom, top + box.h + 10) - Math.max(rect.top, top);
      if (w <= 0 || h <= 0) continue;
      if (rect.control) covered += w * h;
      else overlap += w * h;
    }
    const distance = Math.hypot(startX - x, startY - y);
    if (!best || overlap < best.overlap || (overlap === best.overlap &&
        (covered < best.covered || (covered === best.covered && distance < best.distance)))) {
      best = { x, y, overlap, covered, distance };
    }
  }
  consider(startX, startY);
  if (!best.overlap && !best.covered) return best;
  // Include the edges even when the gutter between two photos is very narrow.
  for (let col = 0; col <= 16; col++) {
    for (let row = 0; row <= 20; row++) {
      consider(minX + (maxX - minX) * col / 16, minY + (maxY - minY) * row / 20);
    }
  }
  return best;
}

function positionSticker(button, sticker, moving = false, automatic = false) {
  const layer = elements.stickerLayer;
  const w = layer.clientWidth, h = layer.clientHeight;
  if (!w || !h) return;
  const both = [".paper-page--left", ".paper-page--right"].every((sel) =>
    elements.journalSpread.querySelector(sel)?.getClientRects().length);
  const box = stickerFootprint(button.offsetWidth, button.offsetHeight, sticker, w, h);
  button.style.scale = String(box.scale);
  button.dataset.maxScale = String(box.limit);
  if (automatic) {
    const origin = layer.getBoundingClientRect();
    const controls = $$(".journal-spread .paper-header, #entryContext, #dailyPrompt, #dailyStampButton, .document-footer .spread-nav, .document-footer .save-controls");
    const occupied = [...layer.children, ...controls]
      .filter(node => node !== button && node.getClientRects().length)
      .map(node => {
        const rect = node.getBoundingClientRect();
        return { control: node.parentElement !== layer, left: rect.left - origin.left, right: rect.right - origin.left,
          top: rect.top - origin.top, bottom: rect.bottom - origin.top };
      });
    if (both) occupied.push({ left: w / 2 - 8, right: w / 2 + 8, top: 0, bottom: h });
    const spot = stickerSpot(w, h, box, occupied, h * 0.58);
    sticker.x = spot.x - button.offsetWidth / 2;
    sticker.y = spot.y - button.offsetHeight / 2;
  }
  const side = both ? (sticker.x + button.offsetWidth / 2 < w / 2 ? "left" : "right")
    : elements.journalSpread.dataset.mobilePage === "ink" ? "right" : "left";
  const width = both ? w / 2 : w;
  if (!sticker.side || !Number.isFinite(sticker.rx) || !Number.isFinite(sticker.ry) || moving) {
    sticker.side = side;
    sticker.rx = clamp((sticker.x + button.offsetWidth / 2 - (both && side === "right" ? width : 0)) / width, 0, 1);
    sticker.ry = clamp((sticker.y + button.offsetHeight / 2) / h, 0, 1);
  }
  if (!both && sticker.side !== side) {
    button.style.display = "none";
    return;
  }
  const padX = (box.w - button.offsetWidth) / 2 + 6;
  const padY = (box.h - button.offsetHeight) / 2 + 6;
  const x = width * sticker.rx + (both && sticker.side === "right" ? width : 0);
  button.style.left = clamp(x - button.offsetWidth / 2, padX, w - button.offsetWidth - padX) + "px";
  button.style.top = clamp(h * sticker.ry - button.offsetHeight / 2, padY, h - button.offsetHeight - padY) + "px";
}

function updateStickerTools() {
  const tools = $("#cutoutTools"), selected = elements.stickerLayer.querySelector(".is-selected");
  tools.hidden = !selected?.getClientRects().length;
  elements.deleteStickerButton.hidden = tools.hidden;
  elements.stickerLayer.classList.toggle("has-selection", !tools.hidden);
  if (tools.hidden) return;
  frameSelectedSticker(selected);
  const scale = Number(selected.style.scale);
  tools.querySelector('[data-op="-0.15"]').disabled = scale <= 0.6001;
  tools.querySelector('[data-op="0.15"]').disabled = scale >= Number(selected.dataset.maxScale) - 0.0001;
  const rect = selected.getBoundingClientRect();
  const page = elements.stickerLayer.getBoundingClientRect();
  // Leave room to see and drag a photo while adjusting it. A low phone in
  // landscape has more space alongside the photo than above it.
  if (page.height < 380 && page.width >= 480) {
    tools.dataset.place = rect.right + 138 < window.innerWidth ? "right" : "left";
    tools.style.top = page.top + 10 + "px";
  } else if (rect.bottom > window.innerHeight - 155 && rect.top - page.top > 78) {
    tools.dataset.place = "above";
    tools.style.top = rect.top - 70 + "px";
  } else {
    delete tools.dataset.place;
    tools.style.top = "";
  }
}

// The frame lives on the layer so that the torn edges of tape, the ticket
// notches and the stamp's own border stay intact when a sticker is selected.
function frameSelectedSticker(button) {
  const frame = elements.stickerLayer.style;
  const scale = Number(button.style.scale);
  frame.setProperty("--selection-x", button.offsetLeft + button.offsetWidth / 2 + "px");
  frame.setProperty("--selection-y", button.offsetTop + button.offsetHeight / 2 + "px");
  frame.setProperty("--selection-w", button.offsetWidth * scale + 10 + "px");
  frame.setProperty("--selection-h", button.offsetHeight * scale + 10 + "px");
  frame.setProperty("--selection-angle", button.style.getPropertyValue("--rotate"));
}

function showBooks() {
  try {
    const books = [{ id: "", name: "我的手帐" }, ...localBooks()];
    $("#bookChoices").replaceChildren(...books.map(({ id, name }) => {
      const button = document.createElement("button");
      button.textContent = name + (id === bookId ? " · 当前" : "");
      button.disabled = id === bookId;
      button.onclick = () => openBook(id);
      return button;
    }));
    $("#bookDialog").showModal();
  } catch { notify("书架读取失败，请先备份本册"); }
}

function openBook(id) {
  if (hasPendingChanges && !flushState()) {
    $("#bookDialog").close();
    return notify("本册尚未保存，请确认保存成功后再切换");
  }
  location.assign(location.pathname + (id ? "?book=" + id : ""));
}

function bindJournalExtras() {
  for (const trigger of [elements.privacyButton, $("#shadeMobile")]) {
    trigger.onclick = () => $("#privacyShade").showModal();
  }
  $("#bookshelf").onclick = showBooks;
  if (bookId) $("#returnToNotebook span").textContent = localBooks().find((book) => book.id === bookId)?.name || "我的手帐";
  $("#createBook").onsubmit = (event) => {
    event.preventDefault();
    const name = $("#newBookName").value.trim();
    try {
      const books = localBooks();
      if (!name || name === "我的手帐" || books.some((book) => book.name === name)) {
        $("#bookHint").textContent = "请取一个尚未使用的名字";
        return;
      }
      const id = crypto.randomUUID();
      localStorage.setItem(BOOK_LIST_KEY, JSON.stringify([...books, { id, name }]));
      $("#newBookName").value = "";
      openBook(id);
    } catch { $("#bookHint").textContent = "无法创建手帐，请检查本机存储空间"; }
  };
  $("#cutoutFile").onchange = async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    const key = pageHistoryKey();
    try {
      const photo = await compressPhoto(file, true);
      if (key !== pageHistoryKey()) return notify("已换页，请在目标页重新选择照片");
      closeMobilePanel();
      addSticker("photo", undefined, undefined, photo);
    } catch { notify("无法读取照片，请换一张试试"); }
  };
  $("#cutoutTools").onclick = (event) => {
    const op = event.target.closest("button")?.dataset.op;
    const item = currentEntry().stickers.find((sticker) => sticker.id === selectedStickerId);
    if (!op || !item) return;
    if (op === "delete") return deleteSelectedSticker();
    if (op === "done") selectedStickerId = null;
    else {
      if (op === "rotate") item.rotate = (Number(item.rotate || 0) + 15) % 360;
      else {
        const selected = elements.stickerLayer.querySelector(".is-selected");
        item.scale = clamp(Number(selected.style.scale) + Number(op), 0.6, Number(selected.dataset.maxScale));
      }
      persistState();
    }
    renderStickers();
  };
  document.addEventListener("pointerdown", (event) => {
    if (!selectedStickerId || event.target.closest(".placed-sticker,#cutoutTools,#rightDock,dialog,[data-open-mobile-panel]")) return;
    selectedStickerId = null;
    elements.stickerLayer.querySelector(".is-selected")?.classList.remove("is-selected");
    updateStickerTools();
  }, true);
  if (typeof ResizeObserver === "function") new ResizeObserver(() => { if (!dragSticker) renderStickers(); }).observe(elements.stickerLayer);
}

// CSS decorations use a local sprite (scripts/build-card-stickers.cjs).
// Never rasterize the editor DOM: it may also contain private, unfinished work.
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
  const entry = clonePageValue(capturePageGroup(currentEntry()));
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


function downloadJson(payload, filename) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}

function calendarScaleForMode(mode) {
  if (mode === "monthly") return "month";
  if (mode === "weekly") return "week";
  return "day";
}

function calendarFocusKey() {
  return state.calendarFocusDate || state.selectedDate || todayKey();
}

function calendarStorageKey(scale, focusKey = calendarFocusKey()) {
  const date = parseDate(focusKey);
  if (scale === "month") {
    date.setDate(1);
    return toDateKey(date);
  }
  if (scale === "week") return toDateKey(startOfWeek(date));
  return toDateKey(date);
}

function createCalendarPage(key, mode, appearance = {}) {
  const fresh = createEntry(key);
  fresh.mode = mode;
  fillEntryFromTemplate(fresh, modePresets()[mode]);
  const date = parseDate(key);
  if (mode === "monthly") fresh.title = `${date.getFullYear()}年${date.getMonth() + 1}月 · 月计划`;
  if (mode === "weekly") fresh.title = defaultWeekTitle(key);
  if (mode === "daily") fresh.title = defaultDayTitle(key);
  fresh.pageStyle = mode === "monthly" ? "grid" : mode === "weekly" ? "line" : appearance.pageStyle || state.pageStyle || "dot";
  fresh.pagePalette = appearance.pagePalette || "shiro";
  fresh.pageAccent = appearance.pageAccent || PAGE_PALETTES[fresh.pagePalette] || PAGE_PALETTES.shiro;
  fresh.pageIllustration = appearance.pageIllustration || state.pageIllustration || "botanical";
  return fresh;
}

function ensureCalendarPage(key, scale) {
  const mode = { month: "monthly", week: "weekly", day: "daily" }[scale] || "daily";
  const existing = state.entries[key];
  if (!existing) {
    const appearance = state.entries[state.selectedDate] || {};
    const fresh = createCalendarPage(key, mode, appearance);
    state.entries[key] = fresh;
    normalizeEntry(fresh, key);
    return { entry: fresh, index: 0, mode };
  }

  normalizeEntry(existing, key);
  syncPageGroup(existing, key);
  let index = findPageGroupForScale(existing, scale, key);
  if (index < 0) {
    const fresh = createCalendarPage(key, mode, existing);
    existing.pageGroups.push(capturePageGroup(fresh));
    index = existing.pageGroups.length - 1;
  }
  return { entry: existing, index, mode };
}

function activateCalendarPageForDate(key, scale) {
  const result = ensureCalendarPage(key, scale);
  result.entry.activePageGroup = result.index;
  applyPageGroup(result.entry, result.entry.pageGroups[result.index], key);
  return result;
}

function openPageGroupForDate(key, index, options = {}) {
  settlePageTurn();
  if (!key) return;
  syncEntryFromForm();
  const entry = state.entries[key];
  if (!entry) return;
  normalizeEntry(entry, key);
  const target = Math.min(Math.max(index, 0), entry.pageGroups.length - 1);
  state.calendarFocusDate = options.focusDate || key;
  if (key === state.selectedDate) {
    if ((entry.activePageGroup || 0) === target) {
      applyPageGroup(entry, entry.pageGroups[target], key);
      loadEntryIntoForm();
      persistState();
    } else {
      selectPageGroup(target);
    }
    closeMobilePanel();
    return;
  }
  entry.activePageGroup = target;
  applyPageGroup(entry, entry.pageGroups[target], key);
  selectDate(key);
  closeMobilePanel();
}

function navigateToCalendarPage(focusKey, scale = "day") {
  settlePageTurn();
  if (!focusKey) return;
  syncEntryFromForm();
  state.calendarFocusDate = focusKey;
  const targetKey = calendarStorageKey(scale, focusKey);
  const { entry, index, mode } = ensureCalendarPage(targetKey, scale);

  if (targetKey === state.selectedDate) {
    if ((entry.activePageGroup || 0) === index) {
      applyPageGroup(entry, entry.pageGroups[index], targetKey);
      loadEntryIntoForm();
      persistState();
    } else {
      selectPageGroup(index);
    }
  } else {
    entry.activePageGroup = index;
    applyPageGroup(entry, entry.pageGroups[index], targetKey);
    selectDate(targetKey);
  }

  // No toast: the page itself changes, and the top bar names the new date and scale.
}

function openCalendarScale(scale) {
  navigateToCalendarPage(calendarFocusKey(), scale);
}

function renderCalendarScaleNavigation(mode = currentEntry().mode) {
  const scale = calendarScaleForMode(mode);
  elements.calendarScaleButtons.forEach((button) => {
    const active = button.dataset.calendarScale === scale;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  const labels = {
    month: ["上个月", "下个月", "月计划"],
    week: ["上一周", "下一周", "周计划"],
    day: ["前一天", "后一天", "今日手帐"],
  }[scale];
  elements.prevDayButton.title = labels[0];
  elements.prevDayButton.setAttribute("aria-label", labels[0]);
  elements.nextDayButton.title = labels[1];
  elements.nextDayButton.setAttribute("aria-label", labels[1]);
  if (elements.body.dataset.view === "today") elements.pageHeading.textContent = labels[2];
}

// Page turns are short and never block input. A new tap during a turn settles it at once
// (its final content is applied) and continues; taps in quick succession skip the animation,
// like flicking through paper.
const TURN_MS_WIDE = 460;
const TURN_MS_NARROW = 400;
const RUSH_WINDOW_MS = 650;
let pendingTurnCommit = null;
let lastRushAt = -Infinity;

function turnDurationNow() {
  return window.matchMedia("(max-width: 760px)").matches ? TURN_MS_NARROW : TURN_MS_WIDE;
}

function settlePageTurn() {
  if (!pageTurnInProgress) return false;
  clearTimeout(pageTurnSwapTimer);
  const commit = pendingTurnCommit;
  pendingTurnCommit = null;
  commit?.();
  lastRushAt = performance.now();
  finishPageTurn();
  return true;
}

// True when the person is moving through pages quickly; the next turn then happens without animation.
function isRushing() {
  const rushing = performance.now() - lastRushAt < RUSH_WINDOW_MS;
  if (rushing) lastRushAt = performance.now();
  return rushing;
}

function selectDate(key) {
  settlePageTurn();
  if (!key || key === state.selectedDate) return;
  syncEntryFromForm();
  pageTurnCompletion = null;
  const preservedMobilePage = mobilePageForTransition(currentEntry().mode, state.entries[key]?.mode || "daily", elements.journalSpread.dataset.mobilePage);
  const direction = key > state.selectedDate ? "forward" : "backward";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (elements.body.dataset.book !== "open" || reduceMotion || isRushing()) {
    commitSelectedDate(key);
    setMobilePage(preservedMobilePage);
    return;
  }

  const previousSpread = capturePageFlipSnapshot();
  commitSelectedDate(key);
  setMobilePage(preservedMobilePage);
  pageTurnInProgress = true;
  swayRibbon();
  if (!startLeafTurn(direction, turnDurationNow(), previousSpread)) {
    pageTurnInProgress = false;
    return;
  }
  setDateNavigationDisabled(true);
}

function clonePageForFlip(source) {
  const clone = source.cloneNode(true);
  clone.classList.add("page-flip-engine__content");
  clone.setAttribute("aria-hidden", "true");
  clone.inert = true;
  clone.querySelectorAll("[id]").forEach((node) => {
    node.dataset.sourceId = node.id;
    node.removeAttribute("id");
  });
  clone.querySelectorAll("[contenteditable]").forEach((node) => node.setAttribute("contenteditable", "false"));

  const sourceFields = source.querySelectorAll("input, textarea, select");
  clone.querySelectorAll("input, textarea, select").forEach((field, index) => {
    const sourceField = sourceFields[index];
    field.disabled = true;
    // A file input's value can only be cleared; copying it throws once a file was picked.
    if (!sourceField || field.type === "file") return;
    field.value = sourceField.value;
    if ("checked" in field) field.checked = sourceField.checked;
    field.disabled = true;
  });

  const sourceCanvas = source.querySelector("canvas");
  const cloneCanvas = clone.querySelector("canvas");
  if (sourceCanvas && cloneCanvas) {
    cloneCanvas.width = sourceCanvas.width;
    cloneCanvas.height = sourceCanvas.height;
    cloneCanvas.getContext("2d")?.drawImage(sourceCanvas, 0, 0);
  }
  return clone;
}

function capturePageFlipSnapshot() {
  const spread = elements.journalSpread;
  const leftPage = spread?.querySelector(".paper-page--left");
  const rightPage = spread?.querySelector(".paper-page--right");
  if (!leftPage || !rightPage) return null;
  // The snapshot only feeds the turning animation; if it cannot be made, the plain transition is used.
  try {
    return {
      left: clonePageForFlip(leftPage),
      right: clonePageForFlip(rightPage),
      mobilePage: spread.dataset.mobilePage || "journal",
    };
  } catch {
    return null;
  }
}

// Page turn: one sheet turns around the spine, front = the page being left, back = the page it
// reveals. Copies of the pages it uncovers and lands on stay still underneath until it lands, so the
// live pages (already showing the new content) appear only when the turn completes. Only transform
// and opacity animate, on a few composited layers, through the Web Animations API, so it runs off
// the main thread and settles instantly when interrupted.
let leafTurnLayer = null;
let leafTurnAnimations = [];

function startLeafTurn(direction, duration, previous) {
  const spread = elements.journalSpread;
  if (!previous || typeof spread.animate !== "function") return false;
  const leftPage = spread.querySelector(".paper-page--left");
  const rightPage = spread.querySelector(".paper-page--right");
  const spreadRect = spread.getBoundingClientRect();
  const box = (page) => {
    const rect = page.getBoundingClientRect();
    return { x: rect.left - spreadRect.left, y: rect.top - spreadRect.top, w: rect.width, h: rect.height };
  };
  const leftBox = box(leftPage);
  const rightBox = box(rightPage);
  const visible = (b) => b.w > 1 && b.h > 1;
  const twoPages = visible(leftBox) && visible(rightBox) && rightBox.x >= leftBox.x + leftBox.w - 4;
  if (!visible(leftBox) && !visible(rightBox)) return false;

  const layer = document.createElement("div");
  layer.className = "leaf-turn";
  layer.setAttribute("aria-hidden", "true");
  const place = (node, b) => {
    node.style.left = `${b.x}px`;
    node.style.top = `${b.y}px`;
    node.style.width = `${b.w}px`;
    node.style.height = `${b.h}px`;
  };
  const sheet = (clone, b, extra = "") => {
    const node = document.createElement("div");
    node.className = `leaf-turn__sheet ${extra}`.trim();
    place(node, b);
    if (clone) node.append(clone);
    return node;
  };
  const face = (clone, back = false) => {
    const node = document.createElement("div");
    node.className = back ? "leaf-turn__face leaf-turn__face--back" : "leaf-turn__face";
    if (clone) node.append(clone);
    const shade = document.createElement("div");
    shade.className = "leaf-turn__shade";
    node.append(shade);
    return { node, shade };
  };
  const easing = "cubic-bezier(0.42, 0.06, 0.22, 1)";
  const timing = { duration, easing, fill: "both" };
  const animations = [];
  let leaf;
  let front;
  let back;
  let reveal;

  if (twoPages) {
    const forward = direction === "forward";
    // The page that stays put until the sheet lands on it, and the page the sheet uncovers.
    layer.append(sheet(forward ? previous.left : previous.right, forward ? leftBox : rightBox));
    reveal = sheet(null, forward ? rightBox : leftBox, `leaf-turn__reveal leaf-turn__reveal--${forward ? "right" : "left"}`);
    layer.append(reveal);
    leaf = sheet(null, forward ? rightBox : leftBox, `leaf-turn__leaf leaf-turn__leaf--${forward ? "right" : "left"}`);
    front = face(forward ? previous.right : previous.left);
    back = face(clonePageForFlip(forward ? leftPage : rightPage), true);
    leaf.append(front.node, back.node);
    layer.append(leaf);
    const end = forward ? -180 : 180;
    animations.push(leaf.animate([{ transform: "rotateY(0deg)" }, { transform: `rotateY(${end}deg)` }], timing));
  } else {
    // One page on screen: forward turns the old page away; backward brings the earlier page in.
    const target = visible(leftBox) ? leftBox : rightBox;
    const livePage = visible(leftBox) ? leftPage : rightPage;
    const previousVisible = previous.mobilePage === "ink" ? previous.right : previous.left;
    const forward = direction === "forward";
    if (!forward) layer.append(sheet(previousVisible, target));
    reveal = sheet(null, target, "leaf-turn__reveal leaf-turn__reveal--right");
    layer.append(reveal);
    leaf = sheet(null, target, "leaf-turn__leaf leaf-turn__leaf--right");
    front = face(forward ? previousVisible : clonePageForFlip(livePage));
    leaf.append(front.node);
    layer.append(leaf);
    const frames = forward
      ? [{ transform: "rotateY(0deg)", opacity: 1 }, { transform: "rotateY(-96deg)", opacity: 1, offset: 0.82 }, { transform: "rotateY(-110deg)", opacity: 0 }]
      : [{ transform: "rotateY(-110deg)", opacity: 0 }, { transform: "rotateY(-96deg)", opacity: 1, offset: 0.18 }, { transform: "rotateY(0deg)", opacity: 1 }];
    animations.push(leaf.animate(frames, timing));
  }

  // Shading follows the angle: the turning face darkens toward the spine, the uncovered page lightens.
  animations.push(front.shade.animate([{ opacity: 0 }, { opacity: 0.22, offset: 0.5 }, { opacity: 0.3 }], timing));
  if (back) animations.push(back.shade.animate([{ opacity: 0.3 }, { opacity: 0.22, offset: 0.5 }, { opacity: 0 }], timing));
  animations.push(reveal.animate([{ opacity: 0.55 }, { opacity: 0 }], timing));

  spread.append(layer);
  leafTurnLayer = layer;
  leafTurnAnimations = animations;
  animations[0].finished.then(() => {
    if (leafTurnLayer === layer) finishPageTurn();
  }).catch(() => {});
  // If the animation clock stalls, the copies must never stay drawn over the live page.
  pageTurnFallbackTimer = window.setTimeout(() => {
    if (leafTurnLayer === layer) finishPageTurn();
  }, duration + 400);
  return true;
}

function finishPageTurn() {
  if (!pageTurnInProgress) return;
  window.clearTimeout(pageTurnSwapTimer);
  if (pendingTurnCommit) {
    const commit = pendingTurnCommit;
    pendingTurnCommit = null;
    commit();
  }
  window.clearTimeout(pageTurnFallbackTimer);
  const animations = leafTurnAnimations;
  leafTurnAnimations = [];
  animations.forEach((animation) => animation.cancel());
  leafTurnLayer?.remove();
  leafTurnLayer = null;
  pageTurnInProgress = false;
  setDateNavigationDisabled(false);
  const completion = pageTurnCompletion;
  pageTurnCompletion = null;
  completion?.();
}

function commitSelectedDate(key) {
  state.selectedDate = key;
  loadEntryIntoForm();
  persistState();
}

function commitPageGroup(index) {
  const entry = state.entries[state.selectedDate];
  normalizeEntry(entry, state.selectedDate);
  const target = Math.min(Math.max(index, 0), entry.pageGroups.length - 1);
  entry.activePageGroup = target;
  applyPageGroup(entry, entry.pageGroups[target], state.selectedDate);
  selectedStickerId = null;
  loadEntryIntoForm();
  persistState();
}

function selectPageGroup(index, options = {}) {
  settlePageTurn();
  const entry = currentEntry();
  const previousIndex = entry.activePageGroup || 0;
  const targetIndex = Math.min(Math.max(index, 0), entry.pageGroups.length - 1);
  if (targetIndex === previousIndex) return;

  syncEntryFromForm();
  syncPageGroup(entry, state.selectedDate);
  const preservedMobilePage = mobilePageForTransition(entry.mode, entry.pageGroups[targetIndex].mode, elements.journalSpread.dataset.mobilePage);
  const direction = targetIndex > previousIndex ? "forward" : "backward";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const complete = () => {
    renderPageGroupNavigation();
    if (options.openPicker) openMobilePanel("templates");
  };
  if (elements.body.dataset.book !== "open" || reduceMotion || isRushing()) {
    commitPageGroup(targetIndex);
    setMobilePage(preservedMobilePage);
    complete();
    return;
  }

  const previousSpread = capturePageFlipSnapshot();
  commitPageGroup(targetIndex);
  setMobilePage(preservedMobilePage);
  pageTurnInProgress = true;
  swayRibbon();
  pageTurnCompletion = complete;
  if (!startLeafTurn(direction, turnDurationNow(), previousSpread)) {
    pageTurnInProgress = false;
    pageTurnCompletion = null;
    complete();
    return;
  }
  setDateNavigationDisabled(true);
}

function addPageGroup() {
  settlePageTurn();
  syncEntryFromForm();
  const entry = currentEntry();
  if (pageScopeForMode(entry.mode) !== "day") {
    applyModeTemplate("daily");
    return;
  }
  syncPageGroup(entry, state.selectedDate);
  const date = parseDate(state.selectedDate);
  const fresh = createEntry(state.selectedDate);
  fresh.title = `${date.getMonth() + 1}月${date.getDate()}日 · 续页 ${entry.pageGroups.length + 1}`;
  fresh.tasks = [];
  fresh.pageStyle = entry.pageStyle || state.pageStyle || "dot";
  fresh.pagePalette = entry.pagePalette || "shiro";
  fresh.pageAccent = entry.pageAccent || PAGE_PALETTES.shiro;
  fresh.pageIllustration = entry.pageIllustration || state.pageIllustration || "botanical";
  entry.pageGroups.push(capturePageGroup(fresh));
  selectPageGroup(entry.pageGroups.length - 1, { openPicker: true });
  notify("已续两页，可以为它们选择内页样式");
}

// Navigation stays enabled during a turn (a tap settles it and moves on); only aria-busy reflects it.
function setDateNavigationDisabled(disabled) {
  elements.journalSpread.setAttribute("aria-busy", String(disabled));
  if (!disabled) renderPageGroupNavigation();
}

function shiftDate(days) {
  const scale = calendarScaleForMode(currentEntry().mode || "daily");
  const date = parseDate(calendarFocusKey());
  if (scale === "month") {
    const wantedDay = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + days);
    const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(wantedDay, lastDay));
  } else {
    date.setDate(date.getDate() + (scale === "week" ? days * 7 : days));
  }
  navigateToCalendarPage(toDateKey(date), scale);
}

function syncEntryFromForm() {
  const entry = currentEntry();
  const values = {
    title: elements.entryTitle.value.trim() || (pageScopeForMode(entry.mode) === "day" ? defaultDayTitle(state.selectedDate) : "未命名手帐"),
    mood: elements.moodSelect.value,
    html: sanitizeEditorHtml(elements.journalEditor.innerHTML),
    text: editorPlainText(),
    focus: elements.modeFocus.hidden ? elements.focusInput.value : elements.modeFocusInput.value,
  };
  if (Object.entries(values).every(([key, value]) => entry[key] === value)) return;
  Object.assign(entry, values);
  elements.journalText.value = entry.text;
  elements.focusInput.value = entry.focus;
  elements.modeFocusInput.value = entry.focus;
  renderSearch();
  persistState();
}

function runEditorCommand(button) {
  const command = button.dataset.editorCommand;
  if (!command) return;
  elements.journalEditor.focus();
  document.execCommand(command, false, button.dataset.editorValue || null);
  syncEntryFromForm();
}

function runEditorInsert(button) {
  const kind = button.dataset.editorInsert;
  if (!kind) return;
  // An insert follows a selected passage instead of deleting the passage.
  const selection = window.getSelection();
  if (selection?.rangeCount && elements.journalEditor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
    selection.collapseToEnd();
  }
  if (kind === "divider") {
    insertEditorHtml('<hr><p><br></p>');
  }
  if (kind === "twocol") {
    // A leading break keeps WebKit from merging the first column into the
    // previous paragraph or quote while retaining the native undo step.
    const boundary = editorPlainText() ? "<br>" : "";
    insertEditorHtml(
      boundary + '<section class="editor-columns"><p>左栏记录</p><p>右栏记录</p></section><p><br></p>'
    );
  }
}

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sanitizeEditorHtml(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  template.content.querySelectorAll("script, style, iframe, frame, object, embed, link, meta, base").forEach((node) => node.remove());
  template.content.querySelectorAll("*").forEach((node) => {
    [...node.attributes].forEach((attr) => {
      const name = attr.name.toLowerCase();
      if (name.startsWith("on")) node.removeAttribute(attr.name);
      if (/(^|:)(href|src|action|formaction)$/.test(name) && /^\s*(javascript|vbscript|data:text\/html)/i.test(attr.value.replace(/[\u0000-\u001f]/g, ""))) node.removeAttribute(attr.name);
      if (name === "style") {
        const safe = attr.value
          .split(";")
          .map((rule) => rule.trim())
          .filter((rule) => /^(background-color|text-align|color)\s*:/.test(rule))
          .join("; ");
        if (safe) node.setAttribute("style", safe);
        else node.removeAttribute("style");
      }
    });
  });
  return template.innerHTML;
}

function editorPlainText() {
  return elements.journalEditor.innerText.trim();
}

// The hint shows only while the page holds nothing at all. Judged from what is there rather than from
// the markup's shape: typing can leave an empty paragraph beside the new text, and a CSS test for "one
// empty paragraph" then kept the hint on top of the writing.
function refreshEditorHint() {
  const editor = elements.journalEditor;
  if (!editor) return;
  const blank = !editor.textContent.trim() && !editor.querySelector("img, hr, li, table, input, [contenteditable=false]");
  editor.classList.toggle("is-blank", blank);
}

function insertEditorHtml(html) {
  elements.journalEditor.focus();
  document.execCommand("insertHTML", false, html);
  refreshEditorHint();
  syncEntryFromForm();
}

// Keep the slip's own scroll area above the floating page controls and keyboard.
function fitEntryContext() {
  const context = elements.entryContext;
  if (!context?.open || !context.getClientRects().length) return;
  const sheet = context.querySelector(".entry-context__content");
  const paper = context.closest(".paper-page");
  const footer = $(".document-footer .spread-nav");
  const viewport = window.visualViewport;
  const bottom = Math.min(
    paper.getBoundingClientRect().bottom,
    footer?.getBoundingClientRect().top || Infinity,
    viewport ? viewport.height + viewport.offsetTop : window.innerHeight,
  );
  const available = bottom - sheet.getBoundingClientRect().top - 9;
  sheet.style.setProperty("--slip-room", Math.max(92, Math.floor(available)) + "px");
  if (document.activeElement === elements.tagInput) {
    elements.tagInput.scrollIntoView({ block: "nearest" });
  }
}

function renderMood() {
  const mood = currentEntry().mood || "";
  elements.moodSelect.value = mood;
  const choices = $$("#moodChips [data-mood]");
  const selected = choices.find(button => button.dataset.mood === mood);
  choices.forEach((button) => {
    button.setAttribute("aria-checked", String(button === selected));
    button.tabIndex = button === (selected || choices[0]) ? 0 : -1;
  });
  renderEntryContextMeta();
}

// Tapping the chosen mood again clears it, so a page can stay without a mood.
function setMood(mood) {
  elements.moodSelect.value = elements.moodSelect.value === mood ? "" : mood;
  syncEntryFromForm();
  renderMood();
  renderStamp();
}

// The folded "心情与标签" row shows what is recorded, so it can stay closed.
function renderEntryContextMeta() {
  if (!elements.entryContextMeta) return;
  const entry = currentEntry();
  const copy = MODE_COPY[entry.mode] || MODE_COPY.daily;
  const tags = copy.showTags ? entry.tags : [];
  const recorded = [
    copy.showMood && MOOD_LABELS[entry.mood],
    copy.showTags && entry.drafts?.tag && "标签草稿",
    tags.length && `${tags.slice(0, 2).map((tag) => `#${tag}`).join(" ")}${tags.length > 2 ? ` 等 ${tags.length} 个` : ""}`,
  ].filter(Boolean);
  elements.entryContextMeta.dataset.recorded = String(recorded.length > 0);
  elements.entryContextMeta.textContent = recorded.length
    ? recorded.join(" · ")
    : [copy.showMood && "心情", copy.showTags && "页签", copy.prompts.length && "提示"].filter(Boolean).join(" · ");
}

const dailyPromptOffsets = new Map();

function dailyPromptFor(key) {
  const date = parseDate(key);
  const dayOfYear = Math.round((date - new Date(date.getFullYear(), 0, 1)) / 86_400_000);
  const index = (dayOfYear + date.getFullYear() * 11 + (dailyPromptOffsets.get(key) || 0)) % DAILY_PROMPTS.length;
  return DAILY_PROMPTS[index];
}

// Shown only on a blank daily page; it disappears as soon as anything is written.
function renderDailyPrompt() {
  if (!elements.dailyPrompt) return;
  const entry = currentEntry();
  const visible = (entry.mode || "daily") === "daily" && !hasUserContent(entry) && !editorPlainText();
  elements.dailyPrompt.hidden = !visible;
  if (visible) elements.dailyPromptText.textContent = dailyPromptFor(state.selectedDate);
}

function useDailyPrompt() {
  const editor = elements.journalEditor;
  if (editor.classList.contains("is-blank")) {
    // On a blank page the prompt becomes the first line, and writing carries on right after it.
    editor.innerHTML = `<p>${escapeHtml(dailyPromptFor(state.selectedDate))}</p>`;
    refreshEditorHint(); // before focusing, or the blank-page handler would clear the line again
    editor.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(editor.firstChild);
    range.collapse(false);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    syncEntryFromForm();
  } else {
    insertEditorHtml(`<p>${escapeHtml(dailyPromptFor(state.selectedDate))}</p>`);
  }
  renderDailyPrompt();
  renderSpreadScope();
}

function nextDailyPrompt() {
  const key = state.selectedDate;
  dailyPromptOffsets.set(key, (dailyPromptOffsets.get(key) || 0) + 1);
  renderDailyPrompt();
}

function renderTags() {
  const entry = currentEntry();
  elements.tagList.innerHTML = "";
  entry.tags.forEach((tag) => {
    const pill = document.createElement("span");
    pill.className = "tag-pill";
    pill.title = "页签";
    const label = document.createElement("span");
    label.className = "tag-pill__label";
    label.textContent = `#${tag}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "tag-pill__remove";
    remove.textContent = "×";
    remove.title = `移除页签 #${tag}`;
    remove.setAttribute("aria-label", `移除页签 #${tag}`);
    remove.addEventListener("click", () => {
      entry.tags = entry.tags.filter((candidate) => candidate !== tag);
      renderTags();
      renderSearch();
      persistState();
    });
    pill.append(label, remove);
    elements.tagList.append(pill);
  });
  renderEntryContextMeta();
}

const DRAFT_FIELDS = ["tag", "task", "fragment", "bullet"];

function hasEntryDrafts(page) {
  return DRAFT_FIELDS.some(field => typeof page?.drafts?.[field] === "string" && page.drafts[field].trim());
}

function restoreEntryDrafts(entry) {
  const drafts = entry.drafts || {};
  for (const field of DRAFT_FIELDS) {
    const input = elements[field + "Input"];
    const value = typeof drafts[field] === "string" ? drafts[field] : "";
    if (input && input.value !== value) input.value = value;
  }
  if (elements.bulletType) {
    elements.bulletType.value = ["event", "note", "migrate"].includes(drafts.bulletType) ? drafts.bulletType : "task";
  }
  updateDraftHint(entry);
}

function updateDraftHint(entry) {
  const label = elements.pageExtras?.querySelector("summary span");
  if (label) {
    const { fragment, task, bullet } = entry.drafts || {};
    label.textContent = fragment || task || bullet ? "今日附页 · 有草稿" : "今日附页";
  }
  renderEntryContextMeta();
}

// Save the unfinished text directly on its spread. It is private to the notebook
// backup and must not consume an undo version, enter a share card or create a task.
function updateEntryDraft(field, submitting = false) {
  const entry = currentEntry();
  const group = entry.pageGroups[entry.activePageGroup];
  const value = elements[field + "Input"].value;
  const drafts = { ...entry.drafts };
  if (value) drafts[field] = value;
  else delete drafts[field];
  if (field === "bullet") {
    if (value) drafts.bulletType = elements.bulletType.value;
    else delete drafts.bulletType;
  }
  if (JSON.stringify(drafts) === JSON.stringify(entry.drafts)) return;
  const key = state.selectedDate + ":" + group.id;
  if (!pendingDraftEdits.has(key)) {
    pendingDraftEdits.set(key, { date: state.selectedDate, base: { ...entry.drafts }, fields: new Set() });
  }
  pendingDraftEdits.get(key).fields.add(field);
  const hadDraft = hasEntryDrafts(entry);
  entry.drafts = drafts;
  group.drafts = { ...drafts };
  updateDraftHint(entry);
  if (!submitting) {
    if (hadDraft !== hasEntryDrafts(entry)) {
      scheduleStats();
      renderSearch();
    }
    scheduleStateWrite();
  }
}

function clearEntryDraft(field) {
  elements[field + "Input"].value = "";
  updateEntryDraft(field, true);
}

function bindEntryDrafts() {
  const actions = { tag: addTag, task: addTask, fragment: addFragment, bullet: addBullet };
  for (const field of DRAFT_FIELDS) {
    const input = elements[field + "Input"];
    input.addEventListener("input", () => updateEntryDraft(field));
    input.addEventListener("keydown", event => {
      // Safari can clear isComposing just before the final IME keydown.
      if (event.isComposing || event.keyCode === 229 || event.defaultPrevented) return;
      if (event.key !== "Enter" && !(field === "tag" && [",", "，"].includes(event.key))) return;
      event.preventDefault();
      actions[field]();
    });
  }
  elements.bulletType.addEventListener("change", () => updateEntryDraft("bullet"));
}

function addTag() {
  const value = elements.tagInput.value.trim().replace(/^#/, "");
  if (!value) return;
  const entry = currentEntry();
  if (!entry.tags.includes(value)) entry.tags.push(value);
  clearEntryDraft("tag");
  renderTags();
  renderSearch();
  persistState();
}

function renderFragments() {
  const entry = currentEntry();
  elements.fragmentList.innerHTML = "";
  if (!entry.fragments.length) {
    appendEmptyState(elements.fragmentList, "还没有便签。");
    return;
  }
  entry.fragments.forEach((fragment) => {
    const item = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = fragment.text;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.title = "删除灵感便签";
    remove.innerHTML = '<svg><use href="#icon-trash"></use></svg>';
    remove.addEventListener("click", () => {
      entry.fragments = entry.fragments.filter((candidate) => candidate.id !== fragment.id);
      renderFragments();
      scheduleStats();
      renderSearch();
      persistState();
    });
    item.append(text, remove);
    elements.fragmentList.append(item);
  });
}

function addFragment() {
  const text = elements.fragmentInput.value.trim();
  if (!text) return;
  currentEntry().fragments.unshift({ id: crypto.randomUUID(), text, createdAt: new Date().toISOString() });
  clearEntryDraft("fragment");
  renderFragments();
  scheduleStats();
  renderSearch();
  notify("已贴上灵感便签");
  persistState();
}

function bulletMarker(type) {
  return { task: "•", event: "○", note: "-", migrate: ">" }[type] || "-";
}

function renderBullets() {
  const entry = currentEntry();
  elements.bulletList.innerHTML = "";
  if (!entry.bullets.length) {
    appendEmptyState(elements.bulletList, "还没有子弹记录。");
    return;
  }
  entry.bullets.forEach((bullet) => {
    const item = document.createElement("li");
    item.classList.toggle("is-done", Boolean(bullet.done));
    item.dataset.type = bullet.type;

    const marker = document.createElement("button");
    marker.type = "button";
    marker.className = "bullet-marker";
    marker.textContent = bullet.done ? "x" : bulletMarker(bullet.type);
    marker.title = bullet.type === "task" ? "切换完成" : "切换标记";
    marker.addEventListener("click", () => {
      bullet.done = !bullet.done;
      renderBullets();
      scheduleStats();
      persistState();
    });

    const text = document.createElement("span");
    text.textContent = bullet.text;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.title = "删除子弹";
    remove.innerHTML = '<svg><use href="#icon-trash"></use></svg>';
    remove.addEventListener("click", () => {
      entry.bullets = entry.bullets.filter((candidate) => candidate.id !== bullet.id);
      renderBullets();
      scheduleStats();
      renderSearch();
      persistState();
    });

    item.append(marker, text, remove);
    elements.bulletList.append(item);
  });
}

function parseBulletText(rawText, fallbackType) {
  const match = rawText.match(/^([•○x>-])\s*(.+)$/i);
  if (!match) return { type: fallbackType, text: rawText, done: false };
  const marker = match[1].toLowerCase();
  const typeMap = {
    "•": "task",
    "○": "event",
    "-": "note",
    ">": "migrate",
    x: "task",
  };
  return {
    type: typeMap[marker] || fallbackType,
    text: match[2].trim(),
    done: marker === "x",
  };
}

function addBullet() {
  const rawText = elements.bulletInput.value.trim();
  if (!rawText) return;
  const parsed = parseBulletText(rawText, elements.bulletType.value);
  if (!parsed.text) return;
  currentEntry().bullets.unshift({
    id: crypto.randomUUID(),
    type: parsed.type,
    text: parsed.text,
    done: parsed.done,
    createdAt: new Date().toISOString(),
  });
  clearEntryDraft("bullet");
  renderBullets();
  scheduleStats();
  renderSearch();
  notify("已记下");
  persistState();
}

function syncBulletsToEditor() {
  const entry = currentEntry();
  if (!entry.bullets.length) {
    notify("右页还没有可整理的速记");
    return;
  }
  const stamp = new Intl.DateTimeFormat("zh-CN", { month: "numeric", day: "numeric" }).format(parseDate(state.selectedDate));
  const items = entry.bullets
    .map((bullet) => `<li><strong>${escapeHtml(bullet.done ? "x" : bulletMarker(bullet.type))}</strong> ${escapeHtml(bullet.text)}</li>`)
    .join("");
  const block = `<p><strong>${stamp} Bullet Log 整理</strong></p><ul class="synced-bullet-list">${items}</ul>`;
  elements.journalEditor.innerHTML = `${elements.journalEditor.innerHTML}${block}`;
  refreshEditorHint();
  syncEntryFromForm();
  notify("已整理到左页正文");
}

function renderPhotos() {
  const entry = currentEntry();
  elements.photoGrid.innerHTML = "";
  if (!entry.photos.length) {
    appendEmptyState(elements.photoGrid, "还没有照片或票根。", "div");
    return;
  }
  entry.photos.forEach((photo) => {
    const card = document.createElement("figure");
    const image = document.createElement("img");
    image.src = photo.src;
    image.alt = photo.caption || photo.name || "手帐照片";

    const caption = document.createElement("input");
    caption.value = photo.caption || "";
    caption.placeholder = "写一句旁白";
    caption.addEventListener("input", () => {
      photo.caption = caption.value;
      renderSearch();
      persistState();
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.title = "删除照片";
    remove.innerHTML = '<svg><use href="#icon-trash"></use></svg>';
    remove.addEventListener("click", () => {
      entry.photos = entry.photos.filter((candidate) => candidate.id !== photo.id);
      renderPhotos();
      scheduleStats();
      renderSearch();
      notify("照片已移除");
      persistState();
    });

    card.append(image, caption, remove);
    elements.photoGrid.append(card);
  });
}

async function compressPhoto(file, reencode = false) {
  const source = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", reject);
    reader.readAsDataURL(file);
  });
  const image = await new Promise((resolve, reject) => {
    const preview = new Image();
    preview.addEventListener("load", () => resolve(preview));
    preview.addEventListener("error", reject);
    preview.src = source;
  });
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  if (!reencode && scale === 1 && file.size < 900_000) return source;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.84);
}

async function addPhotos(files) {
  const images = [...files].filter((file) => file.type.startsWith("image/"));
  if (!images.length) return;
  const target = pageHistoryKey();
  let added = 0;
  notify(`正在整理 ${images.length} 张图片`);
  for (const file of images) {
    try {
      const src = await compressPhoto(file);
      if (pageHistoryKey() !== target) return notify(`已切换页面，停止添加。已加入 ` + added + " 张");
      currentEntry().photos.unshift({
        id: crypto.randomUUID(),
        name: file.name,
        src,
        caption: "",
        createdAt: new Date().toISOString(),
      });
      added++;
      persistState();
    } catch {
      continue; // Report partial failures once, after the last file.
    }
  }
  renderPhotos();
  scheduleStats();
  renderSearch();
  notify("已加入 " + added + " 张图片" + (added < images.length ? "，另有 " + (images.length - added) + " 张未能读取" : ""));
}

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
  renderSearch();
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
      : "请在 iPhone、iPad 或 Android 安装版中授权。电脑端会显示手机同步到 OpenPages 的摘要。";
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

// Page history: an automatic copy is kept before a page is edited (at most every 30 minutes),
// plus copies saved by hand. Restoring first keeps the current content, so it can be undone.
const VERSION_FIELDS = [
  "title", "mode", "mood", "text", "html", "focus", "tasks", "tags", "fragments", "bullets",
  "metrics", "stamp", "pagePalette", "pageAccent", "habits", "week", "modules", "strokes", "marks", "stickers", "photos",
];
const AUTO_VERSION_GAP_MS = 30 * 60_000;
const AUTO_VERSION_LIMIT = 6;
const AUTO_VERSION_DAYS = 30;
const MANUAL_VERSION_LIMIT = 12;
const autoVersionTimes = new Map();

function versionData(source) {
  return Object.fromEntries(VERSION_FIELDS.map((field) => [field, clonePageValue(source[field])]));
}

function pruneVersions(versions) {
  const cutoff = Date.now() - AUTO_VERSION_DAYS * 86_400_000;
  const auto = versions.filter((version) => version.kind === "auto" && Date.parse(version.savedAt) >= cutoff);
  const kept = versions.filter((version) => version.kind !== "auto");
  const keepIds = new Set([
    ...auto.slice(-AUTO_VERSION_LIMIT),
    ...kept.slice(-MANUAL_VERSION_LIMIT),
  ].map((version) => version.id));
  return versions.filter((version) => keepIds.has(version.id));
}

function addEntryVersion(entry, data, kind) {
  const previous = entry.versions[entry.versions.length - 1];
  if (previous && JSON.stringify(previous.data) === JSON.stringify(data)) return false;
  entry.versions = pruneVersions([...entry.versions, { id: crypto.randomUUID(), savedAt: new Date().toISOString(), kind, data }]);
  return true;
}

// Called before an edit is copied into the page group, so the group still holds the earlier content.
function autoSaveVersionBeforeEdit() {
  const key = state.selectedDate;
  const entry = state.entries?.[key];
  const group = entry?.pageGroups?.[entry.activePageGroup || 0];
  if (!group || !Array.isArray(entry.versions)) return;
  const historyKey = `${key}:${group.id}`;
  const last = autoVersionTimes.get(historyKey);
  if (last && Date.now() - last < AUTO_VERSION_GAP_MS) return;
  autoVersionTimes.set(historyKey, Date.now());
  if (!hasUserContent(group, key)) return;
  if (addEntryVersion(entry, versionData(group), "auto")) renderPageHistory();
}

function saveEntryVersion() {
  syncEntryFromForm();
  const entry = currentEntry();
  if (!addEntryVersion(entry, versionData(entry), "manual")) {
    notify("当前内容和最近一个版本相同");
    return;
  }
  renderPlusPanel();
  renderPageHistory();
  persistState();
  notify("已保存当前版本");
}

function restoreEntryVersion(id) {
  settlePageTurn();
  syncEntryFromForm();
  const entry = currentEntry();
  const snapshot = entry.versions.find((version) => version.id === id);
  if (!snapshot) return;
  addEntryVersion(entry, versionData(entry), "restore");
  Object.assign(entry, clonePageValue(snapshot.data));
  forgetPageSteps(markHistory);
  forgetPageSteps(markFuture);
  inkRedoByDate.set(pageHistoryKey(), []);
  autoVersionTimes.set(pageHistoryKey(), Date.now());
  loadEntryIntoForm();
  persistState();
  notify(`已恢复 ${formatVersionTime(snapshot.savedAt)} 的版本，恢复前的内容也已留存`);
}

function formatVersionTime(value) {
  return new Date(value).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

function renderPageHistory() {
  if (!elements.pageHistoryList) return;
  const versions = currentEntry().versions || [];
  elements.pageHistoryMeta.textContent = versions.length ? `${versions.length} 个版本` : "暂无";
  elements.pageHistoryList.replaceChildren();
  if (!versions.length) {
    const empty = document.createElement("span");
    empty.className = "trash-empty";
    empty.textContent = "这一页还没有历史版本。";
    elements.pageHistoryList.append(empty);
    return;
  }
  const kindLabels = { auto: "编辑前", restore: "恢复前", manual: "手动" };
  [...versions].reverse().forEach((version) => {
    const text = plainTextFromHtml(version.data?.html || "").trim() || version.data?.text?.trim() || "";
    const strokes = Array.isArray(version.data?.strokes) ? version.data.strokes.length : 0;
    const summary = text.replace(/\s+/g, " ").slice(0, 36) || (strokes ? `${strokes} 笔手写` : "无文字内容");
    const row = document.createElement("div");
    row.className = "trash-item";
    row.innerHTML = `<div><strong>${escapeHtml(formatVersionTime(version.savedAt))} · ${kindLabels[version.kind] || "手动"}</strong><small>${escapeHtml(summary)}</small></div><button type="button">恢复</button>`;
    row.querySelector("button").addEventListener("click", () => restoreEntryVersion(version.id));
    elements.pageHistoryList.append(row);
  });
}

function openPageHistory() {
  closeMobilePanel();
  elements.saveDetails.open = true;
  elements.pageHistory.open = true;
  renderPageHistory();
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
  insertEditorHtml(`<h3>七日健康回顾</h3><p>${escapeHtml(startLabel)} - ${escapeHtml(endLabel)}</p><ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul><p>身体给我的提醒：</p>`);
  notify("七日健康回顾已加入当前页");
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
    renderSearch();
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

function addHealthValue(bucket, attrs) {
  const value = Number(attrs.value);
  if (!Number.isFinite(value)) return;
  switch (attrs.type) {
    case "HKQuantityTypeIdentifierStepCount":
      bucket.steps += value;
      break;
    case "HKQuantityTypeIdentifierActiveEnergyBurned":
      bucket.activeEnergy += value;
      break;
    case "HKQuantityTypeIdentifierDistanceWalkingRunning":
      bucket.distance += attrs.unit === "mi" ? value * 1609.344 : value;
      break;
    case "HKQuantityTypeIdentifierHeartRate":
    case "HKQuantityTypeIdentifierRestingHeartRate":
      bucket.heartRateSum += value;
      bucket.heartRateCount += 1;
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
    const bucket = getBucket(key);

    if (attrs.type === "HKCategoryTypeIdentifierSleepAnalysis") {
      const end = parseAppleDate(attrs.endDate);
      if (end && attrs.value && attrs.value.includes("Asleep")) {
        bucket.sleepHours += Math.max(0, end - start) / 3600000;
      }
      return;
    }

    addHealthValue(bucket, attrs);
  });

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
  renderSearch();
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
      elements.healthImportStatus.textContent = `已导入 ${days} 天健康摘要。所有数据仍保存在本地浏览器。`;
    } catch {
      elements.healthImportStatus.textContent = "导入失败，请选择健康数据导出的 export.xml。";
    }
  });
  reader.readAsText(file);
}

function renderCalendar() {
  const focusKey = calendarFocusKey();
  const selected = parseDate(focusKey);
  const year = selected.getFullYear();
  const month = selected.getMonth();
  elements.miniMonthTitle.textContent = `${year}.${String(month + 1).padStart(2, "0")}`;
  elements.miniDays.innerHTML = "";

  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - offset);

  for (let index = 0; index < 42; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = toDateKey(date);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = date.getDate();
    button.classList.toggle("is-current", key === focusKey);
    button.classList.toggle("has-entry", Boolean(state.entries[key] && hasDayContent(state.entries[key], key)));
    button.classList.toggle("is-muted", date.getMonth() !== month);
    button.addEventListener("click", () => {
      navigateToCalendarPage(key, "day");
    });
    elements.miniDays.append(button);
  }
}

function renderTasks() {
  const entry = currentEntry();
  elements.taskList.innerHTML = "";
  // Older pages still hold the two example tasks; unless ticked, they are not real tasks.
  const tasks = entry.tasks.filter((task) => task.done || !DEFAULT_TASK_TEXTS.includes(task.text));
  const done = tasks.filter((task) => task.done).length;
  elements.taskCount.textContent = tasks.length ? `${done}/${tasks.length}` : "";
  if (!tasks.length) {
    appendEmptyState(elements.taskList, "还没有待办。");
    return;
  }

  tasks.forEach((task) => {
    const item = document.createElement("li");
    item.classList.toggle("is-done", task.done);

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = task.done;
    checkbox.addEventListener("change", () => {
      task.done = checkbox.checked;
      renderTasks();
      persistState();
    });

    const label = document.createElement("span");
    label.textContent = task.text;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.title = "删除任务";
    remove.innerHTML = '<svg><use href="#icon-trash"></use></svg>';
    remove.addEventListener("click", () => {
      entry.tasks = entry.tasks.filter((candidate) => candidate.id !== task.id);
      renderTasks();
      persistState();
    });

    item.append(checkbox, label, remove);
    elements.taskList.append(item);
  });
}

function addTask() {
  const text = elements.taskInput.value.trim();
  if (!text) return;
  currentEntry().tasks.push({ id: crypto.randomUUID(), text, done: false });
  clearEntryDraft("task");
  renderTasks();
  notify("已添加待办");
  persistState();
}

function renderHabits() {
  const habits = currentEntry().habits;
  elements.habitInputs.forEach((input) => {
    input.checked = Boolean(habits[input.dataset.habit]);
  });
}

// Sidebar counts and recent pages are not needed within the same frame as a page change.
let statsHandle = null;
function scheduleStats() {
  if (statsHandle) return;
  const run = () => {
    statsHandle = null;
    renderStats();
  };
  statsHandle = typeof requestIdleCallback === "function"
    ? requestIdleCallback(run, { timeout: 400 })
    : setTimeout(run, 60);
}

function renderStats() {
  const entries = Object.entries(state.entries)
    .map(([key, entry]) => {
      normalizeEntry(entry, key);
      return [key, entry];
    })
    .filter(([key, entry]) => hasMeaningfulContent(entry, key));
  elements.entryCount.textContent = String(entries.reduce((sum, [key, entry]) => sum + pageGroupsForRead(entry, key).length * 2, 0));
  elements.fragmentCount.textContent = String(entries.reduce((sum, [key, entry]) =>
    sum + pageGroupsForRead(entry, key).reduce((pageSum, group) => pageSum + (group.fragments || []).length, 0), 0));
  elements.streakDays.textContent = String(entries.length);
  const example = $("#promptSampleButton");
  if (example) example.hidden = entries.length > 0;
  renderRecentPages(entries);
}

function renderRecentPages(entries) {
  if (!elements.recentPages) return;
  elements.recentPages.innerHTML = "";
  const recent = entries
    .filter(([key, entry]) => pageGroupsForRead(entry, key).some((group) => pageScopeForMode(group.mode) === "day" && hasUserContent(group, key)))
    .sort(([left], [right]) => right.localeCompare(left))
    .slice(0, 6);

  if (!recent.length) {
    const empty = document.createElement("p");
    empty.className = "recent-empty";
    empty.textContent = "还没有写过的页。";
    elements.recentPages.append(empty);
    return;
  }

  recent.forEach(([key, entry]) => {
    const groups = pageGroupsForRead(entry, key);
    const activeIndex = entry.activePageGroup || 0;
    // "Recent pages" are diary pages; a week or month plan stored on the same date is not one.
    const isWrittenDayPage = (group) => group && pageScopeForMode(group.mode) === "day" && hasUserContent(group, key);
    const firstWritten = groups.findIndex(isWrittenDayPage);
    if (firstWritten < 0) return;
    const index = isWrittenDayPage(groups[activeIndex]) ? activeIndex : firstWritten;
    const primary = groups[index];
    const button = document.createElement("button");
    button.type = "button";
    button.className = "recent-page";
    const target = reviewTarget(primary);
    const excerpt = pageGroupExcerpt(primary, target);
    const subtitle = primary.title && !isDefaultDayTitle(primary.title) ? primary.title : (excerpt.length > 28 ? `${excerpt.slice(0, 27)}…` : excerpt) || primary.title || "未命名日页";
    const sameYear = key.slice(0, 4) === todayKey().slice(0, 4);
    const dayPageCount = scopedGroupIndexes(entry, "day").length * 2;
    button.innerHTML = `<strong>${sameYear ? "" : `${key.slice(0, 4)}年`}${escapeHtml(formatDateLabel(key))}</strong><span>${escapeHtml(subtitle)}${dayPageCount > 2 ? ` · 共 ${dayPageCount} 页` : ""}</span>`;
    button.addEventListener("click", () => openReviewPage(key, index, target));
    elements.recentPages.append(button);
  });
}

// Built-in templates give a page its structure (layout, fields, paper and prompts), never content:
// no pre-written text, focus line, tags, tasks or notes, so an unused page stays an empty page.
// The guidance they used to write into the page lives in each mode's placeholder and prompts.
function modePresets() {
  return {
    daily: {
      title: "一日一页",
      focus: "",
      text: "",
      tags: [],
      tasks: [],
      fragments: [],
      bullets: [],
      photos: [],
      metrics: { energy: 3, stress: 2, sleep: 7 },
    },
    bullet: {
      title: "子弹笔记",
      focus: "",
      text: "",
      tags: [],
      tasks: [],
      fragments: [],
      bullets: [],
      photos: [],
      metrics: { energy: 3, stress: 2, sleep: 7 },
    },
    weekly: {
      title: "周计划",
      focus: "",
      text: "",
      tags: [],
      tasks: [],
      fragments: [],
      bullets: [],
      photos: [],
      metrics: { energy: 3, stress: 2, sleep: 7 },
    },
    memory: {
      title: "记忆拼贴",
      focus: "",
      text: "",
      tags: [],
      tasks: [],
      fragments: [],
      bullets: [],
      photos: [],
      metrics: { energy: 3, stress: 2, sleep: 7 },
    },
    mood: {
      title: "情绪追踪",
      focus: "",
      text: "",
      tags: [],
      tasks: [],
      fragments: [],
      bullets: [],
      photos: [],
      metrics: { energy: 3, stress: 2, sleep: 7 },
    },
    monthly: {
      title: "月计划",
      focus: "",
      text: "",
      tags: [],
      tasks: [],
      fragments: [],
      bullets: [],
      photos: [],
      metrics: { energy: 3, stress: 2, sleep: 7 },
    },
    reading: {
      title: "阅读手帐",
      focus: "",
      text: "",
      tags: [],
      tasks: [],
      fragments: [],
      bullets: [],
      photos: [],
      metrics: { energy: 3, stress: 2, sleep: 7 },
    },
    travel: {
      title: "旅行手帐",
      focus: "",
      text: "",
      tags: [],
      tasks: [],
      fragments: [],
      bullets: [],
      photos: [],
      metrics: { energy: 3, stress: 2, sleep: 7 },
    },
    fiveyear: {
      title: "同日五年",
      focus: "",
      text: "",
      tags: [],
      tasks: [],
      fragments: [],
      bullets: [],
      photos: [],
      metrics: { energy: 3, stress: 2, sleep: 7 },
    },
  };
}

function applyModeTemplate(mode, template) {
  const usesBuiltIn = !template;
  template = template || modePresets()[mode];
  if (!template) return;
  if (usesBuiltIn && CALENDAR_PAGE_MODES.has(mode)) {
    openCalendarScale(mode === "monthly" ? "month" : "week");
    return;
  }
  if (usesBuiltIn && pageScopeForMode(mode) === "day") {
    // A day page is titled by its date; the layout name is shown wherever the page is listed.
    template = { ...template, title: defaultDayTitle(calendarStorageKey("day", calendarFocusKey())) };
  }
  syncEntryFromForm();
  const sourceAppearance = currentEntry();
  const targetKey = calendarStorageKey("day", calendarFocusKey());
  if (!state.entries[targetKey]) state.entries[targetKey] = createEntry(targetKey);
  const entry = state.entries[targetKey];
  normalizeEntry(entry, targetKey);
  syncPageGroup(entry, targetKey);

  const activeIndex = entry.activePageGroup || 0;
  const activeGroup = entry.pageGroups[activeIndex];
  if (
    usesBuiltIn &&
    targetKey === state.selectedDate &&
    pageScopeForMode(activeGroup?.mode) === "day" &&
    (activeGroup?.mode || "daily") === mode
  ) {
    setView("today");
    closeMobilePanel();
    notify(`${LAYOUT_LABELS[mode] || template.title}已经在当前页`);
    return;
  }

  let index = entry.pageGroups.findIndex(
    (group) => pageScopeForMode(group.mode) === "day" && !hasUserContent(group, targetKey),
  );
  const fresh = createEntry(targetKey);
  fresh.mode = mode;
  const suggestedAppearance = usesBuiltIn ? TEMPLATE_APPEARANCES[mode] || {} : {};
  fresh.pageStyle = suggestedAppearance.pageStyle || sourceAppearance.pageStyle || state.pageStyle || "dot";
  fresh.pagePalette = suggestedAppearance.pagePalette || sourceAppearance.pagePalette || "shiro";
  fresh.pageAccent = suggestedAppearance.pagePalette
    ? PAGE_PALETTES[fresh.pagePalette]
    : sourceAppearance.pageAccent || PAGE_PALETTES[fresh.pagePalette] || PAGE_PALETTES.shiro;
  fresh.pageIllustration = suggestedAppearance.pageIllustration || sourceAppearance.pageIllustration || state.pageIllustration || "botanical";
  fillEntryFromTemplate(fresh, template);

  const appended = index < 0;
  const previousActiveIndex = activeIndex;
  if (appended) {
    entry.pageGroups.push(capturePageGroup(fresh));
    index = entry.pageGroups.length - 1;
  } else {
    entry.pageGroups[index] = capturePageGroup(fresh, entry.pageGroups[index]);
  }
  entry.activePageGroup = index;
  applyPageGroup(entry, entry.pageGroups[index], targetKey);
  state.calendarFocusDate = targetKey;

  if (targetKey === state.selectedDate) {
    loadEntryIntoForm();
    setView("today");
    persistState();
    flushState();
  } else {
    selectDate(targetKey);
  }
  closeMobilePanel();
  // Say what happened: a written page is never replaced, so the layout arrives as new pages after it.
  const label = usesBuiltIn ? LAYOUT_LABELS[mode] || modePresets()[mode].title : template.name || template.title;
  const day = parseDate(targetKey);
  const where = targetKey === todayKey() ? "" : `${day.getMonth() + 1}月${day.getDate()}日 · `;
  if (!appended) {
    notify(`${where}这一页已换成「${label}」`);
    return;
  }
  const addedId = entry.pageGroups[index].id;
  notify(`${where}已在后面续两页「${label}」`, {
    label: "撤销",
    run: () => {
      settlePageTurn();
      const position = entry.pageGroups.findIndex((group) => group.id === addedId);
      if (position < 0) return;
      if (hasEntryDrafts(entry.pageGroups[position])) return notify("这一页已有草稿，已保留");
      entry.pageGroups.splice(position, 1);
      entry.activePageGroup = Math.min(previousActiveIndex, entry.pageGroups.length - 1);
      applyPageGroup(entry, entry.pageGroups[entry.activePageGroup], targetKey);
      if (targetKey === state.selectedDate) loadEntryIntoForm();
      persistState();
      notify("已撤销");
    },
  });
}

function starterPresets() {
  return {
    travel: {
      label: "旅行记录",
      text: "今日路线：\n\n计划之外：\n\n想带回生活：",
      tags: ["旅行"],
    },
    mood: {
      label: "身心记录",
      text: "此刻的身体感受：\n\n今天的触发点：\n\n让我安定下来的片刻：",
      tags: ["身心"],
    },
  };
}

function applyStarterTemplate(name) {
  const starter = starterPresets()[name];
  if (!starter) return;
  syncEntryFromForm();
  const targetKey = calendarStorageKey("day", calendarFocusKey());
  const { entry, index } = ensureCalendarPage(targetKey, "day");
  entry.activePageGroup = index;
  applyPageGroup(entry, entry.pageGroups[index], targetKey);
  const currentText = plainTextFromHtml(entry.html || entry.text || "").trim();
  const firstPrompt = starter.text.split("\n")[0];

  if (!currentText) {
    entry.text = starter.text;
    entry.html = textToHtml(starter.text);
  } else if (!currentText.includes(firstPrompt)) {
    entry.text = `${currentText}\n\n${starter.text}`;
    const currentHtml = entry.html?.trim() || textToHtml(currentText);
    entry.html = `${currentHtml}<hr>${textToHtml(starter.text)}`;
  }
  starter.tags.forEach((tag) => {
    if (!entry.tags.includes(tag)) entry.tags.push(tag);
  });
  syncPageGroup(entry, targetKey);
  state.calendarFocusDate = targetKey;
  if (targetKey === state.selectedDate) {
    loadEntryIntoForm();
    setView("today");
    persistState();
    flushState();
  } else {
    selectDate(targetKey);
  }
  closeMobilePanel();
  notify(`已在${shortDateLabel(targetKey)}加入${starter.label}`);
}

function fillEntryFromTemplate(entry, template) {
  entry.title = template.title;
  entry.focus = template.focus;
  entry.text = template.text;
  entry.html = template.html || textToHtml(template.text);
  entry.tags = [...template.tags];
  entry.tasks = template.tasks.map((text) => ({ id: crypto.randomUUID(), text, done: false }));
  entry.fragments = template.fragments.map((text) => ({
    id: crypto.randomUUID(),
    text,
    createdAt: new Date().toISOString(),
  }));
  entry.bullets = (template.bullets || []).map((bullet) => ({
    id: crypto.randomUUID(),
    type: bullet.type || "note",
    text: bullet.text,
    done: false,
    createdAt: new Date().toISOString(),
  }));
  entry.photos = [...(template.photos || [])];
  entry.metrics = { ...(template.metrics || { energy: 3, stress: 2, sleep: 7 }) };
}

// What built-in templates wrote into pages before they became structure-only; such content is still
// recognised as generated, not as the writer's own.
const LEGACY_TEMPLATE_CONTENT = {
  focus: ["快速记录，然后再整理", "把今天变成可以回看的小场景", "先看见自己，再安排事情", "读慢一点，留下真正有回声的部分", "收下路线之外发生的事", "写给以后会回到这一页的自己"],
  text: ["地点：\n声音：\n味道：\n想贴上的票根/照片：\n这一刻的旁白：", "今天的情绪天气：\n身体感受：\n触发点：\n让我稳定下来的事：\n想对自己说：", "摘句：\n\n联想：\n\n读完后想带走：", "今日路线：\n\n计划之外：\n\n想带回生活：", "天气与体感：\n\n今天最具体的一件事：\n\n留给明年今天："],
  tags: ["Bullet", "拼贴", "记忆", "情绪", "自我照顾", "阅读", "旅行"],
  tasks: ["选一张照片", "写下三件小物", "整理成一页拼贴", "记录情绪天气", "做一个安定动作", "减少一个不必要任务"],
  fragments: ["适合旅行、展览、约会、读书页，页面不必写满。", "低能量日也算记录，贴一枚小贴纸就很好。", "不做读书数量排行榜，只留下与自己有关的句子。", "照片、票根和手写可以混在同一页，不必排得整齐。"],
};

function applyTemplateNonDestructively(entry, template) {
  const presets = [...Object.values(modePresets()), LEGACY_TEMPLATE_CONTENT];
  const generatedTitles = new Set(presets.map((preset) => preset.title).filter(Boolean));
  const generatedFocus = new Set(presets.flatMap((preset) => preset.focus));
  const generatedText = new Set(presets.flatMap((preset) => preset.text));
  const generatedTags = new Set(presets.flatMap((preset) => preset.tags));
  const generatedTasks = new Set([...DEFAULT_TASK_TEXTS, ...presets.flatMap((preset) => preset.tasks)]);
  const generatedFragments = new Set(presets.flatMap((preset) => preset.fragments));

  if (generatedTitles.has(entry.title) || isDefaultDayTitle(entry.title)) entry.title = template.title;
  if (!entry.focus.trim() || generatedFocus.has(entry.focus)) entry.focus = template.focus;
  if (
    (!entry.text.trim() && !entry.html.trim()) ||
    generatedText.has(entry.text.trim()) ||
    generatedText.has(plainTextFromHtml(entry.html || "").trim())
  ) {
    entry.text = template.text;
    entry.html = template.html || textToHtml(template.text);
  }
  entry.tags = entry.tags.filter((tag) => !generatedTags.has(tag));
  template.tags.forEach((tag) => {
    if (!entry.tags.includes(tag)) entry.tags.push(tag);
  });
  const customTasks = entry.tasks.filter((task) => !generatedTasks.has(task.text));
  entry.tasks = [
    ...customTasks,
    ...template.tasks.map((text) => ({ id: crypto.randomUUID(), text, done: false })),
  ];
  const customFragments = entry.fragments.filter((fragment) => !generatedFragments.has(fragment.text));
  entry.fragments = [
    ...customFragments,
    ...template.fragments.map((text) => ({
      id: crypto.randomUUID(),
      text,
      createdAt: new Date().toISOString(),
    })),
  ];
  if (!entry.bullets.length && template.bullets?.length) {
    entry.bullets = template.bullets.map((bullet) => ({
      id: crypto.randomUUID(),
      type: bullet.type || "note",
      text: bullet.text,
      done: false,
      createdAt: new Date().toISOString(),
    }));
  }
  entry.metrics = { ...(entry.metrics || template.metrics || { energy: 3, stress: 2, sleep: 7 }) };
}

function textToHtml(text) {
  return text
    .split(/\n{2,}/)
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function renderMode() {
  const entry = currentEntry();
  const mode = entry.mode || "daily";
  const copy = MODE_COPY[mode] || MODE_COPY.daily;
  const isBulletMode = mode === "bullet";
  const isCollectionMode = ["monthly", "reading", "travel", "fiveyear"].includes(mode);
  if (elements.pageExtras) {
    elements.pageExtras.open = ["bullet", "memory", "mood"].includes(mode);
  }
  elements.journalSpread.dataset.mode = mode;
  elements.body.dataset.editorTemplate = mode;
  applyPlanInk(entry, mode);
  requestAnimationFrame(snapEditorToRules);
  requestAnimationFrame(() => renderMarks());
  if (elements.entryModeLabel) elements.entryModeLabel.textContent = copy.eyebrow;
  if (elements.rightPageModeLabel) elements.rightPageModeLabel.textContent = copy.rightEyebrow;
  // The right page is titled by what it is for; the date already heads the left page.
  const rightTitle = $(".paper-page--right .ink-page-title");
  if (rightTitle) rightTitle.textContent = mode === "daily" ? "自由手写" : LAYOUT_LABELS[mode] || copy.rightEyebrow;
  if (elements.editorLabel) elements.editorLabel.textContent = copy.editorLabel;
  if (elements.modeFocus) {
    elements.modeFocus.hidden = !copy.focusLabel;
    elements.modeFocus.setAttribute("aria-hidden", String(!copy.focusLabel));
    elements.modeFocusLabel.textContent = copy.focusLabel || "本页主题";
    const focusPlaceholders = {
      weekly: "这一周最重要的方向",
      memory: "为这一页取一个场景主题",
      mood: "此刻最需要照顾的感受",
      monthly: "这个月想围绕什么生活",
      reading: "这本书正在回应什么",
      travel: "这段旅程要去哪里",
      fiveyear: "留给明年今天的一句话",
    };
    elements.modeFocusInput.placeholder = focusPlaceholders[mode] || "本页最想留下的主题";
  }
  if (elements.bulletKey) {
    elements.bulletKey.hidden = !isBulletMode;
    elements.bulletKey.setAttribute("aria-hidden", String(!isBulletMode));
  }
  if (elements.bulletIndexNote) {
    elements.bulletIndexNote.hidden = !isBulletMode;
    elements.bulletIndexNote.setAttribute("aria-hidden", String(!isBulletMode));
  }
  const visibility = [
    [elements.moodSelect?.closest(".mood-select"), copy.showMood],
    [$(".tag-panel"), copy.showTags],
    [elements.editorToolbar, copy.showToolbar],
  ];
  visibility.forEach(([node, visible]) => {
    if (!node) return;
    node.hidden = !visible;
    node.setAttribute("aria-hidden", String(!visible));
  });
  if (elements.tagInput) elements.tagInput.placeholder = copy.tagPlaceholder || "输入标签";
  const promptRow = $(".prompt-row");
  const promptButtons = $$(".prompt-row button");
  promptRow.hidden = !copy.prompts.length;
  promptRow.setAttribute("aria-hidden", String(!copy.prompts.length));
  if (elements.entryContext) {
    const showContext = Boolean(copy.prompts.length || copy.showTags || copy.showMood);
    const summary = elements.entryContext.querySelector("summary > span");
    if (summary) summary.textContent = copy.showMood && copy.showTags ? "心情与标签" : copy.showMood ? "心情与提示" : "标签与提示";
    elements.entryContext.hidden = !showContext;
    elements.entryContext.setAttribute("aria-hidden", String(!showContext));
    if (!showContext) elements.entryContext.open = false;
    renderEntryContextMeta();
  }
  promptButtons.forEach((button, index) => {
    const prompt = copy.prompts[index];
    button.hidden = !prompt;
    if (!prompt) return;
    button.textContent = prompt[0];
    button.dataset.prompt = prompt[1];
  });
  if (elements.journalEditor) {
    elements.journalEditor.dataset.placeholder = copy.placeholder;
    elements.journalEditor.setAttribute("aria-label", copy.editorLabel);
  }
  elements.mobilePageButtons.forEach((button) => {
    const isRightPage = button.dataset.mobilePageTarget === "ink";
    button.textContent = isRightPage ? copy.mobileRight : copy.mobileLeft;
  });
  $$("[data-mode-template]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.modeTemplate === mode);
  });
  if (elements.collectionView) {
    elements.collectionView.hidden = !isCollectionMode;
    elements.collectionView.setAttribute("aria-hidden", String(!isCollectionMode));
    renderCollectionView(mode);
  }
  renderCalendarScaleNavigation(mode);
  revealPageMotif();
}

function modeModuleDefaults(mode) {
  const defaults = {
    // `days` holds the few words typed in a day's box on the month's calendar, by date key.
    monthly: { priorities: "", memo: "", days: {} },
    reading: { book: "", author: "", progress: 0, rating: 0, quote: "", reflection: "" },
    travel: { destination: "", route: "", budget: "", packing: "", keepsake: "" },
    fiveyear: { line: "" },
  };
  return { ...(defaults[mode] || {}) };
}

function currentModeModule(mode) {
  const entry = currentEntry();
  entry.modules = entry.modules || {};
  entry.modules[mode] = { ...modeModuleDefaults(mode), ...(entry.modules[mode] || {}) };
  return entry.modules[mode];
}

function moduleValue(value) {
  return escapeHtml(String(value ?? ""));
}

function renderCollectionView(mode) {
  const root = elements.collectionView;
  if (!root) return;
  if (!["monthly", "reading", "travel", "fiveyear"].includes(mode)) {
    root.replaceChildren();
    return;
  }
  const data = currentModeModule(mode);
  if (mode === "monthly") renderMonthlyCollection(root, data);
  if (mode === "reading") renderReadingCollection(root, data);
  if (mode === "travel") renderTravelCollection(root, data);
  if (mode === "fiveyear") renderFiveYearCollection(root, data);
  // Text areas on these pages grow with their text, like the week's; there is no corner grip.
  requestAnimationFrame(() => root.querySelectorAll("textarea:not([data-day-note])").forEach(fitTextareaToText));
}

function fitTextareaToText(textarea) {
  textarea.style.height = "auto";
  textarea.style.height = `${textarea.scrollHeight}px`;
}

function renderMonthlyCollection(root, data) {
  const selected = parseDate(state.selectedDate);
  const focusKey = calendarFocusKey();
  const year = selected.getFullYear();
  const month = selected.getMonth();
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - ((first.getDay() + 6) % 7));
  // A month as planners print it (and as digital planners link it): a box for each day, its number
  // small in the corner, which opens the day's page; the rest of the box is for writing, typed here
  // or by hand on the page's writing layer. Only as many weeks as the month needs.
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const weeks = Math.ceil((((first.getDay() + 6) % 7) + daysInMonth) / 7);
  const notes = data.days && typeof data.days === "object" ? data.days : {};
  const today = todayKey();
  const cells = [];
  for (let index = 0; index < weeks * 7; index += 1) {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = toDateKey(date);
    const inMonth = date.getMonth() === month;
    const candidate = state.entries[key];
    if (candidate) normalizeEntry(candidate, key);
    const saved = candidate && hasMeaningfulContent(candidate, key);
    const weekday = (date.getDay() + 6) % 7;
    const classes = ["month-cell", inMonth ? "" : "is-muted", key === today ? "is-today" : "", key === focusKey ? "is-current" : "", saved ? "has-entry" : "", weekday === 5 ? "is-saturday" : "", weekday === 6 ? "is-sunday" : ""].filter(Boolean).join(" ");
    const dayLabel = `${date.getFullYear()}年${defaultDayTitle(key)}`;
    const note = inMonth
      ? `<textarea class="month-cell__note" data-day-note="${key}" rows="2" aria-label="${dayLabel}的备注">${moduleValue(notes[key] || "")}</textarea>`
      : "";
    cells.push(`<div class="${classes}" style="--weekday:${weekday}"><button type="button" class="month-cell__date" data-collection-date="${key}" ${key === today ? 'aria-current="date"' : ""} aria-label="打开${dayLabel}的日页">${date.getDate()}</button>${note}</div>`);
  }
  root.innerHTML = `
    <div class="collection-heading"><div><span>${headingEyebrow("monthly")}</span><h3>${year}.${String(month + 1).padStart(2, "0")}</h3></div><small>点日期翻日页<br>点格内写备注</small></div>
    <div class="month-board" role="group" aria-label="${year}年${month + 1}月月历" style="--weeks: ${weeks}">
      <div class="month-board__weekdays" aria-hidden="true"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span class="is-saturday">六</span><span class="is-sunday">日</span></div>
      <div class="month-board__cells">${cells.join("")}</div>
    </div>
    <div class="collection-fields collection-fields--split">
      <label><span>本月重点 · 最多三件</span><textarea data-module-field="priorities" placeholder="只留下真正重要的事，也可以空着">${moduleValue(data.priorities)}</textarea></label>
      <label><span>无日期备忘</span><textarea data-module-field="memo" placeholder="不确定哪天做的事，先放在这里">${moduleValue(data.memo)}</textarea></label>
    </div>`;
  const board = root.querySelector(".month-board");
  board.addEventListener("focusin", event => {
    if (!event.target.matches("[data-day-note]")) return;
    fitTextareaToText(event.target);
    event.target.scrollIntoView({ block: "center", behavior: "instant" });
  });
  board.addEventListener("focusout", event => {
    if (!event.target.matches("[data-day-note]")) return;
    event.target.style.removeProperty("height");
    event.target.scrollTop = 0;
  });
  board.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.isComposing || !event.target.matches("[data-day-note]")) return;
    event.preventDefault();
    event.target.previousElementSibling.focus({ preventScroll: true });
  });
}

// A right page is headed like the left one: a small label in English over its title.
function headingEyebrow(mode) {
  return (MODE_COPY[mode]?.rightEyebrow || "").replace(/&/g, "&amp;");
}

function renderReadingCollection(root, data) {
  const rating = Number(data.rating) || 0;
  root.innerHTML = `
    <div class="collection-heading"><div><span>${headingEyebrow("reading")}</span><h3>${moduleValue(data.book) || "阅读札记"}</h3></div></div>
    <div class="collection-fields collection-fields--book">
      <label><span>书名</span><input data-module-field="book" value="${moduleValue(data.book)}" placeholder="正在读什么" /></label>
      <label><span>作者</span><input data-module-field="author" value="${moduleValue(data.author)}" placeholder="作者 / 译者" /></label>
    </div>
    <label class="collection-progress"><span>阅读进度 <output>${Number(data.progress) || 0}%</output></span><input type="range" min="0" max="100" step="5" value="${Number(data.progress) || 0}" data-module-field="progress" /></label>
    <div class="collection-rating" role="group" aria-label="阅读评分"><span>读后余韵</span>${[1, 2, 3, 4, 5].map((value) => `<button type="button" data-reading-rating="${value}" class="${value <= rating ? "is-active" : ""}" aria-label="${value}分">${value <= rating ? "●" : "○"}</button>`).join("")}</div>
    <div class="collection-fields collection-fields--split">
      <label><span>摘录</span><textarea data-module-field="quote">${moduleValue(data.quote)}</textarea></label>
      <label><span>读后感</span><textarea data-module-field="reflection">${moduleValue(data.reflection)}</textarea></label>
    </div>`;
}

function renderTravelCollection(root, data) {
  root.innerHTML = `
    <div class="collection-heading"><div><span>${headingEyebrow("travel")}</span><h3>${moduleValue(data.destination) || "旅途采集"}</h3></div></div>
    <div class="collection-fields collection-fields--book">
      <label><span>目的地</span><input data-module-field="destination" value="${moduleValue(data.destination)}" placeholder="城市 / 山 / 海" /></label>
      <label><span>预算</span><input data-module-field="budget" value="${moduleValue(data.budget)}" placeholder="可留空" /></label>
    </div>
    <div class="travel-route-mark" aria-hidden="true"><i></i><i></i><i></i><span></span></div>
    <div class="collection-fields collection-fields--split">
      <label><span>路线与预约</span><textarea data-module-field="route" placeholder="车次、住处、想去但不强求的地方">${moduleValue(data.route)}</textarea></label>
      <label><span>行李清单</span><textarea data-module-field="packing">${moduleValue(data.packing)}</textarea></label>
    </div>
    <label class="collection-wide-field"><span>旅行见闻</span><textarea data-module-field="keepsake">${moduleValue(data.keepsake)}</textarea></label>`;
}

function renderFiveYearCollection(root, data) {
  const selected = parseDate(state.selectedDate);
  const rows = [];
  for (let offset = 4; offset >= 0; offset -= 1) {
    const date = new Date(selected);
    date.setFullYear(selected.getFullYear() - offset);
    const key = toDateKey(date);
    const entry = state.entries[key];
    let excerpt = "这一年还没有写下什么";
    if (entry) {
      normalizeEntry(entry, key);
      const group = pageGroupsForRead(entry, key).find((candidate) => hasUserContent(candidate, key));
      const text = group && (plainTextFromHtml(group.html || "").trim() || group.text?.trim() || group.focus?.trim());
      if (text) excerpt = text.replace(/\s+/g, " ").slice(0, 72);
    }
    rows.push(`<button type="button" class="fiveyear-row ${key === state.selectedDate ? "is-current" : ""}" data-collection-date="${key}"><strong>${date.getFullYear()}</strong><span>${moduleValue(excerpt)}</span></button>`);
  }
  root.innerHTML = `
    <div class="collection-heading"><div><span>${headingEyebrow("fiveyear")}</span><h3>${selected.getMonth() + 1}月${selected.getDate()}日</h3></div></div>
    <div class="fiveyear-list">${rows.join("")}</div>
    <label class="collection-wide-field"><span>这一年的一句话</span><input data-module-field="line" value="${moduleValue(data.line)}" placeholder="一句就够了" /></label>`;
}

function handleCollectionInput(event) {
  const dayNote = event.target.closest("[data-day-note]");
  if (dayNote) {
    const module = currentModeModule("monthly");
    module.days = { ...(module.days || {}) };
    if (dayNote.value.trim()) module.days[dayNote.dataset.dayNote] = dayNote.value;
    else delete module.days[dayNote.dataset.dayNote];
    if (document.activeElement === dayNote) fitTextareaToText(dayNote);
    persistState();
    return;
  }
  const field = event.target.closest("[data-module-field]");
  if (!field) return;
  const mode = currentEntry().mode;
  currentModeModule(mode)[field.dataset.moduleField] = field.value;
  if (field instanceof HTMLTextAreaElement) fitTextareaToText(field);
  if (field.type === "range") field.closest("label")?.querySelector("output")?.replaceChildren(`${field.value}%`);
  persistState();
}

function handleCollectionClick(event) {
  const dateButton = event.target.closest("[data-collection-date]");
  if (dateButton) {
    navigateToCalendarPage(dateButton.dataset.collectionDate, "day");
    return;
  }
  const ratingButton = event.target.closest("[data-reading-rating]");
  if (!ratingButton) return;
  currentModeModule("reading").rating = Number(ratingButton.dataset.readingRating);
  renderCollectionView("reading");
  persistState();
}

function saveCustomTemplate() {
  const entry = currentEntry();
  const name = prompt("给这个自定义模板取个名字");
  if (!name) return;
  state.customTemplates = state.customTemplates || [];
  state.customTemplates.unshift({
    id: crypto.randomUUID(),
    name: name.trim(),
    mode: entry.mode || "daily",
    title: entry.title,
    focus: entry.focus,
    text: entry.text,
    tags: [...entry.tags],
    tasks: entry.tasks.map((task) => task.text),
    fragments: entry.fragments.map((fragment) => fragment.text),
    bullets: entry.bullets.map((bullet) => ({ type: bullet.type, text: bullet.text })),
    photos: [],
    metrics: { ...entry.metrics },
    createdAt: new Date().toISOString(),
  });
  renderCustomTemplates();
  persistState();
}

// Saved templates sit beside the built-in ones (not inside 更多), all of them, each removable.
function renderCustomTemplates() {
  state.customTemplates = state.customTemplates || [];
  elements.customTemplateList.replaceChildren();
  if (elements.myTemplates) elements.myTemplates.hidden = !state.customTemplates.length;
  if (elements.myTemplatesMeta) elements.myTemplatesMeta.textContent = state.customTemplates.length ? `${state.customTemplates.length} 个` : "";
  state.customTemplates.forEach((template, position) => {
    const row = document.createElement("div");
    row.className = "custom-template";
    const apply = document.createElement("button");
    apply.type = "button";
    apply.className = "custom-template__apply";
    const tags = (template.tags || []).map((tag) => `#${tag}`).join(" ");
    apply.innerHTML = `<strong>${escapeHtml(template.name || template.title || "未命名模板")}</strong><span>${escapeHtml([LAYOUT_LABELS[template.mode] || "自由双页", tags].filter(Boolean).join(" · "))}</span>`;
    apply.addEventListener("click", () => applyModeTemplate(template.mode || "daily", template));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "custom-template__remove";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `删除模板「${template.name || template.title || "未命名模板"}」`);
    remove.addEventListener("click", () => {
      state.customTemplates = state.customTemplates.filter((candidate) => candidate !== template);
      renderCustomTemplates();
      persistState();
      notify(`已删除模板「${template.name || template.title || "未命名模板"}」`, {
        label: "撤销",
        run: () => {
          state.customTemplates.splice(Math.min(position, state.customTemplates.length), 0, template);
          renderCustomTemplates();
          persistState();
        },
      });
    });
    row.append(apply, remove);
    elements.customTemplateList.append(row);
  });
}

function moduleTexts(value, path = "") {
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      moduleTexts(child, /^\d{4}-\d{2}-\d{2}$/.test(key) ? key + " " : path));
  }
  const text = String(value ?? "").trim();
  return text && value !== false && value !== 0 ? [path + text] : [];
}

function hasModuleContent(entry) {
  return moduleTexts(entry.modules).length > 0;
}

function hasUserContent(entry, key = state.selectedDate) {
  const hasCustomTasks = entry.tasks.some((task) => task.done || !DEFAULT_TASK_TEXTS.includes(task.text));
  return Boolean(
    hasEntryDrafts(entry) ||
    (entry.text || "").trim() ||
      (entry.html || "").replace(/<[^>]*>/g, "").trim() ||
      entry.focus.trim() ||
      entry.mood ||
      (pageScopeForMode(entry.mode) === "day" && entry.title?.trim() && !isDefaultDayTitle(entry.title) && entry.title !== modePresets()[entry.mode]?.title) ||
      Object.values(entry.marks || {}).some((list) => list?.length) ||
      Object.values(entry.habits || {}).some(Boolean) ||
      (entry.metrics && (entry.metrics.energy !== 3 || entry.metrics.stress !== 2 || entry.metrics.sleep !== 7)) ||
      entry.ink ||
      entry.strokes.length ||
      entry.tags.length ||
      entry.fragments.length ||
      entry.bullets.length ||
      entry.photos.length ||
      entry.stamp ||
      entry.bookmarked ||
      Object.values(entry.week || {}).some((text) => String(text || "").trim()) ||
      Boolean(state.health?.summaries?.[key]) ||
      entry.stickers.length ||
      hasModuleContent(entry) ||
      hasCustomTasks
  );
}

function pageGroupsForRead(entry, key = state.selectedDate) {
  normalizeEntry(entry, key);
  const activeIndex = entry.activePageGroup || 0;
  return entry.pageGroups.map((group, index) =>
    index === activeIndex ? capturePageGroup(entry, group) : group
  );
}

function hasDayContent(entry, key = state.selectedDate) {
  return pageGroupsForRead(entry, key).some((group) => hasUserContent(group, key));
}

function hasMeaningfulContent(entry, key = state.selectedDate) {
  return hasDayContent(entry, key);
}

function calculateStreak() {
  let streak = 0;
  const cursor = parseDate(todayKey());
  while (true) {
    const key = toDateKey(cursor);
    const entry = state.entries[key];
    if (!entry) break;
    normalizeEntry(entry, key);
    if (!hasMeaningfulContent(entry, key)) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function journalPageIndex() {
  return Object.entries(state.entries)
    .sort(([a], [b]) => b.localeCompare(a))
    .flatMap(([key, entry]) => pageGroupsForRead(entry, key)
      .map((group, index) => ({ key, group, index }))
      .filter(({ group }) => hasUserContent(group, key)));
}

function searchablePageText(group, key) {
  return [
    key, LAYOUT_LABELS[group.mode], group.title,
    group.text || plainTextFromHtml(group.html || ""), group.focus,
    ...(group.tags || []),
    ...(group.fragments || []).map((item) => item.text),
    ...(group.bullets || []).map((item) => item.text),
    ...(group.tasks || []).filter((item) => !DEFAULT_TASK_TEXTS.includes(item.text)).map((item) => item.text),
    ...(group.photos || []).map((item) => `${item.name || ""} ${item.caption || ""}`),
    ...Object.entries(group.week || {}).flat(),
    ...moduleTexts(group.modules),
  ].filter(Boolean).join(" ");
}

function filterJournalPages(pages, { query = "", scope = "all", type = "all", tag = "", start = "", end = "" }) {
  const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return pages.filter(({ key, group }) => {
    if (scope === "bookmarks" && !group.bookmarked) return false;
    if (type !== "all" && group.mode !== type) return false;
    if (tag && !(group.tags || []).includes(tag)) return false;
    // Calendar pages span a period; a date filter should include overlapping weeks/months.
    const last = parseDate(key);
    if (group.mode === "weekly") last.setDate(last.getDate() + 6);
    if (group.mode === "monthly") last.setMonth(last.getMonth() + 1, 0);
    if ((start && toDateKey(last) < start) || (end && key > end)) return false;
    const text = searchablePageText(group, key).toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

// A spread contains two leaves, and several fields are under disclosures.
// Keep the excerpt and the destination together, even for an unfiltered bookmark.
function reviewTarget(group, query = "", tag = "") {
  const fields = [];
  const add = (selector, label, value, index = 0) => {
    const text = String(value || "").trim();
    if (text) fields.push({ selector, label, text, index });
  };
  add("#journalEditor", "正文", group.text || plainTextFromHtml(group.html || ""));
  add(MODE_COPY[group.mode]?.focusLabel ? "#modeFocusInput" : "#focusInput", "重点", group.focus);
  (group.fragments || []).forEach((item, i) => add("#fragmentList li", "便签", item.text, i));
  (group.tasks || []).filter(item => item.done || !DEFAULT_TASK_TEXTS.includes(item.text))
    .forEach((item, i) => add("#taskList li", "待办", item.text, i));
  (group.bullets || []).forEach((item, i) => add("#bulletList li", "速记", item.text, i));
  (group.photos || []).forEach((item, i) => add("#photoGrid figure", "照片", [item.caption, item.name].filter(Boolean).join(" "), i));
  (group.tags || []).forEach((value, i) => add("#tagList .tag-pill", "页签", value, i));
  if (group.mode === "weekly") {
    for (const [key, text] of Object.entries(group.week || {})) {
      add("#weekGrid textarea", "周计划", text, (parseDate(key).getDay() + 6) % 7);
    }
  }
  for (const [field, value] of Object.entries(group.modules?.[group.mode] || {})) {
    if (field === "days") {
      for (const [day, note] of Object.entries(value || {})) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(day)) add(`#collectionView [data-day-note="${day}"]`, "月历", note);
      }
    } else if (/^[a-z]+$/i.test(field) && !["progress", "rating"].includes(field)) {
      add(`#collectionView [data-module-field="${field}"]`, LAYOUT_LABELS[group.mode], value);
    }
  }
  if (!isDefaultDayTitle(group.title)) add("#entryTitle", "标题", group.title);
  for (const term of query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)) {
    const hit = fields.find(field => field.text.toLocaleLowerCase().includes(term));
    if (hit) return { ...hit, term };
  }
  if (tag) return fields.find(field => field.label === "页签" && field.text === tag);
  if (fields.length) return fields[0];
  // Drafts stay out of excerpts and keyword searches; offer a way back to the unfinished field.
  for (const field of DRAFT_FIELDS) {
    if (group.drafts?.[field]) return { selector: `#${field}Input`, label: "草稿", text: "有未提交的草稿", index: 0 };
  }
  if (group.ink || group.strokes?.length || group.marks?.right?.length) return { selector: ".paper-page--right", label: "手写", text: "右页手写", index: 0 };
  if (group.marks?.left?.length) return { selector: ".paper-page--left", label: "手写", text: "左页手写", index: 0 };
  return null;
}

function openReviewPage(key, index, target) {
  openPageGroupForDate(key, index);
  if (!target || state.selectedDate !== key || currentEntry().activePageGroup !== index) return;
  const item = $$(target.selector, elements.journalSpread)[target.index];
  const paper = item?.closest(".paper-page");
  if (!paper) return;
  const side = paper.classList.contains("paper-page--right") ? "ink" : "write";
  setMobilePage(side);
  const details = item.closest("details");
  if (details) details.open = true;
  // Keep the software keyboard closed. Scroll the paper without selecting or
  // modifying editable content, including a hit far down a long paragraph.
  requestAnimationFrame(() => {
    if (state.selectedDate !== key || currentEntry().activePageGroup !== index || !item.getClientRects().length) return;
    if (item !== elements.journalEditor) {
      if (item.matches("[data-day-note]") && item.scrollHeight > item.clientHeight) {
        item.classList.add("is-revealed");
        fitTextareaToText(item);
        const hidePreview = () => {
          item.classList.remove("is-revealed");
          item.style.removeProperty("height");
          document.removeEventListener("pointerdown", hidePreview, true);
          document.removeEventListener("focusin", hidePreview, true);
        };
        document.addEventListener("pointerdown", hidePreview, true);
        document.addEventListener("focusin", hidePreview, true);
      }
      item.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      return;
    }
    paper.scrollTop = 0;
    if (!target.term) return;
    const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const offset = node.data.toLocaleLowerCase().indexOf(target.term);
      if (offset < 0) continue;
      const range = document.createRange();
      range.setStart(node, Math.min(offset, node.length));
      range.collapse(true);
      const box = range.getBoundingClientRect();
      if (box.height) paper.scrollTop += box.top - paper.getBoundingClientRect().top - paper.clientHeight / 3;
      break;
    }
  });
}

function reviewExcerpt(group, key, query, target = reviewTarget(group, query)) {
  const source = target?.term ? target.text : searchablePageText(group, key);
  const term = query.split(/\s+/).find((word) => word && source.toLocaleLowerCase().includes(word.toLocaleLowerCase()));
  if (!term) return escapeHtml(pageGroupExcerpt(group, target));
  const index = source.toLocaleLowerCase().indexOf(term.toLocaleLowerCase());
  const start = Math.max(0, index - 24);
  const end = Math.min(source.length, index + term.length + 60);
  return `${start ? "…" : ""}${escapeHtml(source.slice(start, index))}<mark>${escapeHtml(source.slice(index, index + term.length))}</mark>${escapeHtml(source.slice(index + term.length, end))}${end < source.length ? "…" : ""}`;
}

// The index is rebuilt only while 回看 is on screen; otherwise it is marked stale and rebuilt on open.
let searchStale = true;
function renderSearch({ force = false } = {}) {
  const reviewShowing = elements.rightDock?.classList.contains("is-open") && elements.rightDock.dataset.mobilePanel === "review";
  if (!force && !reviewShowing) {
    searchStale = true;
    return;
  }
  searchStale = false;
  const pages = journalPageIndex();
  const tag = elements.reviewTagFilter.value;
  const tags = [...new Set(pages.flatMap(({ group }) => group.tags || []).concat(tag || []))].sort((a, b) => a.localeCompare(b, "zh-CN"));
  elements.reviewTagFilter.innerHTML = `<option value="">全部页签</option>${tags.map((value) => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join("")}`;
  elements.reviewTagFilter.value = tag;
  const filters = {
    query: elements.searchInput.value.trim(), scope: reviewScope,
    type: elements.reviewTypeFilter.value, tag,
    start: elements.reviewStartDate.value, end: elements.reviewEndDate.value,
  };
  const signature = JSON.stringify(filters);
  if (signature !== reviewFilterSignature) reviewLimit = 20;
  reviewFilterSignature = signature;
  const invalidRange = filters.start && filters.end && filters.start > filters.end;
  elements.reviewEndDate.setCustomValidity(invalidRange ? "结束日期不能早于开始日期" : "");
  const matches = invalidRange ? [] : filterJournalPages(pages, filters);
  const hasFilters = filters.query || filters.tag || filters.start || filters.end || filters.type !== "all" || reviewScope !== "all";
  const criteria = [
    filters.type !== "all" && LAYOUT_LABELS[filters.type],
    filters.tag && `#${filters.tag}`,
    filters.start && filters.end ? `${filters.start} 至 ${filters.end}` :
      filters.start ? `从 ${filters.start} 起` : filters.end && `截至 ${filters.end}`,
  ].filter(Boolean);
  elements.reviewFilterToggle.classList.toggle("has-filters", criteria.length > 0);
  elements.reviewDateLabel.hidden = !criteria.length || !elements.reviewFilters.hidden;
  elements.reviewDateLabel.textContent = criteria.join(" · ");
  elements.reviewSummary.textContent = invalidRange ? "结束日期不能早于开始日期" : `共 ${matches.length} 条${matches.length > reviewLimit ? ` · 已显示 ${reviewLimit} 条` : ""}`;
  elements.reviewResetButton.hidden = !hasFilters;
  elements.reviewMoreButton.hidden = matches.length <= reviewLimit;
  elements.searchResults.replaceChildren();
  if (!matches.length) {
    const emptyBookmarks = reviewScope === "bookmarks" && !filters.query && !criteria.length;
    const message = invalidRange ? "请调整日期范围。" :
      emptyBookmarks ? "还没有书签。在页脚点一下书签，就能在这里找到那一页。" :
      hasFilters ? "没有符合条件的内页。" : "还没有写过的页。";
    appendEmptyState(elements.searchResults, message, "p");
    return;
  }
  matches.slice(0, reviewLimit).forEach(({ key, group, index }) => {
    const date = parseDate(key);
    const button = document.createElement("button");
    button.type = "button";
    button.className = "review-page";
    const label = LAYOUT_LABELS[group.mode] || "自由内页";
    // A shared filter tag says nothing about which of the matching pages to open.
    const summary = reviewTarget(group, filters.query, filters.query ? filters.tag : "");
    // The date column already says which day it is; the meta line adds what the column cannot.
    const sameYear = key.slice(0, 4) === todayKey().slice(0, 4);
    const scope = pageScopeForMode(group.mode);
    const positions = scopedGroupIndexes(state.entries[key], scope);
    const position = Math.max(0, positions.indexOf(index));
    const meta = [
      !sameYear && `${date.getFullYear()}年`,
      scope === "day" && WEEKDAY_NAMES[date.getDay()],
      group.mode === "daily" ? summary?.label || "日记" : label,
      positions.length > 1 && `第 ${pageRangeLabel(position)} 页`,
    ].filter(Boolean).join(" · ");
    const title = isDefaultDayTitle(group.title) || summary?.label === "标题" ? "" : group.title || "";
    button.innerHTML = `
      <span class="review-page__date" aria-hidden="true"><small>${date.getMonth() + 1}月</small><strong>${String(date.getDate()).padStart(2, "0")}</strong></span>
      <span class="review-page__body">
        ${title ? `<strong class="review-page__title">${escapeHtml(title)}</strong>` : ""}
        <span class="review-page__excerpt">${reviewExcerpt(group, key, filters.query, summary)}</span>
        <small class="review-page__meta">${escapeHtml(meta)}</small>
      </span>
      ${group.bookmarked ? '<svg class="review-page__bookmark" aria-label="已夹书签"><use href="#icon-bookmark"></use></svg>' : ""}`;
    const pageDate = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
    const preview = button.querySelector(".review-page__excerpt").textContent;
    button.setAttribute("aria-label", [pageDate, label, `第 ${pageRangeLabel(position)} 页`, summary?.label, title, preview, group.bookmarked && "已夹书签"].filter(Boolean).join("，"));
    button.addEventListener("click", () => openReviewPage(key, index, summary));
    elements.searchResults.append(button);
  });
}

function setReviewScope(scope) {
  reviewScope = scope;
  $$("[data-review-scope]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.reviewScope === scope)));
  renderSearch();
}

function setReviewFiltersOpen(open) {
  elements.reviewFilters.hidden = !open;
  elements.reviewFilterToggle.setAttribute("aria-expanded", String(open));
  elements.reviewDateLabel.hidden = open || !elements.reviewDateLabel.textContent;
}

function resetReviewFilters() {
  elements.searchInput.value = "";
  elements.reviewTypeFilter.value = "all";
  elements.reviewTagFilter.value = "";
  elements.reviewStartDate.value = "";
  elements.reviewEndDate.value = "";
  setReviewFiltersOpen(false);
  setReviewScope("all");
  elements.reviewFilterToggle.focus({ preventScroll: true });
}

function startOfWeek(date) {
  const result = new Date(date);
  const day = (date.getDay() + 6) % 7;
  result.setDate(date.getDate() - day);
  result.setHours(0, 0, 0, 0);
  return result;
}

function renderWeek() {
  const entry = currentEntry();
  const start = startOfWeek(parseDate(state.selectedDate));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const focusKey = calendarFocusKey();
  if (elements.weekRangeLabel) {
    elements.weekRangeLabel.textContent = weekRangeText(toDateKey(start));
  }
  elements.weekGrid.innerHTML = "";

  WEEKDAYS.forEach((weekday, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    const key = toDateKey(date);
    const card = document.createElement("div");
    card.className = "week-day";
    if (key === focusKey) card.classList.add("is-current");
    // Planner convention: Saturday in blue, Sunday in red.
    if (date.getDay() === 6) card.classList.add("is-saturday");
    if (date.getDay() === 0) card.classList.add("is-sunday");
    const dayEntry = state.entries[key];
    let linkedPageCount = 0;
    let linkedExcerpt = "";
    let firstLinked = null;
    if (dayEntry) {
      normalizeEntry(dayEntry, key);
      card.classList.toggle("has-entry", hasDayContent(dayEntry, key));
      const linkedPages = pageGroupsForRead(dayEntry, key)
        .map((group, pageIndex) => ({ group, pageIndex }))
        .filter(({ group }) => pageScopeForMode(group.mode) === "day" && hasUserContent(group, key));
      linkedPageCount = linkedPages.length;
      firstLinked = linkedPages[0];
      linkedExcerpt = firstLinked ? pageGroupExcerpt(firstLinked.group) : "";
    }

    const title = document.createElement("button");
    title.type = "button";
    title.className = "week-day__date";
    title.setAttribute("aria-label", `打开${shortDateLabel(key)}的日页`);
    const dayLabel = document.createElement("span");
    dayLabel.textContent = weekday;
    const dateLabel = document.createElement("small");
    // The day of the month, large; the month is in the page's head.
    dateLabel.textContent = String(date.getDate());
    title.append(dayLabel, dateLabel);
    title.addEventListener("click", () => navigateToCalendarPage(key, "day"));

    const textarea = document.createElement("textarea");
    textarea.rows = 1;
    textarea.setAttribute("aria-label", `${shortDateLabel(key)}的安排`);
    textarea.placeholder = "安排、约定或留白";
    textarea.value = entry.week[key] || "";
    textarea.addEventListener("input", () => {
      entry.week[key] = textarea.value;
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
      persistState();
      scheduleStats();
      renderSearch();
    });
    requestAnimationFrame(() => {
      textarea.style.height = "auto";
      textarea.style.height = `${textarea.scrollHeight}px`;
    });

    card.append(title, textarea);
    if (linkedPageCount) {
      const linked = document.createElement("button");
      linked.type = "button";
      linked.className = "week-day__linked";
      linked.innerHTML = "日记 ›";
      linked.title = linkedExcerpt ? `当天记录：${linkedExcerpt}` : "打开当天内页";
      linked.setAttribute("aria-label", `打开${shortDateLabel(key)}的日记${linkedExcerpt ? `：${linkedExcerpt}` : ""}`);
      linked.addEventListener("click", () => openPageGroupForDate(key, firstLinked.pageIndex));
      card.append(linked);
    }
    elements.weekGrid.append(card);
  });
}

function pageGroupExcerpt(group, target = reviewTarget(group)) {
  const value = target?.text || (group.bookmarked ? "已夹书签" : "打开当天内页");
  return value.replace(/\s+/g, " ").slice(0, 34);
}

function addSticker(type, x, y, photo = "") {
  const item = packItem(type);
  if (item && !isPackUnlocked(item.pack)) {
    openPackDialog(item.pack);
    return;
  }
  const preset = item ? { text: item.label, className: `pack-sticker pack-${item.pack}` } : STICKERS[type] || STICKERS["note-butter"];
  const automatic = !Number.isFinite(x) || !Number.isFinite(y);
  const sticker = {
    id: crypto.randomUUID(),
    type: STICKERS[type] || item ? type : "note-butter",
    text: preset.text,
    className: preset.className,
    x: automatic ? 0 : x,
    y: automatic ? 0 : y,
    // Tape goes on nearly straight; paper things are laid down a little askew.
    rotate: Math.round((Math.random() * (item?.pack === "washi" ? 4 : 8) - (item?.pack === "washi" ? 2 : 4)) * 10) / 10,
  };
  if (item?.fields.length) sticker.fields = { date: packDateLabel(state.selectedDate) };
  if (photo) Object.assign(sticker, { type: "photo", className: "photo-cutout", photo, text: "照片" });
  currentEntry().stickers.push(sticker);
  selectedStickerId = sticker.id;
  renderStickers(automatic ? sticker.id : null);
  const placed = elements.stickerLayer.querySelector(`[data-sticker-id="${sticker.id}"]`);
  placed?.classList.add("is-dropping");
  placed?.addEventListener("animationend", () => placed.classList.remove("is-dropping"), { once: true });
  if (item?.fields.length) notify("再点一下这张贴纸，可以改上面的字");
  persistState();
}

function renderStickers(autoPlaceId = null) {
  elements.stickerLayer.innerHTML = "";
  currentEntry().stickers.forEach((sticker) => {
    const item = packItem(sticker.type);
    const preset = STICKERS[sticker.type] || {};
    const button = document.createElement("button");
    button.type = "button";
    button.className = `placed-sticker ${sticker.className}`;
    button.classList.toggle("is-selected", sticker.id === selectedStickerId);
    button.classList.toggle("is-dragging", Boolean(dragSticker?.moved && dragSticker.id === sticker.id));
    button.dataset.stickerId = sticker.id;
    button.style.setProperty("--rotate", `${sticker.rotate}deg`);
    if (sticker.type === "photo" && /^data:image\/(png|jpeg|webp);base64,/.test(sticker.photo)) {
      const image = new Image();
      image.src = sticker.photo;
      image.alt = "照片";
      image.draggable = false;
      button.append(image);
    } else if (item) {
      // Painted stickers are drawn as images: cheap to move, and their filters never clash.
      button.classList.toggle("is-editable", item.fields.length > 0);
      button.style.width = `${item.w}px`;
      button.style.height = `${item.h}px`;
      button.append(packImage(sticker.type, sticker.fields, item.w, item.h));
      button.setAttribute("aria-label", item.fields.length ? `${item.label}，再点一下可以改字` : item.label);
    } else {
      button.textContent = sticker.text;
      button.setAttribute("aria-label", preset.label || preset.text || "贴纸");
    }
    button.addEventListener("pointerdown", startStickerMove);
    button.addEventListener("click", () => {
      selectedStickerId = sticker.id;
      renderStickers();
    });
    elements.stickerLayer.append(button);
    positionSticker(button, sticker, false, sticker.id === autoPlaceId);
  });
  updateStickerTools();
}

function startStickerMove(event) {
  const id = event.currentTarget.dataset.stickerId;
  const sticker = currentEntry().stickers.find((candidate) => candidate.id === id);
  if (!sticker) return;
  const wasSelected = selectedStickerId === id;
  selectedStickerId = id;
  try {
    event.currentTarget.setPointerCapture(event.pointerId);
  } catch {
    // The pointer may already be gone (a very quick tap); dragging still follows window events.
  }
  dragSticker = {
    pointerId: event.pointerId,
    id,
    startX: event.clientX,
    startY: event.clientY,
    stickerX: event.currentTarget.offsetLeft,
    stickerY: event.currentTarget.offsetTop,
    button: event.currentTarget,
    wasSelected,
  };
  event.preventDefault();
  elements.stickerLayer.querySelectorAll("button").forEach((button) => button.classList.toggle("is-selected", button === event.currentTarget));
  updateStickerTools();
}

function moveSticker(event) {
  if (!dragSticker || event.pointerId !== dragSticker.pointerId) return;
  const sticker = currentEntry().stickers.find((candidate) => candidate.id === dragSticker.id);
  if (!sticker) return;
  if (!dragSticker.moved && Math.hypot(event.clientX - dragSticker.startX, event.clientY - dragSticker.startY) < 3) return;
  dragSticker.moved = true;
  sticker.x = dragSticker.stickerX + event.clientX - dragSticker.startX;
  sticker.y = dragSticker.stickerY + event.clientY - dragSticker.startY;
  positionSticker(dragSticker.button, sticker, true);
  frameSelectedSticker(dragSticker.button);
}

function endStickerMove(event) {
  if (!dragSticker || event.pointerId !== dragSticker.pointerId) return;
  const { id, wasSelected, startX, startY, moved } = dragSticker;
  dragSticker = null;
  if (moved) renderStickers();
  // A second tap (not a drag) on a sticker with words opens them for editing.
  const still = Math.hypot(event.clientX - startX, event.clientY - startY) < 4;
  const sticker = currentEntry().stickers.find((candidate) => candidate.id === id);
  if (!moved && event.type === "pointerup" && still && wasSelected && packItem(sticker?.type)?.fields.length) {
    openStickerEditor(id);
    return;
  }
  if (moved) persistState();
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function deleteSelectedSticker() {
  if (!selectedStickerId) {
    notify("先点选一枚贴纸");
    return;
  }
  const entry = currentEntry();
  const key = pageHistoryKey();
  const index = entry.stickers.findIndex((item) => item.id === selectedStickerId);
  const deleted = entry.stickers[index];
  entry.stickers = entry.stickers.filter((sticker) => sticker.id !== selectedStickerId);
  selectedStickerId = null;
  renderStickers();
  notify("已删除贴纸", { label: "撤销", run() {
    if (pageHistoryKey() !== key || !deleted || currentEntry().stickers.some((item) => item.id === deleted.id)) return;
    currentEntry().stickers.splice(index, 0, deleted);
    renderStickers();
    persistState();
  } });
  persistState();
}

// ---- 精选系列 -------------------------------------------------------------------------------------
// The paid series live in packs.js. Their stickers are drawn as SVG images; a series is opened by a
// 兑换码 from 爱发电, checked here against the hashes in assets/pack-codes.json (the codes themselves
// are never published).

function packApi() {
  return window.OpenPagesPacks || null;
}

function packItem(type) {
  return packApi()?.items?.[type] || null;
}

function packInfo(id) {
  const api = packApi();
  if (!api) return null;
  return api.list.find((pack) => pack.id === id) || (id === "all" ? api.bundle : null);
}

function packDateLabel(key) {
  return String(key || todayKey()).replaceAll("-", ".");
}

const packImageCache = new Map();
function cachedSvgUrl(key, draw) {
  if (!packImageCache.has(key)) {
    if (packImageCache.size > 200) packImageCache.clear();
    packImageCache.set(key, `data:image/svg+xml;charset=utf-8,${encodeURIComponent(draw())}`);
  }
  return packImageCache.get(key);
}

function svgImage(url, width, height) {
  const image = new Image(width, height);
  if (url) image.src = url;
  image.alt = "";
  image.draggable = false;
  image.decoding = "async";
  return image;
}

// Painted stickers take a few to some tens of milliseconds each to draw the first time, so the
// shelf's thumbnails are painted one by one while the browser is idle, never in a single long task.
const packPaintQueue = [];
let packPaintScheduled = false;
function schedulePackPaint() {
  if (packPaintScheduled || !packPaintQueue.length) return;
  packPaintScheduled = true;
  const run = (deadline) => {
    packPaintScheduled = false;
    do {
      packPaintQueue.shift()?.();
    } while (packPaintQueue.length && (deadline?.timeRemaining?.() ?? 0) > 16);
    schedulePackPaint();
  };
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 500 });
  else window.setTimeout(run, 16);
}

function packImage(type, values, width, height, { lazy = false, priority = false } = {}) {
  const api = packApi();
  if (!api) return document.createTextNode("");
  const words = api.valuesFor(type, values || {});
  const key = `${type}|${JSON.stringify(words)}`;
  const draw = () => cachedSvgUrl(key, () => api.art(type, words));
  if (!lazy || packImageCache.has(key)) return svgImage(draw(), width, height);
  const image = svgImage("", width, height);
  image.classList.add("is-painting");
  const paint = () => {
    if (!image.isConnected) return;
    image.src = draw();
    image.classList.remove("is-painting");
  };
  if (priority) packPaintQueue.unshift(paint);
  else packPaintQueue.push(paint);
  schedulePackPaint();
  return image;
}

// The ribbon that goes with each cover, as a stationer would pair them: terracotta on olive, forest
// green on camel, ochre on blue-black, antique gold on burgundy, navy on natural. A custom cover
// gets a lighter tint of its own colour.
const THEME_RIBBONS = {
  olive: "#b06a5e",
  camel: "#4f6c58",
  blueblack: "#c09445",
  burgundy: "#bb9a5e",
  natural: "#3d4c66",
};
function themeRibbonColors() {
  const base = state.coverTheme === "custom"
    ? mixHex(normalizeHex(state.customCoverColor), "#ffffff", 0.38)
    : THEME_RIBBONS[state.coverTheme] || THEME_RIBBONS.olive;
  return { base, light: mixHex(base, "#ffffff", 0.3), dark: mixHex(base, "#000000", 0.28) };
}

function ribbonImage(style, charm, length) {
  const api = packApi();
  const height = length + (charm === "cut" ? 2 : 34);
  const colors = style === "theme" ? themeRibbonColors() : null;
  const key = `ribbon|${style}|${colors ? colors.base : ""}|${charm}|${length}`;
  return svgImage(cachedSvgUrl(key, () => api.ribbon(colors || style, charm, length)), 34, height);
}

// Rings through the gutter (or along a single page's binding edge), redrawn when the spread's
// height, its page layout or the choice changes.
function renderRings() {
  const spread = elements.journalSpread;
  const api = packApi();
  if (!spread || !api?.rings) return;
  let element = spread.querySelector(":scope > .ring-binding");
  const binding = state.binding || {};
  spread.classList.toggle("has-rings", binding.kind === "rings");
  if (binding.kind !== "rings") {
    element?.remove();
    return;
  }
  const height = spread.clientHeight;
  if (!height) return;
  const pages = [...spread.querySelectorAll(":scope > .paper-page")].filter((page) => getComputedStyle(page).display !== "none");
  const two = pages.length > 1;
  if (!element) {
    element = document.createElement("div");
    element.className = "ring-binding";
    element.setAttribute("aria-hidden", "true");
    spread.append(element);
  }
  const finish = binding.finish in api.ringFinishes ? binding.finish : "silver";
  const key = `${finish}|${two}|${height}`;
  element.classList.toggle("is-single", !two);
  if (element.dataset.key === key) return;
  element.dataset.key = key;
  element.replaceChildren(svgImage(cachedSvgUrl(`rings|${key}`, () => api.rings(height, two, finish)), two ? 72 : 38, height));
}

function readStoredPacks() {
  try {
    const list = JSON.parse(localStorage.getItem(PACKS_KEY) || "[]");
    return Array.isArray(list) ? list.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function syncUnlockedPacks(extra = []) {
  state.unlockedPacks = [...new Set([...(state.unlockedPacks || []), ...readStoredPacks(), ...extra])];
  if (!state.unlockedPacks.length) return;
  try {
    localStorage.setItem(PACKS_KEY, JSON.stringify(state.unlockedPacks));
  } catch {
    // The full journal and its backups also carry the collection.
  }
}

function isPackUnlocked(pack) {
  const list = state.unlockedPacks || [];
  return list.includes("all") || list.includes(pack);
}

function unlockPack(pack) {
  syncUnlockedPacks([pack]);
  persistState();
  renderPackShelf();
  renderRibbon();
}

let packCodeList = null;
async function loadPackCodes(refresh = false) {
  if (!refresh && packCodeList) return packCodeList;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch("./assets/pack-codes.json", {
      cache: refresh ? "no-store" : "no-cache", signal: controller.signal,
    });
    if (!response.ok) throw new Error(`pack codes ${response.status}`);
    const data = await response.json();
    if (!Object.values(PACK_CODE_PREFIXES).every(id => Array.isArray(data?.packs?.[id]))) throw new Error("Incomplete code list");
    packCodeList = data;
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// "washi 7k3m q9tx", "WASHI-7K3M-Q9TX" and "WASHI7K3MQ9TX" are the same code.
function canonicalPackCode(raw) {
  const compact = String(raw || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  const prefix = Object.keys(PACK_CODE_PREFIXES).find((candidate) => compact.startsWith(candidate) && compact.length === candidate.length + 8);
  if (!prefix) return null;
  const rest = compact.slice(prefix.length);
  return { pack: PACK_CODE_PREFIXES[prefix], code: `${prefix}-${rest.slice(0, 4)}-${rest.slice(4)}` };
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function redeemPackCode(raw) {
  const parsed = canonicalPackCode(raw);
  if (!parsed) return { ok: false, message: "兑换码的格式不对，应该像这样：WASHI-7K3M-Q9TX" };
  if (!globalThis.crypto?.subtle) return { ok: false, message: "这个地址暂时不能验证兑换码，请从 https 开头的地址打开开页" };
  try {
    const hash = (await sha256Hex(`openpages-pack:${parsed.code}`)).slice(0, 16);
    const matches = list => list.packs[parsed.pack].includes(hash);
    if (!matches(await loadPackCodes()) && !matches(await loadPackCodes(true))) {
      return { ok: false, message: "没有找到这个兑换码，请核对订单里的完整兑换码。" };
    }
  } catch {
    return { ok: false, message: "暂时无法更新兑换码列表，请联网后再试。已解锁的素材仍可使用。" };
  }
  unlockPack(parsed.pack);
  return { ok: true, pack: parsed.pack };
}

function renderPackShelf() {
  const shelf = document.getElementById("packShelf");
  const api = packApi();
  if (!shelf) return;
  if (!api) {
    shelf.hidden = true;
    return;
  }
  const intro = document.createElement("div");
  intro.className = "pack-shelf__intro";
  const complete = api.list.every(pack => isPackUnlocked(pack.id));
  intro.innerHTML = '<strong>精选系列</strong><button type="button" class="pack-shelf__code">输入兑换码</button>';
  intro.querySelector("button").addEventListener("click", () => openPackDialog("redeem"));
  const album = document.createElement("button");
  album.type = "button";
  album.className = "pack-album";
  album.append(samplePaper(newSample(), false));
  const caption = document.createElement("span");
  caption.textContent = complete ? "四套已集齐 · 翻开试贴页" : `四套合集 · ${api.bundle.price}　翻开试贴页 ›`;
  album.append(caption);
  album.addEventListener("click", () => openPackDialog("all"));
  const cards = api.list.map((pack) => {
    const owned = isPackUnlocked(pack.id);
    const card = document.createElement("article");
    card.className = `pack-card pack-card--${pack.id}`;
    card.classList.toggle("is-owned", owned);
    const head = document.createElement("header");
    head.className = "pack-card__head";
    const name = document.createElement("h4");
    name.textContent = pack.name;
    const badge = document.createElement("span");
    badge.className = "pack-card__badge";
    badge.textContent = owned ? "已拥有" : pack.price;
    const blurb = document.createElement("p");
    blurb.textContent = pack.blurb;
    head.append(name, badge);
    const grid = document.createElement("div");
    grid.className = "pack-card__items";
    if (pack.id === "ribbon") renderRibbonPicker(grid, owned);
    else {
      Object.entries(api.items).filter(([, item]) => item.pack === pack.id).forEach(([type, item]) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "pack-sample";
        button.dataset.packItem = type;
        button.title = !owned ? `试贴 · ${item.label}` : item.fields.length ? `${item.label} · 可以改字` : item.label;
        button.setAttribute("aria-label", owned ? `贴上${item.label}` : `试贴${item.label}`);
        button.append(packImage(type, { date: packDateLabel(state.selectedDate) }, item.w, item.h, { lazy: true }));
        button.addEventListener("click", () => {
          if (!isPackUnlocked(pack.id)) {
            openPackDialog(pack.id, type);
            return;
          }
          addSticker(type);
          if (window.matchMedia("(max-width: 1100px)").matches) closeMobilePanel();
        });
        grid.append(button);
      });
    }
    card.append(head, blurb, grid);
    if (!owned) {
      const unlock = document.createElement("button");
      unlock.type = "button";
      unlock.className = "pack-card__unlock";
      unlock.textContent = "在样页上试贴";
      unlock.addEventListener("click", () => openPackDialog(pack.id));
      card.append(unlock);
    }
    return card;
  });
  shelf.replaceChildren(intro, album, ...cards);
}

function renderRibbonPicker(grid, owned) {
  const api = packApi();
  const choice = state.ribbon || {};
  const row = (label, buttons) => {
    const wrap = document.createElement("div");
    wrap.className = "ribbon-picker";
    const caption = document.createElement("span");
    caption.className = "ribbon-picker__label";
    caption.textContent = label;
    const list = document.createElement("div");
    list.className = "ribbon-picker__list";
    list.append(...buttons);
    wrap.append(caption, list);
    return wrap;
  };
  const option = ({ pressed, locked, label, image, onPick }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "ribbon-option";
    button.setAttribute("aria-pressed", String(pressed));
    button.title = locked ? `试用 · ${label}` : label;
    button.setAttribute("aria-label", button.title);
    button.classList.toggle("is-preview", locked);
    if (image) button.append(image);
    else button.insertAdjacentHTML("beforeend", '<span class="ribbon-option__none" aria-hidden="true"></span>');
    button.addEventListener("click", () => {
      if (locked) {
        openPackDialog("ribbon", label);
        return;
      }
      onPick();
      persistState();
      renderRibbon();
      renderPackShelf();
    });
    return button;
  };
  const styles = [option({ pressed: choice.style === "none", locked: false, label: "不用书签带", image: null, onPick: () => { state.ribbon.style = "none"; } })]
    .concat(Object.entries(api.ribbonStyles).map(([id, style]) => option({
      pressed: choice.style === id,
      locked: !style.free && !owned,
      label: style.name,
      image: ribbonImage(id, "cut", 40),
      onPick: () => { state.ribbon.style = id; },
    })));
  const shown = choice.style in api.ribbonStyles ? choice.style : "mist";
  const charms = Object.entries(api.ribbonCharms).map(([id, charm]) => option({
    pressed: choice.charm === id,
    locked: !charm.free && !owned,
    label: charm.name,
    image: ribbonImage(shown, id, 10),
    onPick: () => {
      state.ribbon.charm = id;
      if (state.ribbon.style === "none") state.ribbon.style = "mist";
    },
  }));
  const binding = state.binding || {};
  const ringOption = (id, finish) => {
    const swatch = document.createElement("span");
    swatch.className = "ring-swatch";
    swatch.style.setProperty("--ring-light", finish.light);
    swatch.style.setProperty("--ring-mid", finish.mid);
    swatch.style.setProperty("--ring-dark", finish.dark);
    return option({
      pressed: binding.kind === "rings" && binding.finish === id,
      locked: !finish.free && !owned,
      label: finish.name,
      image: swatch,
      onPick: () => { state.binding = { kind: "rings", finish: id }; },
    });
  };
  const sewn = document.createElement("span");
  sewn.className = "sewn-swatch";
  const bindings = [option({ pressed: binding.kind !== "rings", locked: false, label: "缝线装订", image: sewn, onPick: () => { state.binding = { kind: "sewn", finish: binding.finish || "silver" }; } })]
    .concat(Object.entries(api.ringFinishes).map(([id, finish]) => ringOption(id, finish)));
  grid.append(row("丝带", styles), row("坠饰", charms), row("装订", bindings));
}

// The ribbon lies from the head of the gutter down the right page's inner margin (on a single page,
// along its binding edge), redrawn only when its length or choice changes.
function renderRibbon() {
  renderRings();
  const spread = elements.journalSpread;
  const api = packApi();
  if (!spread || !api) return;
  let marker = spread.querySelector(":scope > .ribbon-marker");
  const choice = state.ribbon || {};
  if (choice.style === "none") {
    marker?.remove();
    return;
  }
  const height = spread.clientHeight;
  if (!height) return;
  if (!marker) {
    marker = document.createElement("div");
    marker.className = "ribbon-marker";
    marker.setAttribute("aria-hidden", "true");
    spread.append(marker);
  }
  const style = choice.style in api.ribbonStyles ? choice.style : "mist";
  const charm = choice.charm in api.ribbonCharms ? choice.charm : "cut";
  const length = Math.round(Math.max(120, height - 18 - (charm === "cut" ? 34 : 64)));
  const key = `${style}|${style === "theme" ? themeRibbonColors().base : ""}|${charm}|${length}`;
  if (marker.dataset.key === key) return;
  marker.dataset.key = key;
  marker.replaceChildren(ribbonImage(style, charm, length));
}

// ---- A week or month written by hand ----
// The handwriting card (the daily page's right-hand canvas) moves onto the left page of a week or
// month that asks for it; its strokes are that page's own. Back on a typed page, it goes home.
const canvasHome = { parent: null, next: null };

function applyPlanInk(entry, mode) {
  const card = elements.inkCanvas?.closest(".canvas-card");
  const left = elements.journalSpread?.querySelector(":scope > .paper-page--left");
  const editorField = document.getElementById("journalEditor")?.closest(".field");
  if (!card || !left) return;
  if (!canvasHome.parent) {
    canvasHome.parent = card.parentElement;
    canvasHome.next = card.nextSibling;
  }
  // Superseded by the one toolbar: any page takes the pen now, so no page is turned into a canvas.
  const planMode = false;
  const on = false;
  elements.journalSpread.dataset.leftInk = on ? "on" : "off";
  renderPlanSwitch(planMode, on, editorField || left.lastElementChild);
  if (on && card.parentElement !== left) {
    (editorField || left.lastElementChild).after(card);
    restoreInk();
  } else if (!on && card.parentElement !== canvasHome.parent) {
    canvasHome.parent.insertBefore(card, canvasHome.next);
    restoreInk();
  }
}

function renderPlanSwitch(visible, on, anchor) {
  let control = document.getElementById("planInputSwitch");
  if (!control) {
    control = document.createElement("div");
    control.id = "planInputSwitch";
    control.className = "plan-switch";
    control.setAttribute("role", "group");
    control.setAttribute("aria-label", "这一页用文字还是手写");
    control.innerHTML = '<button type="button" data-plan-input="text">文字</button><button type="button" data-plan-input="ink">手写</button>';
    control.addEventListener("click", (event) => {
      const button = event.target.closest("[data-plan-input]");
      if (!button) return;
      const entry = currentEntry();
      const ink = button.dataset.planInput === "ink";
      if (Boolean(entry.leftInk) === ink) return;
      entry.leftInk = ink;
      renderMode();
      elements.body.dataset.inputMode = ink ? "ink" : "write";
      persistState();
      notify(ink ? "这一页改为手写，可以随意画、写、贴" : "这一页改回文字");
    });
    anchor?.before(control);
  } else if (anchor && control.nextElementSibling !== anchor && control !== anchor.previousElementSibling) {
    anchor.before(control);
  }
  control.hidden = !visible;
  control.querySelectorAll("[data-plan-input]").forEach((button) => {
    button.setAttribute("aria-pressed", String((button.dataset.planInput === "ink") === on));
  });
}

// ---- One toolbar, every page ----
// As in Notability: the tool in the bar decides what a touch does, on any page. 键入 types and taps
// as always; 钢笔 and 荧光笔 write over both pages of any day, week or month (on a transparent layer
// per page, so typed text and boxes beneath are untouched); 橡皮 lifts whole strokes. Strokes are
// kept per page side in units of the page's width, so they sit in the same place on phone and desk.
const PEN_SIZES = { 1: 0.0028, 2: 0.0042, 3: 0.0064 };
const MARKER_WIDTH = 0.026;
const HIGHLIGHTS = ["#f2d36b", "#f2a7b4", "#9fd0b4", "#9fc3e8"];
let activeTool = "type";
let toolColor = null;
let highlightColor = HIGHLIGHTS[0];
let toolSize = 2;
// Pen kinds, as on a stationer's counter: 钢笔 swells with pressure, 签字笔 runs even, 铅笔 leaves
// graphite grain, 毛笔 thins and thickens the most.
const PEN_KINDS = { fountain: "钢笔", gel: "签字笔", pencil: "铅笔", brush: "毛笔" };
let penKind = "fountain";
let markStroke = null;
const markHistory = [];
const markFuture = [];

function marksFor(entry, side) {
  if (Array.isArray(entry.marks)) entry.marks = { left: [], right: entry.marks };
  if (!entry.marks || typeof entry.marks !== "object") entry.marks = { left: [], right: [] };
  if (!Array.isArray(entry.marks[side])) entry.marks[side] = [];
  return entry.marks[side];
}

function setMarksFor(entry, side, list, record = true) {
  marksFor(entry, side);
  if (record) {
    markHistory.push({ key: pageHistoryKey(), side, before: entry.marks[side] });
    if (markHistory.length > 80) markHistory.shift();
    forgetPageSteps(markFuture);
  }
  entry.marks = { ...entry.marks, [side]: list };
}

function inkColors() {
  return (INK_PALETTES[state.inkPalette] || INK_PALETTES.stationery).colors.slice(0, 6);
}

function setTool(tool) {
  activeTool = ["type", "pen", "marker", "eraser"].includes(tool) ? tool : "type";
  elements.body.dataset.tool = activeTool;
  elements.journalSpread.dataset.marking = activeTool === "type" ? "off" : "on";
  if (activeTool !== "type") document.activeElement?.blur?.();
  renderToolDock();
  renderMarks();
}

function renderToolDock() {
  const host = document.querySelector(".context-tools");
  if (!host) return;
  let dock = document.getElementById("toolDock");
  if (!dock) {
    dock = document.createElement("div");
    dock.id = "toolDock";
    dock.className = "tool-dock";
    dock.setAttribute("role", "toolbar");
    dock.setAttribute("aria-label", "书写工具");
    dock.innerHTML = `
      <div class="tool-dock__tools" role="group" aria-label="工具">
        <button type="button" data-tool="type" title="键入" aria-label="键入"><svg viewBox="0 0 20 20"><path d="M5 5.5h10M10 5.5v10M7.5 15.5h5"/></svg></button>
        <button type="button" data-tool="pen" title="钢笔" aria-label="钢笔"><svg viewBox="0 0 20 20"><path d="M4.5 15.5l1.2-4 7.6-7.6a1.6 1.6 0 0 1 2.3 2.3l-7.6 7.6Z M11.8 5.4l2.8 2.8"/></svg></button>
        <button type="button" data-tool="marker" title="荧光笔" aria-label="荧光笔"><svg viewBox="0 0 20 20"><path d="M6 13.5l6.5-8.5 3 2.3-6.5 8.5H6Z M4 17h7"/></svg></button>
        <button type="button" data-tool="eraser" title="橡皮" aria-label="橡皮"><svg viewBox="0 0 20 20"><path d="M8 16h8M4.6 12.6l6.8-6.8a1.6 1.6 0 0 1 2.3 0l2 2a1.6 1.6 0 0 1 0 2.3L10 16H7.9a1.6 1.6 0 0 1-1.1-.5Z M8 9.3l3.5 3.5"/></svg></button>
      </div>
      <div class="tool-dock__ink" role="group" aria-label="笔型、颜色和粗细"></div>`;
    dock.addEventListener("click", (event) => {
      const tool = event.target.closest("button[data-tool]");
      const color = event.target.closest("[data-tool-color]");
      const size = event.target.closest("[data-tool-size]");
      const kind = event.target.closest("[data-pen-kind]");
      if (kind) penKind = kind.dataset.penKind;
      if (event.target.closest("[data-clear-page]")) clearPageMarks();
      if (tool) {
        setTool(tool.dataset.tool);
        return;
      }
      if (color) {
        if (activeTool === "marker") highlightColor = color.dataset.toolColor;
        else toolColor = color.dataset.toolColor;
        if (activeTool === "eraser" || activeTool === "type") setTool("pen");
      }
      if (size) toolSize = Number(size.dataset.toolSize) || 2;
      if (event.target.closest("[data-tool-undo]")) undoMark();
      if (event.target.closest("[data-tool-redo]")) redoMark();
      renderToolDock();
    });
    host.prepend(dock);
    dock.addEventListener("input", (event) => {
      if (!event.target.matches("[data-custom-color]")) return;
      if (activeTool === "marker") highlightColor = event.target.value;
      else toolColor = event.target.value;
      renderToolDock();
    });
  }
  if (!toolColor) toolColor = inkColors()[0];
  const ink = dock.querySelector(".tool-dock__ink");
  const colors = activeTool === "marker" ? HIGHLIGHTS : inkColors();
  const current = activeTool === "marker" ? highlightColor : toolColor;
  const kinds = activeTool === "pen"
    ? `<span class="tool-pens">${Object.entries(PEN_KINDS).map(([id, name]) => `<button type="button" class="tool-pen" data-pen-kind="${id}" aria-pressed="${id === penKind}" title="${name}" aria-label="${name}">${penIcon(id, toolColor)}</button>`).join("")}</span><span class="tool-dock__sep" aria-hidden="true"></span>`
    : "";
  const custom = !colors.includes(current) ? current : "";
  ink.innerHTML = activeTool === "eraser"
    ? `<span class="tool-hint">划过哪一笔，就擦掉整笔</span><span class="tool-dock__sep" aria-hidden="true"></span><button type="button" class="tool-kind" data-clear-page>清空本页手写</button><span class="tool-dock__sep" aria-hidden="true"></span>`
    + `<button type="button" class="tool-step" data-tool-undo aria-label="撤销一笔" ${lastPageStep(markHistory) >= 0 ? "" : "disabled"}><svg viewBox="0 0 20 20"><path d="M7.5 6.5L4 10l3.5 3.5M4.5 10h7a4 4 0 0 1 0 8"/></svg></button>`
    + `<button type="button" class="tool-step" data-tool-redo aria-label="重做一笔" ${lastPageStep(markFuture) >= 0 ? "" : "disabled"}><svg viewBox="0 0 20 20"><path d="M12.5 6.5L16 10l-3.5 3.5M15.5 10h-7a4 4 0 0 0 0 8"/></svg></button>`
    : `${kinds}<span class="tool-group">${colors.map((color) => `<button type="button" class="tool-swatch" data-tool-color="${color}" style="--swatch:${color}" aria-label="颜色" aria-pressed="${color === current}"></button>`).join("")}`
    + `<label class="tool-swatch tool-swatch--custom" style="--swatch:${custom || "conic-gradient(#e66 0 25%, #eb5 0 50%, #5b8 0 75%, #58c 0)"}" aria-pressed="${Boolean(custom)}" title="自定义颜色"><input type="color" data-custom-color value="${/^#[0-9a-f]{6}$/i.test(current) ? current : "#2f3330"}" aria-label="自定义颜色"></label></span>`
    + `<span class="tool-dock__sep" aria-hidden="true"></span>`
    + (activeTool === "pen" ? `<span class="tool-group">${[1, 2, 3].map((size) => `<button type="button" class="tool-size" data-tool-size="${size}" aria-label="${["细", "中", "粗"][size - 1]}" aria-pressed="${size === toolSize}"><i style="--dot:${2 + size * 2}px"></i></button>`).join("")}</span><span class="tool-dock__sep" aria-hidden="true"></span>` : "")
    + (activeTool === "eraser" ? "" : `<button type="button" class="tool-step" data-tool-undo aria-label="撤销一笔" ${lastPageStep(markHistory) >= 0 ? "" : "disabled"}><svg viewBox="0 0 20 20"><path d="M7.5 6.5L4 10l3.5 3.5M4.5 10h7a4 4 0 0 1 0 8"/></svg></button>`
    + `<button type="button" class="tool-step" data-tool-redo aria-label="重做一笔" ${lastPageStep(markFuture) >= 0 ? "" : "disabled"}><svg viewBox="0 0 20 20"><path d="M12.5 6.5L16 10l-3.5 3.5M15.5 10h-7a4 4 0 0 0 0 8"/></svg></button>`);
  updatePenCursor();
  placeToolDock();
  dock.querySelectorAll("[data-tool]").forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.tool === activeTool)));
}

// A small drawing of each pen, standing in the tray, its tip in the current ink.
function penIcon(kind, color) {
  const ink = color || "#2f3330";
  const body = "#f4f2ec";
  const edge = "rgba(0,0,0,0.18)";
  const shapes = {
    fountain: `<rect x="5.5" y="17" width="11" height="27" rx="2.5" fill="${body}" stroke="${edge}" stroke-width="0.6"/><rect x="5.5" y="17" width="11" height="4" fill="${ink}"/><path d="M6.5 17 L11 3 L15.5 17 Z" fill="#c9ccd2" stroke="${edge}" stroke-width="0.5"/><path d="M11 6 V14" stroke="#8b9097" stroke-width="0.7"/><circle cx="11" cy="4.2" r="1.1" fill="${ink}"/>`,
    gel: `<rect x="6.5" y="15" width="9" height="29" rx="2" fill="${body}" stroke="${edge}" stroke-width="0.6"/><rect x="6.5" y="22" width="9" height="5" fill="${ink}" opacity="0.85"/><path d="M7.5 15 L10 7 H12 L14.5 15 Z" fill="#d8dadf" stroke="${edge}" stroke-width="0.5"/><rect x="10.2" y="3.5" width="1.6" height="4" rx="0.8" fill="${ink}"/>`,
    pencil: `<rect x="5.5" y="16" width="11" height="28" fill="${ink}" opacity="0.9"/><path d="M5.5 16 L11 4 L16.5 16 Z" fill="#e9cfa4" stroke="${edge}" stroke-width="0.5"/><path d="M9.2 8 L11 4 L12.8 8 Z" fill="#3a3a3c"/><path d="M9.2 16 V44 M12.8 16 V44" stroke="rgba(255,255,255,0.25)" stroke-width="0.6"/>`,
    brush: `<rect x="7" y="20" width="8" height="24" rx="2" fill="#b98a5a" stroke="${edge}" stroke-width="0.5"/><rect x="6.5" y="14" width="9" height="7" rx="1" fill="#c9ccd2" stroke="${edge}" stroke-width="0.5"/><path d="M7 14 C7 8 9.5 4.5 11 2.5 C12.5 4.5 15 8 15 14 Z" fill="${ink}"/>`,
  };
  return `<svg viewBox="0 0 22 44" aria-hidden="true">${shapes[kind] || shapes.fountain}</svg>`;
}

function clearPageMarks() {
  const entry = currentEntry();
  const key = pageHistoryKey();
  const sides = ["left", "right"].filter((side) =>
    marksFor(entry, side).length && document.querySelector(".paper-page--" + side)?.getClientRects().length);
  if (!sides.length) {
    notify("这一页还没有手写");
    return;
  }
  sides.forEach((side) => setMarksFor(entry, side, []));
  persistState();
  renderMarks();
  notify("已清空本页手写", { label: "撤销", run: () => { if (pageHistoryKey() === key) sides.forEach(() => undoMark()); } });
}

// The cursor over the page shows the nib: a dot of the ink's colour and width (a soft bar for the
// highlighter, a ring for the eraser).
function updatePenCursor() {
  const spread = elements.journalSpread;
  if (!spread) return;
  if (activeTool === "type") {
    spread.style.removeProperty("--pen-cursor");
    return;
  }
  const width = spread.querySelector(":scope > .paper-page")?.clientWidth || 560;
  const color = activeTool === "marker" ? highlightColor : toolColor || "#2f3330";
  const nib = activeTool === "eraser" ? 18 : activeTool === "marker" ? Math.round(MARKER_WIDTH * width) : Math.max(3, Math.round((PEN_SIZES[toolSize] || PEN_SIZES[2]) * width * 1.4));
  const box = Math.max(20, nib + 8);
  const c = box / 2;
  const shape = activeTool === "eraser"
    ? `<circle cx="${c}" cy="${c}" r="${nib / 2}" fill="rgba(255,255,255,0.6)" stroke="#5d645e" stroke-width="1.2"/>`
    : activeTool === "marker"
      ? `<rect x="${c - 2}" y="${c - nib / 2}" width="4" height="${nib}" rx="1" fill="${color}" fill-opacity="0.6" stroke="rgba(0,0,0,0.25)"/>`
      : `<circle cx="${c}" cy="${c}" r="${nib / 2}" fill="${color}" stroke="#fff" stroke-width="1"/>`;
  const svgCursor = `<svg xmlns="http://www.w3.org/2000/svg" width="${box}" height="${box}">${shape}</svg>`;
  spread.style.setProperty("--pen-cursor", `url("data:image/svg+xml,${encodeURIComponent(svgCursor)}") ${c} ${c}, crosshair`);
}

// On a phone the tools share the second row of the bar (between 左页/右页 and the panel buttons);
// on a wider screen they stand in the bar's middle.
let phoneLayout = null;
function placeToolDock() {
  const dock = document.getElementById("toolDock");
  if (!dock) return;
  if (!phoneLayout) {
    phoneLayout = window.matchMedia("(max-width: 720px)");
    phoneLayout.addEventListener?.("change", placeToolDock);
    const ink = dock.querySelector(".tool-dock__ink");
    if (ink && typeof ResizeObserver === "function") {
      let roomFrame;
      new ResizeObserver(() => {
        cancelAnimationFrame(roomFrame);
        roomFrame = requestAnimationFrame(() => {
          const height = ink.offsetHeight;
          elements.body.style.setProperty("--ink-room", height ? (height + 10) + "px" : "0px");
        });
      }).observe(ink);
    }
  }
  if (phoneLayout.matches) {
    const insert = document.querySelector(".document-tools .insert-tools");
    if (insert && dock.nextElementSibling !== insert) insert.before(dock);
  } else {
    const host = document.querySelector(".context-tools");
    if (host && dock.parentElement !== host) host.prepend(dock);
  }
}
function lastPageStep(stack) {
  const key = pageHistoryKey();
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].key === key) return i;
  return -1;
}

function forgetPageSteps(stack) {
  const key = pageHistoryKey();
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].key === key) stack.splice(i, 1);
}

function transferMark(from, to) {
  const index = lastPageStep(from);
  if (index < 0) return;
  const [step] = from.splice(index, 1);
  const entry = currentEntry();
  to.push({ ...step, before: marksFor(entry, step.side) });
  entry.marks = { ...entry.marks, [step.side]: step.before };
  persistState();
  renderMarks();
  renderToolDock();
}

function undoMark() { transferMark(markHistory, markFuture); }
function redoMark() { transferMark(markFuture, markHistory); }

function ensureMarkLayer(page, side) {
  let canvas = page.querySelector(":scope > canvas.mark-layer");
  if (canvas) return canvas;
  canvas = document.createElement("canvas");
  canvas.className = "mark-layer";
  canvas.dataset.side = side;
  canvas.setAttribute("aria-label", "页面书写层");
  page.prepend(canvas);
  canvas.addEventListener("pointerdown", startMark);
  canvas.addEventListener("pointermove", moveMark);
  canvas.addEventListener("pointerup", endMark);
  canvas.addEventListener("pointercancel", endMark);
  canvas.addEventListener("lostpointercapture", endMark);
  if (typeof ResizeObserver === "function") new ResizeObserver(() => requestAnimationFrame(() => renderMarks())).observe(page);
  return canvas;
}

function markPoint(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  const width = rect.width || 1;
  const pressure = event.pointerType === "pen" && event.pressure ? event.pressure : 0.5;
  const unit = (position, limit) => Math.round((clamp(position, 0, limit) / width) * 10000) / 10000;
  return [unit(event.clientX - rect.left, width), unit(event.clientY - rect.top, rect.height), Math.round(pressure * 100) / 100];
}

// Coordinates remain in page-width units. Keep each writing surface's aspect ratio
// so that a shorter viewport can fit the ink uniformly, without rewriting any points.
// Older pages have no aspect metadata: fit their strokes together only if necessary.
const markDepthCache = new WeakMap();
function markDepth(stroke) {
  if (!markDepthCache.has(stroke)) {
    let bottom = 0;
    for (const [, y] of stroke.p) if (Number.isFinite(y)) bottom = Math.max(bottom, y);
    markDepthCache.set(stroke, bottom);
  }
  return markDepthCache.get(stroke);
}

function markFrame(marks, width, visibleHeight, height) {
  const view = visibleHeight / width;
  const full = height / width;
  // Use one transform per writing surface. Multiple lines below the fold must
  // stay apart when a long, scrolled paper is displayed on a shorter sheet.
  const depths = new Map();
  for (const stroke of marks) {
    if (!Array.isArray(stroke?.p)) continue;
    depths.set(stroke.aspect, Math.max(depths.get(stroke.aspect) || 0, markDepth(stroke)));
  }
  return { view, full, depths };
}

function markScale(stroke, frame) {
  const depth = frame.depths.get(stroke.aspect) || 0;
  const aspect = Number.isFinite(stroke.aspect) && stroke.aspect > 0 ? stroke.aspect : depth + 0.015;
  const fit = Math.min(1, frame.view / aspect);
  return depth * fit > frame.full + 0.0001 ? frame.full / (depth + 0.015) : fit;
}

function startMark(event) {
  if (activeTool === "type" || markStroke) return;
  if (elements.stylusOnlyToggle?.checked && event.pointerType === "touch") return;
  event.preventDefault();
  const canvas = event.currentTarget;
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch {
    // The pointer has gone; the stroke still collects what arrives.
  }
  if (activeTool === "eraser") {
    markStroke = { pointer: event.pointerId, erase: true, side: canvas.dataset.side, canvas, removed: 0, before: marksFor(currentEntry(), canvas.dataset.side) };
    eraseAt(event, canvas);
    return;
  }
  const page = canvas.parentElement;
  const aspect = page.clientHeight / Math.max(1, page.clientWidth);
  markStroke = { pointer: event.pointerId, aspect, side: canvas.dataset.side, canvas, t: activeTool, b: activeTool === "pen" ? penKind : undefined, c: activeTool === "marker" ? highlightColor : toolColor, s: toolSize, p: [markPoint(event, canvas)] };
}

function eraseAt(event, canvas) {
  const entry = currentEntry();
  const side = canvas.dataset.side;
  const [x, y] = markPoint(event, canvas);
  const reach = 0.018;
  const list = marksFor(entry, side);
  const page = canvas.parentElement;
  const frame = markFrame(list, page.clientWidth, page.clientHeight, canvas.clientHeight);
  const kept = list.filter((stroke) => {
    const scale = markScale(stroke, frame);
    return !stroke.p.some(([px, py]) => Math.hypot(0.5 + (px - 0.5) * scale - x, py * scale - y) < reach);
  });
  if (kept.length !== list.length) {
    entry.marks = { ...entry.marks, [side]: kept };
    markStroke.removed += list.length - kept.length;
    renderMarks();
  }
}

function moveMark(event) {
  if (!markStroke || event.pointerId !== markStroke.pointer) return;
  if (markStroke.erase) {
    eraseAt(event, event.currentTarget);
    return;
  }
  const events = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [event];
  (events.length ? events : [event]).forEach((sample) => markStroke.p.push(markPoint(sample, event.currentTarget)));
  renderMarks(markStroke);
}

function endMark(event) {
  if (!markStroke || event.pointerId !== markStroke.pointer) return;
  const entry = currentEntry();
  if (markStroke.erase) {
    if (markStroke.removed) {
      markHistory.push({ key: pageHistoryKey(), side: markStroke.side, before: markStroke.before });
      if (markHistory.length > 80) markHistory.shift();
      forgetPageSteps(markFuture);
      persistState();
    }
  } else {
    const { side, canvas, pointer, ...stroke } = markStroke;
    setMarksFor(entry, side, [...marksFor(entry, side), stroke]);
    persistState();
  }
  markStroke = null;
  renderMarks();
  renderToolDock();
}

function drawMark(ctx, stroke, width) {
  if (!Array.isArray(stroke?.p) || !stroke.p.length) return;
  const points = stroke.p.map(([x, y, pressure = 0.5]) => [x * width, y * width, pressure]);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.c;
  ctx.fillStyle = stroke.c;
  if (stroke.t === "marker") {
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = 0.42;
    ctx.lineCap = "butt";
    ctx.lineWidth = MARKER_WIDTH * width;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    points.slice(1).forEach(([x, y]) => ctx.lineTo(x, y));
    ctx.stroke();
    ctx.restore();
    return;
  }
  const base = (PEN_SIZES[stroke.s] || PEN_SIZES[2]) * width;
  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0][0], points[0][1], Math.max(0.8, base / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }
  // Each kind is one smooth outline filled at once (no beads where segments meet), its width
  // following pressure in its own way.
  const kind = stroke.b || "fountain";
  if (points.length > 1) {
    const smooth = smoothPoints(points);
    const widthAt = (i, n) => {
      const pressure = smooth[i][2];
      const ends = Math.min(1, (i + 1) / 5, (n - i) / 5 + 0.25);
      if (kind === "gel") return Math.max(0.9, base * 1.05);
      if (kind === "brush") return Math.max(0.6, base * (0.3 + 2.2 * pressure) * (0.3 + 0.7 * ends));
      if (kind === "pencil") return Math.max(0.7, base * 0.75);
      return Math.max(0.8, base * (0.55 + 0.9 * pressure) * (0.55 + 0.45 * ends));
    };
    ctx.globalAlpha = kind === "pencil" ? 0.78 : 1;
    fillStrokeOutline(ctx, smooth, widthAt);
    if (kind === "pencil") {
      ctx.globalAlpha = 0.22;
      fillStrokeOutline(ctx, smooth.map(([x, y, p]) => [x + 0.5, y + 0.4, p]), (i, n) => widthAt(i, n) * 0.8);
    }
    ctx.restore();
    return;
  }
  const segment = (x0, y0, x1, y1, prev, lineWidth, offset = 0) => {
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.moveTo((prev[0] + x0) / 2 + offset, (prev[1] + y0) / 2 + offset);
    ctx.quadraticCurveTo(x0 + offset, y0 + offset, (x0 + x1) / 2 + offset, (y0 + y1) / 2 + offset);
    ctx.stroke();
  };
  if (kind === "pencil") ctx.globalAlpha = 0.72;
  for (let i = 1; i < points.length; i += 1) {
    const [x0, y0, p0] = points[i - 1];
    const [x1, y1, p1] = points[i];
    const pressure = (p0 + p1) / 2;
    const ease = Math.min(1, i / 4, (points.length - i) / 4 + 0.35);
    const prev = points[i - 2] || points[i - 1];
    if (kind === "gel") segment(x0, y0, x1, y1, prev, Math.max(0.8, base * 1.05));
    else if (kind === "brush") segment(x0, y0, x1, y1, prev, Math.max(0.6, base * (0.3 + 2.2 * pressure) * (0.35 + 0.65 * ease)));
    else if (kind === "pencil") {
      // Graphite: a fine core and two fainter passes beside it.
      segment(x0, y0, x1, y1, prev, Math.max(0.6, base * 0.7));
      ctx.globalAlpha = 0.28;
      segment(x0, y0, x1, y1, prev, Math.max(0.5, base * 0.5), 0.45);
      segment(x0, y0, x1, y1, prev, Math.max(0.5, base * 0.5), -0.4);
      ctx.globalAlpha = 0.72;
    } else segment(x0, y0, x1, y1, prev, Math.max(0.7, base * (0.55 + 0.9 * pressure) * (0.6 + 0.4 * ease)));
  }
  ctx.restore();
}

// Averages each point with its neighbours (twice), so a hand's tremor and the sensor's jitter do not
// show as a wobble at the edge of the ink.
function smoothPoints(points) {
  let pts = points;
  for (let pass = 0; pass < 2; pass += 1) {
    pts = pts.map((point, i) => {
      if (i === 0 || i === pts.length - 1) return point;
      const [ax, ay, ap] = pts[i - 1];
      const [bx, by, bp] = pts[i + 1];
      return [(ax + point[0] * 2 + bx) / 4, (ay + point[1] * 2 + by) / 4, (ap + point[2] * 2 + bp) / 4];
    });
  }
  return pts;
}

function fillStrokeOutline(ctx, pts, widthAt) {
  const n = pts.length;
  const left = [];
  const right = [];
  for (let i = 0; i < n; i += 1) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    const length = Math.hypot(dx, dy) || 1;
    dx /= length;
    dy /= length;
    const half = widthAt(i, n) / 2;
    left.push([pts[i][0] - dy * half, pts[i][1] + dx * half]);
    right.push([pts[i][0] + dy * half, pts[i][1] - dx * half]);
  }
  const outline = [...left, ...right.reverse()];
  ctx.beginPath();
  ctx.moveTo(outline[0][0], outline[0][1]);
  for (let i = 1; i < outline.length - 1; i += 1) {
    const mid = [(outline[i][0] + outline[i + 1][0]) / 2, (outline[i][1] + outline[i + 1][1]) / 2];
    ctx.quadraticCurveTo(outline[i][0], outline[i][1], mid[0], mid[1]);
  }
  ctx.closePath();
  ctx.fill();
  // Round ends, as a pen leaves them.
  [[pts[0], widthAt(0, n)], [pts[n - 1], widthAt(n - 1, n)]].forEach(([p, w]) => {
    ctx.beginPath();
    ctx.arc(p[0], p[1], w / 2, 0, Math.PI * 2);
    ctx.fill();
  });
}

function renderMarks(live = null) {
  const spread = elements.journalSpread;
  if (!spread) return;
  const entry = currentEntry();
  [["left", ".paper-page--left"], ["right", ".paper-page--right"]].forEach(([side, selector]) => {
    const page = spread.querySelector(`:scope > ${selector}`);
    if (!page) return;
    // Observe both pages even in portrait: switching sides can reveal a previously
    // hidden leaf without resizing the one that was visible.
    const canvas = ensureMarkLayer(page, side);
    if (!page.getClientRects().length || !page.clientWidth || !page.clientHeight) return;
    const width = page.clientWidth;
    canvas.style.height = "0px";
    const height = Math.max(page.clientHeight, page.scrollHeight);
    canvas.style.height = `${height}px`;
    const ratio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const marks = marksFor(entry, side);
    page.classList.toggle("has-marks", marks.length > 0 || Boolean(live?.p && live.side === side));
    const frame = markFrame(marks, width, page.clientHeight, height);
    marks.forEach((stroke) => {
      if (!Array.isArray(stroke?.p) || !stroke.p.length) return;
      const scale = markScale(stroke, frame);
      ctx.save();
      ctx.translate(width * (1 - scale) / 2, 0);
      drawMark(ctx, stroke, width * scale);
      ctx.restore();
    });
    if (live?.p && live.side === side) drawMark(ctx, live, width);
  });
}

// ---- Motion ----
// A segmented control's selection is a pill that slides to the chosen segment (as on Apple's),
// rather than one segment lighting up as another goes dark.
function bindSegmentPills() {
  const hosts = [".calendar-scale-nav", ".mobile-page-switcher", ".sticker-category-tabs", "#toolDock .tool-dock__tools"];
  const place = (host) => {
    const pill = host.querySelector(":scope > .seg-pill");
    const active = host.querySelector(':scope > button[aria-pressed="true"], :scope > button.is-active');
    if (!pill || !active || !active.offsetWidth) {
      if (pill) pill.style.opacity = "0";
      return;
    }
    pill.style.opacity = "1";
    pill.style.width = `${active.offsetWidth}px`;
    pill.style.height = `${active.offsetHeight}px`;
    pill.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
  };
  const attach = (host) => {
    if (!host || host.dataset.pill) return;
    host.dataset.pill = "on";
    host.classList.add("seg-host");
    const pill = document.createElement("span");
    pill.className = "seg-pill";
    pill.setAttribute("aria-hidden", "true");
    host.prepend(pill);
    new MutationObserver(() => requestAnimationFrame(() => place(host))).observe(host, { subtree: true, attributes: true, attributeFilter: ["aria-pressed", "class", "hidden"] });
    if (typeof ResizeObserver === "function") new ResizeObserver(() => place(host)).observe(host);
    // The first placement is instant; later moves slide.
    place(host);
    requestAnimationFrame(() => host.classList.add("is-pill-ready"));
  };
  const scan = () => hosts.forEach((selector) => document.querySelectorAll(selector).forEach(attach));
  scan();
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
}

// The closed cover catches the light where the pointer is, as leather or cloth does under a lamp.
function bindCoverSheen() {
  const cover = document.getElementById("openCoverButton");
  if (!cover || !window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
  const sheen = document.createElement("span");
  sheen.className = "closed-cover__sheen";
  sheen.setAttribute("aria-hidden", "true");
  cover.append(sheen);
  cover.addEventListener("pointermove", (event) => {
    const rect = cover.getBoundingClientRect();
    cover.style.setProperty("--sheen-x", `${((event.clientX - rect.left) / rect.width) * 100}%`);
    cover.style.setProperty("--sheen-y", `${((event.clientY - rect.top) / rect.height) * 100}%`);
    cover.classList.add("is-lit");
  });
  cover.addEventListener("pointerleave", () => cover.classList.remove("is-lit"));
}

// More of the notebook's own motion, each tied to something real: the closed cover tilts towards
// the hand like a book picked up to the light; a ticked task gives a small burst of ink; a bookmark
// drops into place; the page count and the save mark change with a little roll; a series card leans
// to the pointer. None of it runs for someone who asked their system for less motion.
function bindDelight() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const fine = window.matchMedia("(hover: hover)").matches;
  const cover = document.getElementById("openCoverButton");
  if (cover && fine) {
    cover.addEventListener("pointermove", (event) => {
      if (elements.body.dataset.book !== "closed") return;
      const rect = cover.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      const angle = Math.min(1, Math.hypot(x, y) * 2) * 3;
      cover.style.rotate = `${(-y).toFixed(3)} ${x.toFixed(3)} 0 ${angle.toFixed(2)}deg`;
      cover.style.setProperty("--lift", `${(-x * 18).toFixed(1)}px ${(26 - y * 12).toFixed(1)}px`);
    });
    cover.addEventListener("pointerleave", () => {
      cover.style.rotate = "";
      cover.style.removeProperty("--lift");
    });
  }
  // Ticking a task off: eight drops of ink fly from the box and fade.
  document.addEventListener("change", (event) => {
    const box = event.target;
    if (!(box instanceof HTMLInputElement) || box.type !== "checkbox" || !box.checked || !box.closest("#journalSpread")) return;
    const rect = box.getBoundingClientRect();
    const burst = document.createElement("span");
    burst.className = "ink-burst";
    burst.style.left = `${rect.left + rect.width / 2}px`;
    burst.style.top = `${rect.top + rect.height / 2}px`;
    for (let i = 0; i < 8; i += 1) {
      const dot = document.createElement("i");
      dot.style.setProperty("--a", `${i * 45 + Math.random() * 20}deg`);
      dot.style.setProperty("--d", `${14 + Math.random() * 10}px`);
      burst.append(dot);
    }
    document.body.append(burst);
    window.setTimeout(() => burst.remove(), 700);
  });
  const replay = (element, className) => {
    if (!element) return;
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
    element.addEventListener("animationend", () => element.classList.remove(className), { once: true });
  };
  document.getElementById("bookmarkPageButton")?.addEventListener("click", (event) => {
    const button = event.currentTarget;
    requestAnimationFrame(() => { if (button.getAttribute("aria-pressed") === "true") replay(button, "is-dropping"); });
  });
  const watchText = (element, className) => {
    if (!element) return;
    let last = element.textContent;
    new MutationObserver(() => {
      if (element.textContent === last) return;
      last = element.textContent;
      replay(element, className);
    }).observe(element, { childList: true, characterData: true, subtree: true });
  };
  watchText(document.getElementById("spreadPosition"), "is-rolling");
  watchText(document.querySelector("#saveDetails > summary"), "is-rolling");
  if (fine) {
    document.addEventListener("pointermove", (event) => {
      const card = event.target.closest?.(".pack-card");
      document.querySelectorAll(".pack-card.is-leaning").forEach((other) => { if (other !== card) { other.classList.remove("is-leaning"); other.style.rotate = ""; } });
      if (!card) return;
      const rect = card.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      card.classList.add("is-leaning");
      card.style.rotate = `${(-y).toFixed(3)} ${x.toFixed(3)} 0 ${(Math.hypot(x, y) * 2.5).toFixed(2)}deg`;
      card.style.setProperty("--shine-x", `${((x + 0.5) * 100).toFixed(1)}%`);
      card.style.setProperty("--shine-y", `${((y + 0.5) * 100).toFixed(1)}%`);
    }, { passive: true });
  }
}

function swayRibbon() {
  const marker = elements.journalSpread?.querySelector(":scope > .ribbon-marker");
  if (!marker || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  marker.classList.remove("is-swaying");
  void marker.offsetWidth;
  marker.classList.add("is-swaying");
  marker.addEventListener("animationend", () => marker.classList.remove("is-swaying"), { once: true });
  // As the new page lands, its title is written in.
  window.setTimeout(() => {
    const spread = elements.journalSpread;
    spread.classList.remove("is-inked");
    void spread.offsetWidth;
    spread.classList.add("is-inked");
    window.setTimeout(() => spread.classList.remove("is-inked"), 900);
  }, Math.max(200, turnDurationNow() - 120));
}

// A page shown without a leaf turning (a switch between day, week and month) settles in instead.
function settleSpread() {
  const spread = elements.journalSpread;
  if (!spread || pageTurnInProgress || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  spread.classList.remove("is-arriving");
  void spread.offsetWidth;
  spread.classList.add("is-arriving");
  window.setTimeout(() => spread.classList.remove("is-arriving"), 560);
}

// The rules are printed from the top of the page every --line; whatever stands above the editor
// (title, tags, the day's prompt), its first line of writing is moved down onto the next rule.
function snapEditorToRules() {
  const editor = elements.journalEditor || document.getElementById("journalEditor");
  const page = editor?.closest(".paper-page");
  if (!editor || !page || !editor.getClientRects().length) return;
  const line = parseFloat(getComputedStyle(elements.journalSpread).getPropertyValue("--line")) || 28;
  // An older rule holds the editor's margin at 0 with !important, so the nudge is set the same way.
  editor.style.setProperty("margin-top", "0px", "important");
  const offset = (editor.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop) % line;
  const nudge = Math.round((line - offset) % line);
  if (nudge) editor.style.setProperty("margin-top", `${nudge}px`, "important");
}

// A disposable stationery sample. Its choices and coordinates never enter the journal.
function newSample() {
  return {
    washi: "washi-sakura", ticket: "ticket-train", flora: "flora-bouquet",
    style: "claret", charm: "leaf", rings: "", place: "", positions: {},
  };
}

function samplePaper(sample, interactive) {
  const paper = $("#samplePaper").content.firstElementChild.cloneNode(true);
  const api = packApi();
  const values = { date: "2026.12.12", from: "杭州", to: "苏州", place: sample.place || "苏州" };
  if (sample.rings) {
    const url = cachedSvgUrl(`sample-rings|${sample.rings}`, () => api.rings(310, false, sample.rings));
    paper.querySelector(".sample-rings").append(svgImage(url, 38, 310));
  }
  paper.querySelector(".sample-ribbon").append(ribbonImage(sample.style, sample.charm, 136));
  const add = (slot, type) => {
    const part = paper.querySelector(".sample-" + slot);
    const item = packItem(type);
    part.append(packImage(type, values, item.w, item.h, { lazy: !interactive }));
    if (!interactive) return;
    part.dataset.slot = slot;
    part.tabIndex = 0;
    part.setAttribute("role", "group");
    part.setAttribute("aria-label", item.label + "，可拖动或用方向键移动");
    const position = sample.positions[slot];
    if (position) {
      part.style.left = position.x + "%";
      part.style.top = position.y + "%";
    }
  };
  add("washi", sample.washi);
  add("flora", sample.flora);
  add("postmark", "ticket-postmark");
  if (sample.ticket !== "ticket-postmark") add("ticket", sample.ticket);
  paper.classList.toggle("is-postmark", sample.ticket === "ticket-postmark");
  return paper;
}

function packOffer(id) {
  const api = packApi();
  const pack = packInfo(id);
  const remaining = api.list.filter(item => !isPackUnlocked(item.id));
  const owned = id === "all" ? !remaining.length : isPackUnlocked(id);
  let detail = owned ? "已拥有" : pack.price;
  if (id === "all" && remaining.length && remaining.length < api.list.length) {
    const sum = remaining.reduce((total, item) => total + Number(item.price.slice(1)), 0);
    detail += ` · 已有 ${api.list.length - remaining.length} 套，余下单买共 ¥${sum}`;
  }
  const url = PACK_SHOP_URLS[id];
  const available = !owned && url && /^https:\/\/(?:www\.)?(?:afdian\.com|ifdian\.net)\/(?!a\/)[^?#]+/i.test(url);
  return { detail, href: available ? url : "", complete: !remaining.length, owned };
}

const SAMPLE_LABELS = { washi: "胶带", ribbon: "书签", ticket: "票据", flora: "花草" };
let trial = null;
let redeemTimer = null;

function showSamplePage() {
  $("#packDialogPreview").replaceChildren(samplePaper(trial.sample, true));
}

function sampleOptions(id) {
  const api = packApi();
  if (id === "ribbon") {
    return [["style", api.ribbonStyles], ["charm", api.ribbonCharms], ["rings", api.ringFinishes]]
      .flatMap(([key, items]) => Object.entries(items).filter(([, item]) => !item.free)
        .map(([value, item]) => ({ key, value, label: item.name })));
  }
  return Object.entries(api.items).filter(([, item]) => item.pack === id)
    .map(([value, item]) => ({ key: id, value, label: item.label }));
}

function renderTrial() {
  const { id, category, sample } = trial;
  const api = packApi();
  const pack = packInfo(id);
  const offer = packOffer(id);
  $("#packDialogTitle").textContent = pack.name;
  showSamplePage();
  const tabs = $("#sampleTabs");
  tabs.hidden = id !== "all";
  tabs.replaceChildren();
  if (id === "all") {
    for (const [key, label] of Object.entries(SAMPLE_LABELS)) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.textContent = label;
      tab.setAttribute("aria-pressed", String(key === category));
      tab.addEventListener("click", () => {
        trial.category = key;
        renderTrial();
        tabs.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      });
      tabs.append(tab);
    }
  }
  const choices = $("#sampleChoices");
  choices.dataset.category = category;
  choices.replaceChildren();
  for (const { key, value, label } of sampleOptions(category)) {
    const option = document.createElement("button");
    option.type = "button";
    option.title = label;
    option.dataset.key = key;
    option.setAttribute("aria-label", label);
    option.setAttribute("aria-pressed", String(sample[key] === value));
    if (key === "rings") {
      const swatch = document.createElement("span");
      swatch.className = "ring-swatch";
      for (const tone of ["light", "mid", "dark"]) swatch.style.setProperty("--ring-" + tone, api.ringFinishes[value][tone]);
      option.append(swatch);
    } else if (key === "style" || key === "charm") {
      option.append(key === "style" ? ribbonImage(value, "cut", 40) : ribbonImage("oat", value, 30));
    } else {
      const item = api.items[value];
      option.append(packImage(value, { date: "2026.12.12" }, item.w, item.h, { lazy: true, priority: true }));
    }
    option.addEventListener("click", () => {
      if (key === "rings" && sample[key] === value) sample[key] = "";
      else sample[key] = value;
      delete sample.positions[key];
      for (const other of choices.querySelectorAll(`[data-key="${key}"]`)) {
        other.setAttribute("aria-pressed", String(option === other && sample[key] === value));
      }
      showSamplePage();
    });
    choices.append(option);
  }
  $("#samplePlace").hidden = category !== "ticket";
  $("#samplePlace input").value = sample.place;
  const buy = $("#packDialogBuy");
  buy.hidden = !offer.href;
  if (offer.href) {
    buy.href = offer.href;
    buy.textContent = `在爱发电购买 · ${pack.price}`;
  } else buy.removeAttribute("href");
  const status = !offer.href && !offer.owned ? " · 暂未开售" : "";
  const contents = { washi: "八卷和纸胶带", ticket: "九款票据与邮戳", flora: "十二款花草与纸品", ribbon: "丝带、坠饰和活页环" };
  $("#packDialogBlurb").textContent = (contents[id] ? contents[id] + " · " : "") + offer.detail + status;
  const bundle = $("#packDialogBundle");
  bundle.hidden = id === "all" || offer.complete;
  bundle.textContent = `看四套合集 · ${api.bundle.price} ›`;
}

function openPackDialog(id, selected) {
  const dialog = $("#packDialog");
  if (!dialog || !packApi() || typeof dialog.showModal !== "function") return;
  clearTimeout(redeemTimer);
  const redeem = id === "redeem";
  dialog.dataset.pack = id;
  $("#sampleBook").hidden = redeem;
  $("#redeemSection").open = redeem;
  $("#packCodeInput").value = "";
  $("#packDialogMessage").textContent = "";
  $("#packRedeemButton").disabled = false;
  trial = { id, category: id === "all" ? "washi" : id, sample: newSample() };
  if (redeem) {
    $("#packDialogTitle").textContent = "兑换精选系列";
    $("#packDialogBuy").hidden = true;
    $("#packDialogBuy").removeAttribute("href");
  } else {
    const choice = selected && sampleOptions(id).find(item => item.value === selected || item.label === selected);
    if (choice) trial.sample[choice.key] = choice.value;
    renderTrial();
  }
  dialog.showModal();
  dialog.scrollTop = 0;
  if (redeem) $("#packCodeInput").focus();
}

function bindSampleBook(dialog) {
  const page = $("#packDialogPreview");
  const move = (part, x, y) => {
    const paper = part.parentElement;
    const w = paper.clientWidth, h = paper.clientHeight;
    const pos = {
      x: 100 * clamp(x, 0, w - part.offsetWidth) / w,
      y: 100 * clamp(y, 0, h - part.offsetHeight) / h,
    };
    trial.sample.positions[part.dataset.slot] = pos;
    part.style.left = pos.x + "%";
    part.style.top = pos.y + "%";
  };
  let drag = null;
  page.addEventListener("pointerdown", event => {
    const part = event.target.closest("[data-slot]");
    if (!part || !event.isPrimary || event.button !== 0) return;
    part.setPointerCapture(event.pointerId);
    drag = { part, dx: event.clientX - part.offsetLeft, dy: event.clientY - part.offsetTop };
  });
  page.addEventListener("pointermove", event => {
    if (drag?.part.hasPointerCapture(event.pointerId)) move(drag.part, event.clientX - drag.dx, event.clientY - drag.dy);
  });
  page.addEventListener("lostpointercapture", () => { drag = null; });
  page.addEventListener("keydown", event => {
    const part = event.target.closest("[data-slot]");
    if (!part || !event.key.startsWith("Arrow")) return;
    event.preventDefault();
    const dx = { ArrowLeft: -5, ArrowRight: 5 }[event.key] || 0;
    const dy = { ArrowUp: -5, ArrowDown: 5 }[event.key] || 0;
    move(part, part.offsetLeft + dx, part.offsetTop + dy);
  });
  $("#sampleReset").addEventListener("click", () => {
    trial.sample = newSample();
    renderTrial();
  });
  $("#samplePlace input").addEventListener("input", event => {
    trial.sample.place = event.target.value.trim();
    showSamplePage();
  });
  $("#samplePlace input").addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.isComposing) { event.preventDefault(); event.target.blur(); }
  });
  $("#packDialogBundle").addEventListener("click", () => {
    if ($("#packRedeemButton").disabled) return;
    trial.id = "all";
    dialog.dataset.pack = "all";
    renderTrial();
    dialog.scrollTop = 0;
    $("#sampleTabs [aria-pressed=true]").focus({ preventScroll: true });
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    clearTimeout(redeemTimer);
    trial = null;
    page.replaceChildren();
    $("#samplePlace input").value = "";
    $("#packCodeInput").value = "";
  });
}

async function submitPackCode() {
  const input = $("#packCodeInput");
  const button = $("#packRedeemButton");
  const message = $("#packDialogMessage");
  if (button.disabled) return;
  if (!input.value.trim()) {
    message.textContent = "先把兑换码粘贴进来";
    message.dataset.tone = "error";
    input.focus();
    return;
  }
  const session = trial;
  button.disabled = true;
  message.textContent = "正在核对…";
  message.dataset.tone = "";
  const result = await redeemPackCode(input.value);
  if (session !== trial) return;
  button.disabled = result.ok;
  message.dataset.tone = result.ok ? "ok" : "error";
  message.textContent = result.ok ? `已解锁「${packInfo(result.pack).name}」` : result.message;
  if (result.ok) {
    $("#packDialogBuy").hidden = true;
    $("#packDialogBundle").hidden = true;
    redeemTimer = setTimeout(() => {
      if (session !== trial || !$("#packDialog").open) return;
      $("#packDialog").close();
      const card = result.pack === "all" ? $(".pack-album") : $(".pack-card--" + result.pack);
      card?.scrollIntoView({ block: "nearest" });
      (card?.querySelector("button") || card)?.focus({ preventScroll: true });
    }, 800);
  }
}

let editingSticker = null;

function openStickerEditor(id) {
  const dialog = document.getElementById("stickerEditDialog");
  const sticker = currentEntry().stickers.find((candidate) => candidate.id === id);
  const item = packItem(sticker?.type);
  if (!dialog || !item?.fields.length || typeof dialog.showModal !== "function") return;
  const api = packApi();
  editingSticker = { id, type: sticker.type, values: { ...api.valuesFor(sticker.type, sticker.fields || {}) } };
  document.getElementById("stickerEditTitle").textContent = item.label;
  const fields = document.getElementById("stickerEditFields");
  fields.replaceChildren(...item.fields.map((field) => {
    const label = document.createElement("label");
    label.className = "sticker-editor__field";
    const caption = document.createElement("span");
    caption.textContent = field.label;
    const input = document.createElement("input");
    input.type = "text";
    input.name = field.key;
    input.value = editingSticker.values[field.key] || "";
    input.placeholder = field.key === "date" ? packDateLabel(state.selectedDate) : field.value;
    input.maxLength = field.max * 2;
    input.autocomplete = "off";
    input.addEventListener("input", () => {
      editingSticker.values[field.key] = input.value;
      drawStickerEditPreview();
    });
    label.append(caption, input);
    return label;
  }));
  drawStickerEditPreview();
  dialog.showModal();
}

function drawStickerEditPreview() {
  const item = packItem(editingSticker?.type);
  if (!item) return;
  const scale = Math.min(2, 300 / item.w, 200 / item.h);
  document.getElementById("stickerEditPreview").replaceChildren(packImage(editingSticker.type, editingSticker.values, Math.round(item.w * scale), Math.round(item.h * scale)));
}

function resetStickerEditor() {
  const item = packItem(editingSticker?.type);
  if (!item) return;
  item.fields.forEach((field) => {
    const value = field.key === "date" ? packDateLabel(state.selectedDate) : field.value;
    editingSticker.values[field.key] = value;
    const input = document.querySelector(`#stickerEditFields input[name="${field.key}"]`);
    if (input) input.value = value;
  });
  drawStickerEditPreview();
}

function closeStickerEditor(save) {
  const editing = editingSticker;
  editingSticker = null;
  if (!save || !editing) return;
  const sticker = currentEntry().stickers.find((candidate) => candidate.id === editing.id);
  if (!sticker) return;
  sticker.fields = Object.fromEntries(Object.entries(editing.values).map(([key, value]) => [key, String(value || "").trim()]).filter(([, value]) => value));
  renderStickers();
  persistState();
  notify("贴纸上的字已更新");
}

function bindPackEvents() {
  const packDialog = document.getElementById("packDialog");
  const editDialog = document.getElementById("stickerEditDialog");
  bindSampleBook(packDialog);
  document.getElementById("packRedeemButton")?.addEventListener("click", submitPackCode);
  document.getElementById("packCodeInput")?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    submitPackCode();
  });
  document.getElementById("stickerEditReset")?.addEventListener("click", resetStickerEditor);
  editDialog?.addEventListener("close", () => closeStickerEditor(editDialog.returnValue === "save"));
  // A tap on the dimmed backdrop closes either dialog, as on a phone sheet.
  [packDialog, editDialog].forEach((dialog) => dialog?.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close("cancel");
  }));
  if (typeof ResizeObserver === "function" && elements.journalSpread) {
    new ResizeObserver(() => renderRibbon()).observe(elements.journalSpread);
    // Anything above the editor that grows or shrinks (tags added, the prompt answered) re-snaps it.
    const watchAbove = new ResizeObserver(() => requestAnimationFrame(snapEditorToRules));
    const editor = document.getElementById("journalEditor");
    const page = editor?.closest(".paper-page");
    if (page) [...page.children].forEach((child) => { if (!child.contains(editor)) watchAbove.observe(child); });
    watchAbove.observe(elements.journalSpread);
  }
  document.addEventListener("click", (event) => {
    if (event.target.closest?.("[data-calendar-scale]")) requestAnimationFrame(settleSpread);
  });
}

function deleteCurrentPage() {
  const key = state.selectedDate;
  const entry = state.entries[key];
  if (!entry) {
    notify("当前页还没有需要删除的内容");
    return;
  }
  normalizeEntry(entry, key);
  const index = entry.activePageGroup || 0;
  const hasMultipleGroups = entry.pageGroups.length > 1;
  if (!hasMultipleGroups && !hasUserContent(entry, key)) {
    notify("当前页还没有需要删除的内容");
    return;
  }
  // No confirmation dialog: the page goes to 最近删除 and the toast offers 撤销, as in Apple's apps.
  syncEntryFromForm();
  syncPageGroup(entry, key);
  pruneTrash();
  const deletedAt = new Date().toISOString();
  const trashId = crypto.randomUUID();
  state.trash.unshift(hasMultipleGroups
    ? { id: trashId, deletedAt, date: key, kind: "group", group: clonePageValue(entry.pageGroups[index]) }
    : { id: trashId, deletedAt, date: key, kind: "entry", entry: clonePageValue(entry) });
  if (hasMultipleGroups) {
    entry.pageGroups.splice(index, 1);
    entry.activePageGroup = Math.min(index, entry.pageGroups.length - 1);
    applyPageGroup(entry, entry.pageGroups[entry.activePageGroup], key);
  } else {
    delete state.entries[key];
  }
  [...inkRedoByDate.keys()].forEach((historyKey) => {
    if (historyKey.startsWith(`${key}:`)) inkRedoByDate.delete(historyKey);
  });
  selectedStickerId = null;
  dirtyEntryKeys.add(key);
  loadEntryIntoForm();
  flushState();
  renderTrash();
  notify(hasMultipleGroups ? "已删除这两页" : "已删除这一天的记录", { label: "撤销", run: () => undoDelete(trashId, index) });
}

// Puts a just-deleted page back exactly where it was; anything else goes through 最近删除.
function undoDelete(trashId, index) {
  const item = state.trash.find((candidate) => candidate.id === trashId);
  settlePageTurn();
  if (!item) return;
  const entry = state.entries[item.date];
  if (item.kind !== "group" || !entry) {
    restoreTrashItem(trashId);
    return;
  }
  syncEntryFromForm();
  normalizeEntry(entry, item.date);
  syncPageGroup(entry, item.date);
  const position = Math.min(index, entry.pageGroups.length);
  entry.pageGroups.splice(position, 0, clonePageValue(item.group));
  entry.activePageGroup = position;
  applyPageGroup(entry, entry.pageGroups[position], item.date);
  state.trash = state.trash.filter((candidate) => candidate.id !== trashId);
  if (item.date === state.selectedDate) loadEntryIntoForm();
  else selectDate(item.date);
  flushState();
  renderTrash();
  notify("已撤销删除");
}

const TRASH_RETENTION_DAYS = 30;

function pruneTrash() {
  const cutoff = Date.now() - TRASH_RETENTION_DAYS * 86_400_000;
  state.trash = (Array.isArray(state.trash) ? state.trash : []).filter((item) => item && Date.parse(item.deletedAt) > cutoff);
}

function trashedGroups(item) {
  if (item.kind === "group") return item.group ? [item.group] : [];
  const entry = clonePageValue(item.entry);
  if (!entry) return [];
  normalizeEntry(entry, item.date);
  return entry.pageGroups;
}

function renderTrash() {
  if (!elements.trashList) return;
  pruneTrash();
  elements.trashMeta.textContent = state.trash.length ? `${state.trash.length} 页` : "空";
  elements.trashList.replaceChildren();
  if (!state.trash.length) {
    const empty = document.createElement("span");
    empty.className = "trash-empty";
    empty.textContent = "没有最近删除的内页";
    elements.trashList.append(empty);
    return;
  }
  state.trash.forEach((item) => {
    const group = trashedGroups(item)[0] || {};
    const text = plainTextFromHtml(group.html || "").trim() || group.text?.trim() || "";
    const daysLeft = Math.max(1, Math.ceil((Date.parse(item.deletedAt) + TRASH_RETENTION_DAYS * 86_400_000 - Date.now()) / 86_400_000));
    const row = document.createElement("div");
    row.className = "trash-item";
    row.innerHTML = `<div><strong>${escapeHtml(item.date)} · ${escapeHtml(group.title || LAYOUT_LABELS[group.mode] || "内页")}</strong><small>${escapeHtml(text.replace(/\s+/g, " ").slice(0, 40) || "无文字内容")} · 剩 ${daysLeft} 天</small></div><button type="button" data-trash-action="restore">恢复</button><button type="button" data-trash-action="purge">彻底删除</button>`;
    row.querySelector('[data-trash-action="restore"]').addEventListener("click", () => restoreTrashItem(item.id));
    row.querySelector('[data-trash-action="purge"]').addEventListener("click", () => purgeTrashItem(item.id));
    elements.trashList.append(row);
  });
}

function restoreTrashItem(id) {
  const item = state.trash.find((candidate) => candidate.id === id);
  settlePageTurn();
  if (!item) return;
  syncEntryFromForm();
  const key = item.date;
  const groups = trashedGroups(item).map((group) => clonePageValue(group));
  if (!groups.length) return;
  let entry = state.entries[key];
  let target = 0;
  if (!entry) {
    entry = item.kind === "entry" ? clonePageValue(item.entry) : createEntry(key);
    state.entries[key] = entry;
    normalizeEntry(entry, key);
    entry.pageGroups = groups;
  } else {
    normalizeEntry(entry, key);
    const blank = entry.pageGroups.length === 1 && !hasUserContent(entry, key);
    const ids = new Set(blank ? [] : entry.pageGroups.map((group) => group.id));
    groups.forEach((group) => { if (ids.has(group.id)) group.id = crypto.randomUUID(); });
    target = blank ? 0 : entry.pageGroups.length;
    entry.pageGroups = blank ? groups : [...entry.pageGroups, ...groups];
  }
  entry.activePageGroup = target;
  applyPageGroup(entry, entry.pageGroups[target], key);
  state.trash = state.trash.filter((candidate) => candidate.id !== id);
  state.calendarFocusDate = key;
  if (key === state.selectedDate) loadEntryIntoForm();
  else selectDate(key);
  flushState();
  renderTrash();
  notify(`已放回${shortDateLabel(key)}`);
}

function purgeTrashItem(id) {
  if (!confirm("彻底删除这页？之后无法再恢复。")) return;
  state.trash = state.trash.filter((candidate) => candidate.id !== id);
  flushState();
  renderTrash();
  notify("已彻底删除");
}

const BACKUP_REMINDER_DAYS = 30;

// How the app is running decides how safe the stored journal is.
function runtimeContext() {
  const ua = navigator.userAgent;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/.test(ua) && !/Chrome|Chromium|Edg|CriOS|FxiOS/.test(ua);
  const native = Boolean(getNativeHealthBridge()?.isNative);
  return { standalone, isIOS, isSafari, native };
}

function formatMegabytes(bytes) {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

async function renderStorageInfo() {
  const context = runtimeContext();
  if (elements.storageWhere) {
    elements.storageWhere.textContent = context.native ? "手机应用 · 本机"
      : context.standalone ? "已安装的开页 · 本机"
      : context.isSafari ? "Safari 网页 · 本机（7 天不打开可能被清理，建议添加到主屏幕）"
      : "当前浏览器 · 本机";
  }
  if (!elements.storageUsage) return;
  let textChars = 0;
  try {
    textChars = (localStorage.getItem(STORAGE_KEY) || "").length;
  } catch {
    // Storage blocked: shown as unknown below.
  }
  // Photos and handwriting are measured in their own store; the browser's estimate also counts the app's offline cache.
  let media = 0;
  if (mediaStoreAvailable) {
    try {
      await mediaTransaction("readonly", (store) => {
        const request = store.openCursor();
        request.addEventListener("success", () => {
          const cursor = request.result;
          if (!cursor) return;
          media += typeof cursor.value === "string" ? cursor.value.length : JSON.stringify(cursor.value).length;
          cursor.continue();
        });
      });
    } catch {
      media = 0;
    }
  }
  const share = Math.round((textChars / 5_000_000) * 100);
  elements.storageUsage.textContent = `文字 ${formatMegabytes(textChars)}（上限约 5 MB，已用 ${share}%）${media > 50_000 ? ` · 图片与手写 ${formatMegabytes(media)}` : ""}`;
}

// localStorage holds about 5 million characters; warn well before a save could fail.
function warnIfStorageNearlyFull(chars) {
  if (chars < LOCAL_STORAGE_SOFT_LIMIT) return;
  try {
    if (sessionStorage.getItem("openpages.storage-warned")) return;
    sessionStorage.setItem("openpages.storage-warned", "1");
  } catch {
    // sessionStorage blocked: the warning may repeat.
  }
  window.setTimeout(() => notify("文字记录已接近浏览器上限，请先导出一份备份", { label: "导出", run: exportData }), 400);
}

// Safari clears a website's storage after 7 days without a visit; home-screen apps are exempt.
function remindHomeScreenIfNeeded() {
  const context = runtimeContext();
  if (!context.isIOS || !context.isSafari || context.standalone || context.native) return;
  try {
    const last = Number(localStorage.getItem("openpages.hint.homescreen") || 0);
    if (Date.now() - last < 7 * 86_400_000) return;
    localStorage.setItem("openpages.hint.homescreen", String(Date.now()));
  } catch {
    return;
  }
  window.setTimeout(() => {
    notify("Safari 里 7 天不打开，记录可能被系统清理", {
      label: "怎么避免",
      run: () => window.setTimeout(() => notify("点 Safari 的「分享」，选「添加到主屏幕」，从桌面图标打开"), 120),
    });
    elements.actionToast.classList.add("is-hint");
  }, 2400);
}

function renderAbout() {
  if (elements.aboutVersion) elements.aboutVersion.textContent = `v${APP_VERSION}`;
  if (elements.aboutVersionValue) elements.aboutVersionValue.textContent = APP_VERSION;
  if (elements.feedbackLink) {
    elements.feedbackLink.hidden = !FEEDBACK_URL;
    if (FEEDBACK_URL) elements.feedbackLink.href = FEEDBACK_URL;
  }
  [elements.supportLink, elements.sidebarSupportLink].forEach((link) => {
    if (!link) return;
    link.hidden = !SUPPORT_URL;
    if (SUPPORT_URL) link.href = SUPPORT_URL;
  });
}

function renderBackupStatus() {
  if (!elements.lastBackupTime) return;
  const date = new Date(state.lastExportedAt || "");
  elements.lastBackupTime.textContent = Number.isNaN(date.getTime())
    ? "还没有导出过"
    : date.toLocaleDateString("zh-CN", { year: "numeric", month: "long", day: "numeric" });
}

// A gentle once-per-session nudge, only when there is enough written to be worth protecting.
function remindBackupIfDue() {
  const written = Object.entries(state.entries).filter(([key, entry]) => hasMeaningfulContent(entry, key)).length;
  if (written < 7) return;
  const last = Date.parse(state.lastExportedAt || "");
  const days = Number.isNaN(last) ? Infinity : (Date.now() - last) / 86_400_000;
  if (days < BACKUP_REMINDER_DAYS) return;
  try {
    if (sessionStorage.getItem("openpages.backup-reminded")) return;
    sessionStorage.setItem("openpages.backup-reminded", "1");
  } catch {
    // sessionStorage blocked: still show the reminder once for this page load.
  }
  window.setTimeout(() => notify(Number.isFinite(days) ? `已有 ${Math.floor(days)} 天没有导出备份，可在底部保存详情中导出` : `已写下 ${written} 天，建议导出一份备份`), 1600);
}

function backupBook() {
  if (!bookId) return { number: "01", name: "我的手帐" };
  try {
    const books = localBooks();
    const index = books.findIndex(book => book.id === bookId);
    if (index >= 0) return { number: String(index + 2).padStart(2, "0"), name: books[index].name };
  } catch { /* A damaged bookshelf must not prevent an emergency export. */ }
  return { number: "", name: "当前手帐" };
}

function backupLabel(source) {
  if (typeof source?.name !== "string") return "旧备份，未标注本名";
  const number = typeof source.number === "string" && /^\d{2,6}$/.test(source.number) ? `第 ${source.number} 册` : "";
  const name = source.name.replace(/[\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069「」]/g, "").trim().slice(0, 48);
  return `${number}「${name || "未命名手帐"}」`;
}

function backupRange(entries) {
  const keys = Object.keys(entries).sort();
  if (!keys.length) return "无日期";
  return keys.length === 1 ? keys[0] : `${keys[0]} 至 ${keys.at(-1)}`;
}

function backupConfirmation(data) {
  const date = new Date(data.lastExportedAt || "");
  const time = Number.isFinite(date.getTime()) ? date.toLocaleString("zh-CN", { hour12: false }) : "未标注";
  return [
    `备份来自${backupLabel(data.backupSource)}`,
    `导出时间　${time}`,
    `备份范围　${backupRange(data.entries)}`,
    `将替换　${backupLabel(backupBook())}`,
    `本机范围　${backupRange(state.entries)}`,
    "日期范围含空白页。整本恢复会覆盖本册现有内容，其他手帐不变。建议先备份本册。确认恢复？",
  ].join("\n");
}

function exportData() {
  syncEntryFromForm();
  syncAllPageGroups();
  const source = backupBook();
  const now = new Date();
  // Filenames can appear on a lock screen. Keep private names inside the file.
  const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(value => String(value).padStart(2, "0")).join("");
  const filename = `openpages-${source.number ? "第" + source.number + "册" : "本册"}-${toDateKey(now)}-${time}.json`;
  const lastExportedAt = now.toISOString();
  downloadJson({ ...state, lastExportedAt, backupSource: source, exportedFrom: `OpenPages ${APP_VERSION}` }, filename);
  state.lastExportedAt = lastExportedAt;
  persistState();
  renderBackupStatus();
  notify(source.number ? `已导出第 ${source.number} 册完整备份` : "已导出完整备份");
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

function builtInTemplatePack() {
  return Object.entries(modePresets()).map(([id, template]) => ({
    id,
    name: template.title,
    mode: id,
    source: "builtin",
    title: template.title,
    focus: template.focus,
    text: template.text,
    tags: [...template.tags],
    tasks: [...template.tasks],
    fragments: [...template.fragments],
    bullets: (template.bullets || []).map((bullet) => ({ type: bullet.type, text: bullet.text })),
    metrics: { ...template.metrics },
  }));
}

function exportTemplatePack() {
  syncEntryFromForm();
  const custom = (state.customTemplates || []).map((template) => ({
    id: template.id,
    name: template.name,
    mode: template.mode || "daily",
    source: "custom",
    title: template.title || template.name,
    focus: template.focus || "",
    text: template.text || "",
    tags: [...(template.tags || [])],
    tasks: [...(template.tasks || [])],
    fragments: [...(template.fragments || [])],
    bullets: (template.bullets || []).map((bullet) => ({ type: bullet.type || "note", text: bullet.text })),
    metrics: { ...(template.metrics || { energy: 3, stress: 2, sleep: 7 }) },
  }));
  downloadJson(
    {
      openpagesTemplatePack: TEMPLATE_PACK_VERSION,
      appVersion: APP_VERSION,
      name: "OpenPages starter template pack",
      exportedAt: new Date().toISOString(),
      templates: [...builtInTemplatePack(), ...custom],
    },
    "openpages-template-pack.json"
  );
  notify("已导出模板包");
}

function normalizeImportedTemplate(template) {
  const name = String(template.name || template.title || "导入模板").trim().slice(0, 40);
  return {
    id: crypto.randomUUID(),
    name,
    mode: template.mode || "daily",
    title: template.title || name,
    focus: template.focus || "",
    text: template.text || "",
    tags: Array.isArray(template.tags) ? template.tags.map(String).slice(0, 12) : [],
    tasks: Array.isArray(template.tasks) ? template.tasks.map(String).slice(0, 20) : [],
    fragments: Array.isArray(template.fragments) ? template.fragments.map(String).slice(0, 20) : [],
    bullets: Array.isArray(template.bullets)
      ? template.bullets
          .filter((bullet) => bullet && bullet.text)
          .slice(0, 40)
          .map((bullet) => ({ type: bullet.type || "note", text: String(bullet.text) }))
      : [],
    photos: [],
    metrics: template.metrics || { energy: 3, stress: 2, sleep: 7 },
    importedAt: new Date().toISOString(),
  };
}

function importTemplatePack(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.addEventListener("load", () => {
    try {
      const imported = JSON.parse(String(reader.result));
      if (imported?.date && imported.entry) return restoreBackup(imported);
      const templates = Array.isArray(imported) ? imported : imported.templates;
      if (!Array.isArray(templates)) throw new Error("bad template pack");
      state.customTemplates = state.customTemplates || [];
      const normalized = templates.map(normalizeImportedTemplate);
      state.customTemplates = [...normalized, ...state.customTemplates].slice(0, 48);
      renderCustomTemplates();
      persistState();
      notify(`已导入 ${normalized.length} 个模板`);
    } catch {
      notify("这个文件不是开页的模板包，没有导入任何内容");
    } finally {
      elements.templatePackInput.value = "";
    }
  });
  reader.readAsText(file);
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

async function installApp() {
  if (!deferredInstallPrompt) {
    // Only Chromium browsers offer an install prompt; elsewhere, say where the browser's own option is.
    const { standalone, isIOS, isSafari } = runtimeContext();
    const message = standalone ? "开页已经安装在这台设备上"
      : isIOS ? "在 Safari 点「分享」，再选「添加到主屏幕」"
      : isSafari ? "在 Safari 菜单「文件」中选「添加到程序坞」"
      : window.isSecureContext ? "可点地址栏右侧的安装图标；如果没有，说明这个浏览器暂不支持安装"
      : "需要通过 HTTPS 或本机地址打开，浏览器才能安装";
    notify(message);
    return;
  }
  deferredInstallPrompt.prompt();
  const result = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  notify(result.outcome === "accepted" ? "已开始安装 OpenPages" : "已取消安装");
}

function validBackupDate(key) {
  return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) && toDateKey(parseDate(key)) === key;
}

// A date map must never be an array. Its date properties would disappear
// during JSON.stringify, even though a subsequent save appears to succeed.
function validateBackup(data, singleDay) {
  const record = value => value && typeof value === "object" && !Array.isArray(value);
  const check = ok => { if (!ok) throw new Error("Invalid journal format"); };
  check(record(data));
  if (singleDay) check(validBackupDate(data.date) && data.entry?.mode);
  else {
    check(data.version === 1 && isDayMap(data.entries));
    for (const key of ["selectedDate", "calendarFocusDate"]) {
      if (data[key] != null) check(validBackupDate(data[key]));
    }
    if (data.health != null) check(record(data.health) && record(data.health.summaries ?? {}));
    for (const key of ["customTemplates", "trash"]) {
      if (data[key] != null) check(Array.isArray(data[key]) && data[key].every(record));
    }
  }
  const entries = singleDay ? { [data.date]: data.entry } : data.entries;
  for (const [key, entry] of Object.entries(entries)) {
    check(validBackupDate(key) && record(entry) && Array.isArray(entry.pageGroups ?? []));
    for (const page of [entry, ...(entry.pageGroups ?? [])]) {
      check(record(page));
      for (const field of ["mode", "title", "text", "html", "focus"]) {
        if (field in page) check(typeof page[field] === "string");
      }
      for (const field of ["tasks", "stickers", "photos", "bullets", "fragments", "versions"]) {
        if (field in page) check(Array.isArray(page[field]) && page[field].every(record));
      }
      if ("tags" in page) check(Array.isArray(page.tags) && page.tags.every(tag => typeof tag === "string"));
      for (const field of ["week", "drafts", "marks", "modules"]) {
        if (field in page) check(record(page[field]));
      }
    }
    normalizeEntry(entry, key);
  }
}

function renderRestoredBook() {
  applyGlobalSettings();
  loadEntryIntoForm();
  renderPackShelf();
  renderRibbon();
  renderTrash();
  renderBackupStatus();
}

async function restoreBackup(data) {
  const singleDay = data?.date != null && data?.entry != null;
  try {
    validateBackup(data, singleDay);
    if (!singleDay) normalizeState(data);
  } catch {
    return notify("备份格式不完整，未改动本册。请检查文件后再试");
  }
  settlePageTurn();
  syncEntryFromForm();
  if (hasPendingChanges && !flushState()) return notify("本册还没保存好，请保存成功后再导入");
  const original = state;
  const revision = knownStoredRevision;
  if (singleDay && original.entries[data.date] && hasMeaningfulContent(original.entries[data.date], data.date)) {
    return notify("这天已有记录，请新建一本手帐再导入日页");
  }
  const message = singleDay ? `把 ${data.date} 的手帐页导入${backupLabel(backupBook())}？不导入健康数据，其他日期不变。` :
    backupConfirmation(data);
  if (!confirm(message)) return;
  delete data.backupSource;
  const candidate = singleDay
    ? { ...original, entries: { ...original.entries, [data.date]: data.entry }, selectedDate: data.date, calendarFocusDate: data.date }
    : data;
  candidate.unlockedPacks = [...new Set([...(candidate.unlockedPacks || []), ...(original.unlockedPacks || []), ...readStoredPacks()])];

  // Stage media first. Keep the original book visible and its stored references
  // intact until the IndexedDB transaction completes and the text fits on disk.
  const oldSelection = selectedStickerId;
  try {
    const { pending } = serializeStateForStorage(candidate);
    if (pending.size) {
      await mediaTransaction("readwrite", store => pending.forEach((value, id) => store.put(value, id)));
      pending.forEach((_, id) => persistedMediaIds.add(id));
    }
    if (state !== original || hasPendingChanges || knownStoredRevision !== revision || readStoredRevision() !== revision) {
      return notify("导入期间手帐有新的改动，已暂停导入。请核对后重试");
    }
    state = candidate;
    selectedStickerId = null;
    renderRestoredBook();
    if (!flushState()) throw new Error("Restore write failed");
  } catch {
    if (state === candidate) {
      state = original;
      selectedStickerId = oldSelection;
      hasPendingChanges = false;
      renderRestoredBook();
      setSaveState(original.lastSavedAt ? "saved" : "ready");
    }
    return notify("未能导入，原手帐已保留。请检查文件和本机存储空间");
  }
  if (!singleDay) {
    markHistory.length = markFuture.length = 0;
    inkRedoByDate.clear();
    autoVersionTimes.clear();
  }
  syncUnlockedPacks();
  notify(singleDay ? "已导入日页并保存到本机" : "已恢复整本手帐并保存到本机");
}

async function importData(file) {
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return notify("无法读取这份备份，本册没有改动");
  }
  return restoreBackup(data);
}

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
  inkColor = state.inkColor || INK_PALETTES.stationery.colors[0];
  inkSize = Number(state.inkSize || 4);
  inkBrush = INK_BRUSHES[state.inkBrush] ? state.inkBrush : "fountain";
  elements.inkSizeRange.value = String(inkSize);
  elements.inkSmoothingRange.value = String(state.inkSmoothing ?? 30);
  elements.inkPaletteSelect.value = state.inkPalette || "stationery";
  $$("[data-page-style]").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.pageStyle === (entry.pageStyle || state.pageStyle));
  });
  renderThemePreview();
  renderThemePresets();
  renderInkPalette();
  renderInkBrushes();
  renderHealthConnection();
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
  applyGlobalSettings();
  renderPageAppearance();
  renderRibbon();
  renderPackShelf();
  announceAppearance(`已应用「${preset.label}」整本主题`);
  persistState();
  if (window.matchMedia("(max-width: 760px)").matches) window.setTimeout(closeMobilePanel, 140);
}

function announceAppearance(message) {
  elements.body.classList.remove("is-theme-updating");
  void elements.body.offsetWidth;
  elements.body.classList.add("is-theme-updating");
  if (elements.themeApplyState) {
    elements.themeApplyState.textContent = "已更新";
    elements.themeApplyState.classList.remove("is-pulsing");
    void elements.themeApplyState.offsetWidth;
    elements.themeApplyState.classList.add("is-pulsing");
  }
  window.setTimeout(() => elements.body.classList.remove("is-theme-updating"), 520);
  window.setTimeout(() => {
    if (elements.themeApplyState) elements.themeApplyState.textContent = "已应用";
  }, 900);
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

let dockReturnFocus = null;

// The narrow sidebar and the tools drawer can each cover the writing desk.
// Closing one must not re-enable controls underneath the other.
function syncWorkspaceInert() {
  const dockOpen = elements.rightDock.classList.contains("is-open");
  $(".workspace").inert = dockOpen || elements.body.classList.contains("is-sidebar-open");
  $(".sidebar").inert = dockOpen;
}

function keepPanelFocus(event, panel) {
  const items = $$("button, input, select, textarea, summary, a[href], [tabindex]", panel)
    .filter(node => node.tabIndex >= 0 && !node.matches(":disabled") && !node.closest("[inert]") &&
      node.getClientRects().length && getComputedStyle(node).visibility !== "hidden");
  if (!items.length) return;
  const edge = event.shiftKey ? items[0] : items.at(-1);
  if (document.activeElement === edge || !panel.contains(document.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0]).focus();
  }
}

function openMobilePanel(panel, trigger = document.activeElement) {
  if (!elements.rightDock.classList.contains("is-open")) dockReturnFocus = trigger;
  // Clear stale hints, but keep undo actions and save failures reachable.
  if (elements.saveState?.dataset.state !== "error" && !elements.actionToast?.classList.contains("has-action")) {
    elements.actionToast?.classList.remove("is-visible");
  }
  const panelName = { stickers: "素材", templates: "内页", review: "回看", open: "设置与备份" }[panel] || "手帐工具";
  const panelTitle = $("#dockPanelTitle");
  if (panelTitle) panelTitle.textContent = panelName;
  elements.rightDock.setAttribute("aria-label", panelName);
  if (panel === "review") renderSearch({ force: true });
  elements.dockSections.forEach((section) => {
    const active = section.dataset.panel === panel;
    section.classList.toggle("is-panel-active", active);
    section.setAttribute("aria-hidden", String(!active));
  });
  elements.rightDock.classList.add("is-open");
  elements.rightDock.inert = false;
  elements.rightDock.setAttribute("aria-hidden", "false");
  syncWorkspaceInert();
  elements.rightDock.dataset.mobilePanel = panel;
  elements.body.dataset.dockPanel = panel;
  elements.dockOverlay.hidden = false;
  elements.body.classList.add("has-dock-open");
  elements.rightDock.scrollTop = 0;
  $$('[data-open-mobile-panel]').forEach((button) => {
    button.classList.toggle("is-active", button.dataset.openMobilePanel === panel);
  });
  elements.dockCloseButton.focus({ preventScroll: true });
}

function toggleMobilePanel(panel, trigger) {
  const isSameOpenPanel = elements.rightDock.classList.contains("is-open") && elements.rightDock.dataset.mobilePanel === panel;
  if (isSameOpenPanel) {
    closeMobilePanel();
    return;
  }
  openMobilePanel(panel, trigger);
}

function toggleFocusMode(force) {
  const shouldFocus = typeof force === "boolean" ? force : !elements.body.classList.contains("is-focus-mode");
  elements.body.classList.toggle("is-focus-mode", shouldFocus);
  elements.focusModeButton?.classList.toggle("is-active", shouldFocus);
  elements.focusModeButton?.setAttribute("aria-label", shouldFocus ? "退出专注书写" : "进入专注书写");
  elements.focusModeButton?.setAttribute("title", shouldFocus ? "退出专注书写" : "专注书写");
  if (shouldFocus) closeMobilePanel();
  notify(shouldFocus ? "已进入专注书写" : "已退出专注书写");
}

function closeMobilePanel() {
  const wasOpen = elements.rightDock.classList.contains("is-open");
  elements.rightDock.classList.remove("is-open");
  elements.rightDock.inert = true;
  elements.rightDock.setAttribute("aria-hidden", "true");
  syncWorkspaceInert();
  elements.body.classList.remove("has-dock-open");
  delete elements.body.dataset.dockPanel;
  elements.dockOverlay.hidden = true;
  $$('[data-open-mobile-panel]').forEach((button) => button.classList.remove("is-active"));
  if (wasOpen && dockReturnFocus?.isConnected) {
    const hidden = dockReturnFocus.getClientRects?.().length === 0;
    (hidden ? $("#sidebarToggle") : dockReturnFocus)?.focus({ preventScroll: true });
  }
}

function defaultMobilePage(mode) {
  return ["bullet", "weekly", "memory", "mood", "monthly", "reading", "travel", "fiveyear"].includes(mode) ? "ink" : "write";
}

function mobilePageForTransition(previousMode, nextMode, currentPage = "write") {
  return previousMode === nextMode ? currentPage : defaultMobilePage(nextMode);
}

function setMobilePage(page) {
  elements.journalSpread.dataset.mobilePage = page;
  elements.body.dataset.inputMode = page;
  elements.mobilePageButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.mobilePageTarget === page);
    button.setAttribute("aria-pressed", String(button.dataset.mobilePageTarget === page));
  });
  setInkOptionsExpanded(false);
  if (elements.stickerLayer) renderStickers();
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
    button.classList.toggle("is-active", key === inkBrush);
    button.setAttribute("aria-pressed", String(key === inkBrush));
    button.title = `${brush.label}：${brush.note}`;
    button.innerHTML = `<canvas class="brush-type-button__sample" width="96" height="32" aria-hidden="true"></canvas><span><strong>${brush.label}</strong><small>${brush.note}</small></span>`;
    elements.inkBrushPicker.append(button);
    renderBrushSample(button.querySelector("canvas"), key);
  });
  const activeBrush = INK_BRUSHES[inkBrush] || INK_BRUSHES.fountain;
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
  inkBrush = type;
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
    button.classList.toggle("is-active", color.toLowerCase() === inkColor.toLowerCase());
    elements.inkColorPalette.append(button);
  });
}

function setInkColor(color) {
  inkColor = color;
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
    if (elements.journalSpread.dataset.leftInk === "on") elements.body.dataset.inputMode = "ink";
    else if (elements.body.dataset.inputMode !== "ink") setMobilePage("ink");
    canvas.closest(".canvas-card")?.classList.remove("is-empty");
    drawActive = true;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer already released; the stroke is still drawn from the events received.
    }
    const point = canvasPoint(event);
    const startingPressure = event.pressure || 0.5;
    currentStroke = {
      mode: drawMode,
      brush: drawMode === "eraser" ? "eraser" : inkBrush,
      color: inkColor,
      size: inkSize,
      seed: Math.floor(Math.random() * 1000000000),
      points: [{
        ...point,
        index: 0,
        pressure: ["fountain", "brush"].includes(inkBrush) ? Math.min(0.16, startingPressure) : startingPressure,
        tiltX: event.tiltX || 0,
        tiltY: event.tiltY || 0,
        twist: event.twist || 0,
      }],
    };
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!drawActive) return;
    const samples = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [event];
    samples.forEach((sample) => {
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

function finishDrawing() {
  if (!drawActive) return;
  drawActive = false;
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
  image.addEventListener("load", () => ctx.drawImage(image, 0, 0, canvas.width, image.naturalHeight * canvas.width / image.naturalWidth));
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

function isTouchNotebook() {
  return window.matchMedia("(pointer: coarse) and (max-width: 1100px)").matches;
}

// The OS may pan the visual viewport, resize the layout, or do both. Keep the
// caret inside the visible part of this leaf without moving the whole book.
function bindWritingViewport() {
  const editor = elements.journalEditor;
  const page = editor.closest(".paper-page");
  const tray = $(".editor-toolbar");
  const footer = $(".document-footer");
  const viewport = window.visualViewport;
  let frame;
  function reset() {
    elements.body.classList.remove("is-compact-writing", "is-short-writing");
    page.style.removeProperty("--keyboard-overlap");
    tray?.style.removeProperty("--more-room");
  }
  function update() {
    frame = null;
    if (document.activeElement !== editor || !(isTouchNotebook() || usesWideLeaf()) || viewport?.scale > 1.01) return reset();
    const height = viewport?.height ?? window.innerHeight;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + height;
    elements.body.classList.toggle("is-compact-writing", height <= 500 || window.innerHeight - height > 100);
    elements.body.classList.toggle("is-short-writing", height < 260);
    const bounds = page.getBoundingClientRect();
    page.style.setProperty("--keyboard-overlap", Math.max(0, bounds.bottom - bottom) + "px");
    // A selection often stays expanded while opening More. Size its scroll
    // area before the collapsed-caret check so it clears the soft keyboard.
    const trayBottom = tray && getComputedStyle(tray).visibility === "visible" ? tray.getBoundingClientRect().bottom : 0;
    tray?.style.setProperty("--more-room", Math.max(56, bottom - trayBottom - 14) + "px");
    const selection = window.getSelection();
    if (!selection?.isCollapsed || !selection.rangeCount || !editor.contains(selection.anchorNode)) return;
    const range = selection.getRangeAt(0);
    let caret = range.getBoundingClientRect();
    // An empty paragraph with only a line break can have a zero-size range.
    if (!caret.height) caret = range.startContainer.childNodes[range.startOffset]?.getBoundingClientRect?.();
    if (!caret?.height) return;
    const high = Math.max(top, bounds.top, trayBottom) + 8;
    const footerTop = footer?.offsetHeight ? footer.getBoundingClientRect().top : bottom;
    const low = Math.min(bottom, bounds.bottom, footerTop) - 12;
    if (caret.bottom > low) page.scrollTop += caret.bottom - low;
    else if (caret.top < high && high + caret.height <= low) page.scrollTop -= high - caret.top;
  }
  function schedule() {
    if (frame == null && document.activeElement === editor && (isTouchNotebook() || usesWideLeaf())) frame = requestAnimationFrame(update);
  }
  editor.addEventListener("focus", schedule);
  editor.addEventListener("input", schedule);
  document.addEventListener("selectionchange", schedule);
  window.addEventListener("resize", schedule);
  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", schedule);
  editor.addEventListener("blur", () => {
    reset();
    if (elements.actionToast?.matches(".is-visible.is-hint") && isTouchNotebook()) scheduleToastHide(8000);
  });
}

function bindEvents() {
  Object.entries(LAYOUT_LABELS).forEach(([value, label]) => {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    elements.reviewTypeFilter.append(option);
  });
  elements.bookmarkPageButton.addEventListener("click", togglePageBookmark);
  $$("[data-review-scope]").forEach((button) => button.addEventListener("click", () => setReviewScope(button.dataset.reviewScope)));
  [elements.reviewTypeFilter, elements.reviewTagFilter, elements.reviewStartDate, elements.reviewEndDate].forEach((input) => input.addEventListener("change", renderSearch));
  elements.reviewFilterToggle.addEventListener("click", () => setReviewFiltersOpen(elements.reviewFilters.hidden));
  elements.reviewFilters.addEventListener("keydown", event => {
    if (event.key !== "Escape" || event.isComposing || event.defaultPrevented) return;
    event.preventDefault();
    setReviewFiltersOpen(false);
    elements.reviewFilterToggle.focus({ preventScroll: true });
  });
  elements.reviewResetButton.addEventListener("click", resetReviewFilters);
  elements.reviewMoreButton.addEventListener("click", () => {
    const previousCount = elements.searchResults.children.length;
    reviewLimit += 20;
    renderSearch();
    elements.searchResults.children[previousCount]?.focus({ preventScroll: true });
  });
  elements.openCoverButton?.addEventListener("click", openNotebook);
  elements.collectionView?.addEventListener("input", handleCollectionInput);
  elements.collectionView?.addEventListener("change", handleCollectionInput);
  elements.collectionView?.addEventListener("click", handleCollectionClick);

  $$("[data-view-target]").forEach((button) => {
    button.addEventListener("click", () => setView(button.dataset.viewTarget));
  });

  elements.datePicker.addEventListener("change", () => {
    if (!elements.datePicker.value) return;
    navigateToCalendarPage(elements.datePicker.value, "day");
  });
  // Clicking anywhere on the date opens the calendar, not just the small native icon.
  elements.topDatePicker.addEventListener("click", () => {
    try {
      elements.topDatePicker.showPicker?.();
    } catch {
      // Without showPicker the browser's own date field handles the click.
    }
  });
  elements.saveDetails?.addEventListener("toggle", () => {
    if (elements.saveDetails.open) renderStorageInfo();
  });
  elements.todayButton?.addEventListener("click", goToToday);
  elements.footerTodayButton?.addEventListener("click", goToToday);
  elements.topDatePicker.addEventListener("change", () => {
    if (!elements.topDatePicker.value) return;
    navigateToCalendarPage(elements.topDatePicker.value, "day");
  });
  elements.calendarScaleButtons.forEach((button) => {
    button.addEventListener("click", () => openCalendarScale(button.dataset.calendarScale));
  });
  elements.prevDayButton.addEventListener("click", () => shiftDate(-1));
  elements.nextDayButton.addEventListener("click", () => shiftDate(1));
  elements.prevSpreadButton.addEventListener("click", () => stepPageGroup(-1));
  elements.nextSpreadButton.addEventListener("click", () => stepPageGroup(1));
  elements.addSpreadButton.addEventListener("click", addPageGroup);

  [elements.entryTitle, elements.moodSelect, elements.focusInput, elements.modeFocusInput].forEach((input) => {
    input.addEventListener("input", syncEntryFromForm);
    input.addEventListener("change", syncEntryFromForm);
  });
  elements.journalEditor.addEventListener("input", () => {
    refreshEditorHint();
    syncEntryFromForm();
    renderDailyPrompt();
    renderSpreadScope();
  });
  elements.entryContext?.addEventListener("toggle", () => {
    if (elements.entryContext.open) fitEntryContext();
    else elements.entryContext.querySelector(".entry-context__content").scrollTop = 0;
  });
  window.addEventListener("resize", fitEntryContext);
  window.visualViewport?.addEventListener("resize", fitEntryContext);
  elements.moodChips?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-mood]");
    if (button) setMood(button.dataset.mood);
  });
  elements.moodChips?.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
    const choices = $$("[data-mood]", elements.moodChips);
    const index = choices.indexOf(event.target);
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[event.key];
    if (index < 0 || !step) return;
    event.preventDefault();
    const target = Math.abs(step) === 4
      ? choices[Math.min(choices.length - 1, index < 4 ? index + 4 : index - 4)]
      : choices[(index + step + choices.length) % choices.length];
    target.focus();
    setMood(target.dataset.mood);
  });
  elements.useDailyPromptButton?.addEventListener("click", useDailyPrompt);
  elements.nextDailyPromptButton?.addEventListener("click", nextDailyPrompt);
  elements.journalEditor.addEventListener("blur", syncEntryFromForm);
  // While typing, a phone shows the formatting row (as Notes does); otherwise the row stays folded away.
  elements.journalEditor.addEventListener("focus", () => elements.body.classList.add("is-writing"));
  bindWritingViewport();
  // Keyboard users can move between the writing surface and the More menu.
  // Fold the tray only after focus has left both.
  function leaveEditor() {
    window.setTimeout(() => {
      if (document.activeElement === elements.journalEditor || elements.editorToolbar.contains(document.activeElement)) return;
      $(".editor-more").open = false;
      elements.body.classList.remove("is-writing");
    }, 120);
  }
  elements.journalEditor.addEventListener("blur", leaveEditor);
  elements.editorToolbar.addEventListener("focusout", leaveEditor);
  // Back to the text tools as soon as the text is touched: after drawing, the editor may still hold
  // focus, so its focus event would not fire again.
  elements.journalEditor.addEventListener("pointerdown", () => {
    if (elements.body.dataset.inputMode !== "write") setMobilePage("write");
  });
  elements.journalEditor.addEventListener("focus", () => {
    if (elements.body.dataset.inputMode !== "write") setMobilePage("write");
    // An empty paragraph has no line for the caret, so typing landed beside it, outside any paragraph.
    // A blank page gets one real line to write on, with the caret in it.
    const editor = elements.journalEditor;
    if (editor.classList.contains("is-blank") && editor.innerHTML !== "<p><br></p>") {
      editor.innerHTML = "<p><br></p>";
      const range = document.createRange();
      range.setStart(editor.firstChild, 0);
      range.collapse(true);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }
  });
  elements.editorToolbar.addEventListener("mousedown", (event) => {
    // Keep the selection without cancelling the touch click on WebKit.
    if (event.target.closest("[data-editor-command], [data-editor-insert], .editor-more > summary")) event.preventDefault();
  });
  elements.editorToolbar.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    runEditorCommand(button);
    runEditorInsert(button);
    button.closest(".editor-more")?.removeAttribute("open");
  });

  bindEntryDrafts();
  $("#addTagButton")?.addEventListener("click", () => {
    if (elements.tagInput.value.trim()) addTag();
    else elements.tagInput.focus();
  });
  elements.addFragmentButton.addEventListener("click", addFragment);
  elements.addBulletButton.addEventListener("click", addBullet);
  elements.syncBulletsButtons.forEach((button) => {
    button.addEventListener("click", syncBulletsToEditor);
  });
  // File inputs are cleared after reading: the same file can be chosen again, and no file lingers in the page.
  elements.photoInput.addEventListener("change", () => {
    const files = [...elements.photoInput.files];
    elements.photoInput.value = "";
    addPhotos(files);
  });
  elements.energyRange.addEventListener("input", () => updateMetric("energy", elements.energyRange.value));
  elements.stressRange.addEventListener("input", () => updateMetric("stress", elements.stressRange.value));
  elements.sleepRange.addEventListener("input", () => updateMetric("sleep", elements.sleepRange.value));

  $$(".prompt-row button").forEach((button) => {
    button.addEventListener("click", () => {
      elements.entryContext.open = false;
      insertEditorHtml(`<p>${escapeHtml(button.dataset.prompt)}</p>`);
      renderDailyPrompt();
    });
  });

  elements.addTaskButton.addEventListener("click", addTask);

  elements.habitInputs.forEach((input) => {
    input.addEventListener("change", () => {
      currentEntry().habits[input.dataset.habit] = input.checked;
      scheduleStats();
      persistState();
    });
  });

  elements.themeSelect.addEventListener("change", () => {
    state.theme = elements.themeSelect.value;
    applyGlobalSettings();
    announceAppearance(`桌面光线：${selectedOptionLabel(elements.themeSelect)}`);
    persistState();
    if (window.matchMedia("(max-width: 760px)").matches) window.setTimeout(closeMobilePanel, 140);
  });

  elements.themePresetPicker?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-theme-preset]");
    if (!button) return;
    applyThemePreset(button.dataset.themePreset);
  });

  elements.coverThemeSelect.addEventListener("change", () => {
    state.coverTheme = elements.coverThemeSelect.value;
    applyGlobalSettings();
    renderRibbon();
    renderPackShelf();
    const coverLabel = selectedOptionLabel(elements.coverThemeSelect);
    announceAppearance(`本册封皮：${coverLabel}`);
    persistState();
    if (window.matchMedia("(max-width: 760px)").matches) window.setTimeout(closeMobilePanel, 140);
  });
  // A leather binder is a ring binder: choosing it brings the rings, and the traveler's notebook
  // goes back to a sewn gutter. The binding can still be changed on its own in 精选.
  elements.coverStyleSelect?.addEventListener("change", () => {
    state.coverStyle = elements.coverStyleSelect.value === "binder" ? "binder" : "tn";
    state.binding = state.coverStyle === "binder"
      ? { kind: "rings", finish: state.binding?.kind === "rings" ? state.binding.finish : "silver" }
      : { kind: "sewn", finish: state.binding?.finish || "silver" };
    applyGlobalSettings();
    renderRibbon();
    renderPackShelf();
    announceAppearance(`封皮款式：${selectedOptionLabel(elements.coverStyleSelect)}`);
    persistState();
  });
  elements.customCoverColor.addEventListener("input", () => {
    state.customCoverColor = elements.customCoverColor.value;
    state.coverTheme = "custom";
    applyGlobalSettings();
    renderRibbon();
    persistState();
  });
  elements.customCoverColor.addEventListener("change", () => {
    announceAppearance("已应用自定义封皮");
    if (window.matchMedia("(max-width: 760px)").matches) window.setTimeout(closeMobilePanel, 140);
  });
  elements.paperToneSelect.addEventListener("change", () => {
    state.paperTone = elements.paperToneSelect.value;
    applyGlobalSettings();
    announceAppearance(`内页纸色：${selectedOptionLabel(elements.paperToneSelect)}`);
    persistState();
    if (window.matchMedia("(max-width: 760px)").matches) window.setTimeout(closeMobilePanel, 140);
  });
  elements.coverDisplaySelect?.addEventListener("change", () => {
    state.coverDisplay = elements.coverDisplaySelect.value;
    state.coverDisplayChosen = true;
    persistState();
    notify(selectedOptionLabel(elements.coverDisplaySelect));
  });
  elements.decorativePrintToggle.addEventListener("change", () => {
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

  document.addEventListener("click", (event) => {
    const calendarJump = event.target.closest("[data-calendar-scale-jump]");
    if (calendarJump) {
      openCalendarScale(calendarJump.dataset.calendarScaleJump);
      return;
    }
    const layoutButton = event.target.closest("[data-mode-template]");
    if (layoutButton) {
      applyModeTemplate(layoutButton.dataset.modeTemplate);
      closeMobilePanel();
      return;
    }
    const starterButton = event.target.closest("[data-starter-template]");
    if (starterButton) {
      applyStarterTemplate(starterButton.dataset.starterTemplate);
      closeMobilePanel();
    }
  });
  elements.saveTemplateButton.addEventListener("click", saveCustomTemplate);
  elements.exportTemplatePackButton.addEventListener("click", exportTemplatePack);
  elements.templatePackInput.addEventListener("change", () => importTemplatePack(elements.templatePackInput.files[0]));

  elements.exportButton.addEventListener("click", exportData);
  elements.exportMarkdownButton.addEventListener("click", exportCurrentDayMarkdown);
  elements.printDayButton.addEventListener("click", printCurrentDay);
  elements.exportDayButton.addEventListener("click", exportCurrentDay);
  elements.importInput.addEventListener("change", () => {
    const file = elements.importInput.files[0];
    elements.importInput.value = "";
    importData(file);
  });
  elements.installAppButton.addEventListener("click", installApp);
  elements.copyShareLinkButton.addEventListener("click", copyProjectLink);
  $("#cardSiteLink").addEventListener("click", copyProjectLink);
  elements.healthInput.addEventListener("change", () => {
    const file = elements.healthInput.files[0];
    elements.healthInput.value = "";
    handleHealthImport(file);
  });
  elements.connectHealthButton?.addEventListener("click", requestNativeHealthAccess);
  elements.syncHealthButton?.addEventListener("click", () => syncNativeHealth());
  elements.manageHealthButton?.addEventListener("click", manageNativeHealthAccess);
  elements.healthWeeklyReportButton?.addEventListener("click", generateHealthWeeklyReport);
  elements.saveVersionButton?.addEventListener("click", saveEntryVersion);
  elements.restoreLastVersionButton?.addEventListener("click", openPageHistory);
  elements.savePageVersionButton?.addEventListener("click", saveEntryVersion);
  bindJournalExtras();
  elements.focusModeButton.addEventListener("click", () => toggleFocusMode());
  elements.searchInput.addEventListener("input", renderSearch);
  elements.deleteStickerButton.addEventListener("click", deleteSelectedSticker);
  elements.dailyStampButton.addEventListener("click", applyDailyStamp);
  elements.migrateTasksButton.addEventListener("click", migrateOpenTasks);
  elements.deleteCurrentPageButton.addEventListener("click", deleteCurrentPage);

  const stickerSamples = $$(".sticker-sample");
  stickerSamples.forEach((sample) => {
    sample.dataset.stickerCategory = sample.classList.contains("tape")
      ? "washi"
      : sample.classList.contains("art-sticker") || sample.classList.contains("botanical")
        ? "art"
        : "paper";
    sample.addEventListener("dragstart", (event) => {
      event.dataTransfer.setData("text/plain", sample.dataset.sticker);
    });
    sample.addEventListener("click", () => {
      addSticker(sample.dataset.sticker);
      if (window.matchMedia("(max-width: 1100px)").matches) closeMobilePanel();
    });
  });
  elements.stickerCategoryTabs?.addEventListener("click", (event) => {
    const button = event.target.closest("[data-sticker-filter]");
    if (!button) return;
    const filter = button.dataset.stickerFilter;
    elements.stickerCategoryTabs.querySelectorAll("[data-sticker-filter]").forEach((candidate) => {
      const active = candidate === button;
      candidate.classList.toggle("is-active", active);
      candidate.setAttribute("aria-pressed", String(active));
    });
    stickerSamples.forEach((sample) => {
      sample.hidden = filter !== "all" && sample.dataset.stickerCategory !== filter;
    });
    elements.stickerPalette.hidden = filter === "packs";
    elements.stickerPalette.classList.toggle("is-filtered", filter !== "all");
    const shelf = document.getElementById("packShelf");
    if (shelf) shelf.hidden = !packApi() || (filter !== "all" && filter !== "packs");
    // Switching from deep in a long list should reveal the first item.
    elements.rightDock.scrollTop = 0;
  });

  elements.journalSpread.addEventListener("dragover", (event) => event.preventDefault());
  elements.journalSpread.addEventListener("drop", (event) => {
    event.preventDefault();
    const type = event.dataTransfer.getData("text/plain");
    const rect = elements.journalSpread.getBoundingClientRect();
    addSticker(type, event.clientX - rect.left - 36, event.clientY - rect.top - 18);
  });

  window.addEventListener("pointermove", moveSticker);
  window.addEventListener("pointerup", endStickerMove);
  window.addEventListener("pointercancel", endStickerMove);
  window.addEventListener("keydown", (event) => {
    // While the cover is closed, the notebook under it does not take shortcuts.
    if (preparedBook || elements.body.dataset.book !== "open" || event.defaultPrevented ||
        event.isComposing || event.keyCode === 229 || event.target.closest?.("dialog")) return;
    const target = event.target;
    const isEditing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
    const panelOpen = elements.rightDock.classList.contains("is-open") || elements.body.classList.contains("is-sidebar-open");
    if (panelOpen) {
      // WebKit may interpret a plain Backspace outside a text field as Back.
      if (event.key === "Backspace" && !isEditing && !event.metaKey && !event.ctrlKey && !event.altKey) event.preventDefault();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      openMobilePanel("review");
      elements.searchInput.focus({ preventScroll: true });
    }
    if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "f") {
      event.preventDefault();
      toggleFocusMode();
    }
    // Date shortcuts only act outside text fields: there, arrows and Option+arrows move the caret.
    const isFormControl = isEditing || target instanceof HTMLSelectElement || target?.closest?.("[role=radiogroup]");
    if (!isFormControl && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
      if ((event.key === "Delete" || event.key === "Backspace") && selectedStickerId &&
          !target.closest?.(".sidebar, .document-chrome, .document-footer, details[open]")) {
        event.preventDefault();
        deleteSelectedSticker();
      }
      if (event.key === "ArrowLeft") { event.preventDefault(); shiftDate(-1); }
      if (event.key === "ArrowRight") { event.preventDefault(); shiftDate(1); }
      if (event.key.toLowerCase() === "t") goToToday();
    }
  });

  $$("[data-open-mobile-panel]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleMobilePanel(button.dataset.openMobilePanel, button);
    });
  });
  const settingsGroups = $$("[data-panel=\"open\"] > .settings-group", elements.rightDock);
  settingsGroups.forEach((group) => {
    group.addEventListener("toggle", () => {
      if (!group.open) return;
      settingsGroups.forEach((otherGroup) => {
        if (otherGroup !== group) otherGroup.open = false;
      });
      requestAnimationFrame(() => group.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    });
  });
  elements.dockCloseButton?.addEventListener("click", closeMobilePanel);
  elements.mobilePageButtons.forEach((button) => {
    button.addEventListener("click", () => setMobilePage(button.dataset.mobilePageTarget));
  });
  elements.inkOptionsToggle?.addEventListener("click", () => {
    setInkOptionsExpanded(!elements.journalSpread.classList.contains("is-ink-options-open"));
  });
  elements.inkFocusButton?.addEventListener("click", () => {
    setInkFocus(!elements.body.classList.contains("is-ink-focus"));
  });

  document.addEventListener("click", (event) => {
    const path = event.composedPath();
    // Buttons in a modal act on that dialog, including when they return to the drawer.
    if (event.target.closest("dialog")) return;
    const clickedDock = path.includes(elements.rightDock);
    const clickedTool = Boolean(event.target.closest("[data-open-mobile-panel]"));
    const clickedViewNav = Boolean(event.target.closest("[data-view-target]"));
    if (!clickedDock && !clickedTool && !clickedViewNav) closeMobilePanel();
  });
  elements.dockOverlay.addEventListener("click", closeMobilePanel);

  elements.penButton.addEventListener("click", () => setDrawMode("pen"));
  elements.eraserButton.addEventListener("click", () => setDrawMode("eraser"));
  elements.undoInkButton.addEventListener("click", undoInk);
  elements.redoInkButton.addEventListener("click", redoInk);
  elements.clearInkButton.addEventListener("click", clearInk);
  elements.inkSizeRange.addEventListener("input", () => {
    inkSize = Number(elements.inkSizeRange.value);
    state.inkSize = inkSize;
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
    notify(`画笔套色：${selectedOptionLabel(elements.inkPaletteSelect)}`);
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

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") settlePageTurn();
    if (document.visibilityState === "hidden" && hasPendingChanges) flushState();
    if (document.visibilityState === "visible") checkStoredRevision();
  });
  window.addEventListener("storage", handleExternalStorageChange);
  window.addEventListener("pageshow", (event) => { if (event.persisted) checkStoredRevision(); });
  window.addEventListener("beforeunload", handleBeforeUnload);
}

function pulsePage() {
  if (elements.body.dataset.book !== "open") return;
  elements.journalSpread.classList.remove("is-page-settling");
  requestAnimationFrame(() => {
    elements.journalSpread.classList.add("is-page-settling");
    window.setTimeout(() => elements.journalSpread.classList.remove("is-page-settling"), 520);
  });
}

function revealPageMotif() {
  if (elements.body.dataset.book !== "open" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  elements.journalSpread.classList.remove("is-motif-revealing");
  requestAnimationFrame(() => {
    elements.journalSpread.classList.add("is-motif-revealing");
    window.setTimeout(() => elements.journalSpread.classList.remove("is-motif-revealing"), 720);
  });
}

function setDrawMode(mode) {
  drawMode = mode;
  elements.penButton.classList.toggle("is-active", mode === "pen");
  elements.eraserButton.classList.toggle("is-active", mode === "eraser");
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadingForUpdate = false;

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloadingForUpdate || sessionStorage.getItem("openpages.sw-refresh") === APP_VERSION) return;
    reloadingForUpdate = true;
    sessionStorage.setItem("openpages.sw-refresh", APP_VERSION);
    window.location.reload();
  });

  navigator.serviceWorker
    .register("./service-worker.js", { updateViaCache: "none" })
    .then((registration) => registration.update())
    .catch(() => {});
}

function bindInstallPrompt() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    elements.installAppButton?.removeAttribute("disabled");
  });
  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    notify("开页已安装");
  });
}

function bindWorkspaceShell() {
  elements.saveNowButton.addEventListener("click", saveNow);
  $("#saveBackupButton").addEventListener("click", exportData);
  // An example is a read-only loose leaf. Never create or replace a real date.
  const guide = $("#guideDialog");
  for (const button of $$("#openSampleButton, #promptSampleButton")) {
    button.addEventListener("click", () => {
      guide.showModal();
      guide.scrollTop = 0;
    });
  }
  $("#guideStickers").addEventListener("click", () => {
    guide.close();
    if (elements.rightDock.classList.contains("is-open")) closeMobilePanel();
    openMobilePanel("stickers", $(".insert-tools [data-open-mobile-panel=stickers]"));
  });
  document.addEventListener("keydown", handleSaveShortcut);
  const toggle = $("#sidebarToggle");
  const scrim = $("#sidebarScrim");
  const compact = window.matchMedia("(max-width: 1100px)");
  const sidebar = $("#notebookSidebar");
  const setSidebarOpen = (open) => {
    const wasInside = sidebar.contains(document.activeElement);
    elements.body.classList.toggle("is-sidebar-open", compact.matches && open);
    elements.body.classList.toggle("is-sidebar-collapsed", !compact.matches && !open);
    scrim.hidden = !compact.matches || !open;
    toggle.setAttribute("aria-expanded", String(open));
    syncWorkspaceInert();
    if (compact.matches && open) $("#returnToNotebook").focus({ preventScroll: true });
    else if (!open && wasInside) toggle.focus({ preventScroll: true });
  };
  toggle.addEventListener("click", () => {
    const open = compact.matches
      ? elements.body.classList.contains("is-sidebar-open")
      : !elements.body.classList.contains("is-sidebar-collapsed");
    setSidebarOpen(!open);
  });
  scrim.addEventListener("click", () => { setSidebarOpen(false); toggle.focus(); });
  compact.addEventListener("change", () => setSidebarOpen(!compact.matches));
  $("#closeBookButton").addEventListener("click", closeNotebook);
  $("#sidebarCloseBookButton").addEventListener("click", () => {
    if (compact.matches) setSidebarOpen(false);
    closeNotebook();
  });
  $("#returnToNotebook").addEventListener("click", () => {
    closeMobilePanel();
    if (compact.matches) setSidebarOpen(false);
  });
  // The panel button stops bubbling. Retire the slide-over before its own
  // handler opens a second panel, or the scrim and keyboard trap stay behind.
  sidebar.addEventListener("click", (event) => {
    if (compact.matches && event.target.closest(".mini-days button, .recent-list button, [data-open-mobile-panel]")) setSidebarOpen(false);
  }, true);
  const details = $$(".page-meta details");
  details.forEach((detail) => detail.addEventListener("toggle", () => {
    if (detail.open) details.forEach((other) => { if (other !== detail) other.open = false; });
  }));
  document.addEventListener("pointerdown", (event) => {
    if (!event.target.closest(".save-details")) $("#saveDetails").open = false;
    if (!event.target.closest(".page-meta")) details.forEach((detail) => { detail.open = false; });
    if (!event.target.closest(".pen-options, #inkOptionsToggle")) setInkOptionsExpanded(false);
    if (!event.target.closest(".editor-more")) $(".editor-more").open = false;
  });
  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.target.closest?.("dialog")) return;
    const dockOpen = elements.rightDock.classList.contains("is-open");
    const sideOpen = elements.body.classList.contains("is-sidebar-open");
    if (event.key === "Tab" && (dockOpen || sideOpen)) return keepPanelFocus(event, dockOpen ? elements.rightDock : sidebar);
    if (event.key !== "Escape") return;
    // Escape dismisses only the topmost surface. A search inside focus mode
    // returns to the same writing view, including any open page attachments.
    if (dockOpen) return closeMobilePanel();
    if (sideOpen) {
      setSidebarOpen(false);
      toggle.focus();
      return;
    }
    const disclosure = event.target.closest?.("details[open]") ||
      $(".editor-more[open], #saveDetails[open], .page-meta details[open], #entryContext[open]") ||
      (elements.pageExtras?.open && event.target === document.body ? elements.pageExtras : null);
    if (disclosure) {
      disclosure.open = false;
      disclosure.querySelector("summary")?.focus({ preventScroll: true });
      return;
    }
    if (elements.journalSpread.classList.contains("is-ink-options-open")) {
      setInkOptionsExpanded(false);
      return elements.inkOptionsToggle.focus({ preventScroll: true });
    }
    if (elements.body.classList.contains("is-ink-focus")) return setInkFocus(false);
    if (elements.body.classList.contains("is-focus-mode")) toggleFocusMode(false);
  });
  setSidebarOpen(!compact.matches);
  elements.rightDock.inert = !elements.rightDock.classList.contains("is-open");
  elements.rightDock.setAttribute("aria-hidden", String(elements.rightDock.inert));
}

// Once a journal has been written in on seven days, the notebook mentions, once per device, that its
// maker can be supported. Never for a new journal, never while writing; the sample page does not count.
const SUPPORT_NUDGE_KEY = "openpages.support.nudged";
const SUPPORT_NUDGE_DAYS = 7;

function suggestSupportOnce() {
  if (!SUPPORT_URL || state.unlockedPacks?.length) return;
  try {
    if (localStorage.getItem(SUPPORT_NUDGE_KEY)) return;
  } catch {
    return;
  }
  const writtenDays = Object.entries(state.entries).filter(([key, entry]) => !entry.sample && hasMeaningfulContent(entry, key)).length;
  if (writtenDays < SUPPORT_NUDGE_DAYS) return;
  window.setTimeout(() => {
    // Someone already writing is not interrupted; the note waits for another opening.
    if (document.activeElement === elements.journalEditor || elements.rightDock.classList.contains("is-open") || $("dialog[open]") || state.unlockedPacks?.length) return;
    try {
      localStorage.setItem(SUPPORT_NUDGE_KEY, todayKey());
    } catch {
      return;
    }
    notify(`开页陪你写了 ${writtenDays} 天。喜欢的话，可以在爱发电按月支持作者`, {
      label: "支持开页",
      run: () => window.open(SUPPORT_URL, "_blank", "noopener"),
    });
  }, 1800);
}

async function startApp() {
  await hydrateStoredMedia();
  applyGlobalSettings();
  setSaveState(state.lastSavedAt ? "saved" : "ready");
  bindInstallPrompt();
  syncUnlockedPacks();
  bindEvents();
  bindPackEvents();
  bindSegmentPills();
  bindCoverSheen();
  bindDelight();
  setTool("type");
  setupCanvas();
  loadEntryIntoForm();
  renderPackShelf();
  renderRibbon();
  if (!shouldShowCover()) {
    openNotebookWithoutCover();
    suggestSupportOnce();
  } else scheduleBookPreparation(900);
  window.addEventListener("resize", discardPreparedBook);
  bindWorkspaceShell();
  registerServiceWorker();
  migrateInlineMedia();
  renderTrash();
  renderBackupStatus();
  renderAbout();
  renderStorageInfo();
  remindBackupIfDue();
  remindHomeScreenIfNeeded();
  if (state.health?.connection?.connected && getNativeHealthBridge()?.isNative) {
    window.setTimeout(() => syncNativeHealth({ silent: true }), 450);
  }
}

startApp();
