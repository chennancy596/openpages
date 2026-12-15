// The shelf stores names and stable IDs only. A book's journal and media stay
// in their own stores, even when the user changes the name shown here.
const journalNotebooks = (() => {
  const firstBook = { id: "", name: "我的手帐" };
  const nameKey = name => name.trim().normalize("NFKC").toLowerCase();
  let renameFrom = null;
  let newName = "";

  function shelf() {
    const books = localBooks();
    if (bookId && !books.some(book => book.id === bookId)) throw new Error("Missing notebook");
    return books;
  }

  function showCurrent(books) {
    const current = books.find(book => book.id === bookId) || firstBook;
    for (const node of [$("#returnToNotebook span"), $("#settingsBookName")]) {
      node.textContent = current.name;
      node.title = current.name;
    }
  }

  function explain(message, invalidName = false) {
    $("#bookHint").textContent = message;
    const input = $("#newBookName");
    input.setAttribute("aria-invalid", String(invalidName));
    if (invalidName) input.focus();
  }

  function canLeaveBook() {
    settlePageTurn();
    syncEntryFromForm();
    if (!hasPendingChanges || flushState()) return true;
    explain(elements.saveState.dataset.state === "saving"
      ? "正在保存本册的照片和手写，请稍后再试。"
      : "本册还没保存好。请先返回重试保存，或导出备份。");
    return false;
  }

  function goTo(id) {
    location.assign(location.pathname + (id ? "?book=" + encodeURIComponent(id) : ""));
  }

  function choose(id) {
    try {
      if (id && !shelf().some(book => book.id === id)) return explain("书架已经更新，请重新选择。");
      if (canLeaveBook()) goTo(id);
    } catch {
      explain("无法打开这本手帐，请检查浏览器的本机存储权限。");
    }
  }

  // Save only a self-contained snapshot. Each notebook has its own media
  // database, so a reference from another book would become a broken photo.
  function restoreCopy(label, raw) {
    const before = localStorage.getItem(BOOK_LIST_KEY);
    const books = shelf();
    if (books.length !== JSON.parse(before || "[]").length) throw new Error("Unreadable book list");
    if (collectMediaRefs(JSON.parse(raw)).size) throw new Error("Incomplete media");
    const names = new Set([firstBook, ...books].map(book => nameKey(book.name)));
    const base = Array.from(label.trim() || "恢复副本").slice(0, 18).join("");
    let name = base;
    for (let i = 2; names.has(nameKey(name)); i++) name = base + " " + i;
    const id = crypto.randomUUID();
    const key = "openpages.state.v1." + id;
    if (localStorage.getItem(key) !== null || books.some(book => book.id === id)) throw new Error("Book exists");
    localStorage.setItem(key, raw);
    try {
      if (before !== localStorage.getItem(BOOK_LIST_KEY)) throw new Error("Bookshelf changed");
      localStorage.setItem(BOOK_LIST_KEY, JSON.stringify([...books, { id, name }]));
    } catch (error) {
      // Roll back only our freshly allocated, still unlisted copy.
      if (localStorage.getItem(key) === raw && !localBooks().some(book => book.id === id)) localStorage.removeItem(key);
      throw error;
    }
    return { id, name };
  }

  function showChoices(books) {
    showCurrent(books);
    const choices = [firstBook, ...books].map(({ id, name }, index) => {
      const button = document.createElement("button");
      button.type = "button";
      const number = document.createElement("small");
      number.textContent = String(index + 1).padStart(2, "0");
      const label = document.createElement("span");
      label.textContent = name;
      button.append(number, label);
      if (id === bookId) {
        const status = document.createElement("small");
        status.textContent = "当前";
        button.append(status);
        button.disabled = true;
        button.setAttribute("aria-current", "true");
      } else button.onclick = () => choose(id);
      return button;
    });
    $("#bookChoices").replaceChildren(...choices);
  }

  function editName(current = null) {
    const input = $("#newBookName");
    if (current) newName = input.value;
    renameFrom = current;
    input.value = current ?? newName;
    $("#bookNameLabel").textContent = current ? "修改本册名称" : "新手帐名称";
    $("#saveBookName").textContent = current ? "保存" : "新建";
    $("#renameBook").textContent = current ? "取消" : "修改本册名称";
    explain("");
  }

  function openShelf() {
    try {
      showChoices(shelf());
      editName();
      $("#bookDialog").showModal();
    } catch {
      notify("书架暂时无法读取，请先备份本册");
    }
  }

  function submit(event) {
    event.preventDefault();
    const name = $("#newBookName").value.trim();
    if (!name || !name.replace(/[\s\u200b-\u200f\u2060\ufeff]/g, "")) return explain("请填写手帐名称。", true);
    if (name.length > 24) return explain("名称请保留在 24 个字符以内。", true);
    try {
      const books = shelf();
      const editing = renameFrom !== null;
      const duplicate = [firstBook, ...books].some(book =>
        (!editing || book.id !== bookId) && nameKey(book.name) === nameKey(name));
      if (duplicate) return explain("书架里已有这个名字，换一个试试。", true);
      if (editing) {
        const current = books.find(book => book.id === bookId);
        if (current.name !== renameFrom) return explain("另一个窗口修改了本册名称，请取消后重新编辑。");
        current.name = name;
        localStorage.setItem(BOOK_LIST_KEY, JSON.stringify(books));
        showChoices(books);
        editName();
        explain("本册名称已更新。");
        return;
      }
      // Flush before assigning the ID or updating the shelf. A failed save
      // must not leave an empty notebook or consume the chosen name.
      newName = name;
      if (!canLeaveBook()) return;
      const id = crypto.randomUUID();
      localStorage.setItem(BOOK_LIST_KEY, JSON.stringify([...books, { id, name }]));
      goTo(id);
    } catch {
      explain("未能更新书架，请检查本机存储权限和空间。");
    }
  }

  function bind() {
    $("#bookshelf").onclick = $("#settingsBooks").onclick = openShelf;
    $("#createBook").onsubmit = submit;
    $("#renameBook").hidden = !bookId;
    $("#renameBook").onclick = () => {
      editName(renameFrom === null ? $("#settingsBookName").textContent : null);
      $("#newBookName").select();
    };
    $("#newBookName").oninput = () => explain("");
    try { showCurrent(shelf()); } catch { /* The journal can still be backed up. */ }
    window.addEventListener("storage", event => {
      if (event.key !== BOOK_LIST_KEY) return;
      try {
        const books = shelf();
        if ($("#bookDialog").open) showChoices(books);
        else showCurrent(books);
      } catch { notify("书架有变动，请先备份本册"); }
    });
  }

  return Object.freeze({ bind, restoreCopy, visit: choose });
})();
