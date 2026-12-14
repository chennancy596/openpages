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
