let pageTurnInProgress = false;
let pageTurnSwapTimer = null;
let pageTurnFallbackTimer = null;
let pageTurnCompletion = null;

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
  journalJobs.cancel("prepare-cover");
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
// Where the closed cover sits, remembered from the last opening so closing need not lay out the closed
// notebook again while the window keeps its size.
let closedCoverGeometry = null;

function rememberClosedCover(rect, backdrop) {
  closedCoverGeometry = { rect, backdrop, width: window.innerWidth, height: window.innerHeight };
}

function scheduleBookPreparation(delay = 700) {
  journalJobs.delay("prepare-cover", delay, () => {
    journalJobs.idle("prepare-cover", prepareNotebookOpening, 1200, 0);
  });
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
  journalJobs.cancel("prepare-cover");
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
  finishWriting();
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
    journalLayouts.applyModeTemplate("daily");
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
  const scale = pageScopeForMode(currentEntry().mode || "daily");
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
