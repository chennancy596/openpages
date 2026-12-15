// Validate the detached JSON before touching the live journal. Old files may omit
// fields, but a present field must be safe on *every* date, including restored history.
class BackupFormatError extends Error {}

function validBackupDate(key) {
  return typeof key === "string" && /^\d{4}-\d{2}-\d{2}$/.test(key) && toDateKey(parseDate(key)) === key;
}

function requireBackupField(ok, path) {
  if (!ok) throw new BackupFormatError(path);
}

function checkBackupFields(item, fields, test, path) {
  for (const key of fields) {
    if (Object.hasOwn(item, key)) requireBackupField(test(item[key]), `${path}.${key}`);
  }
}

// Buttons identify an item by its ID. Old lists can lack IDs or contain
// duplicates. Keep every item and give each ambiguous one a stable address
// in this list, including when two tabs load the same unmodified old file.
function ensureListIds(items) {
  if (!Array.isArray(items) || !items.length) return;
  const reserved = new Set(items.map(item => item?.id));
  const seen = new Set();
  for (const [index, item] of items.entries()) {
    if (!isRecord(item)) continue;
    if (typeof item.id !== "string" || !item.id || seen.has(item.id)) {
      let id = `legacy-${index}`;
      while (reserved.has(id)) id += "-";
      item.id = id;
    }
    seen.add(item.id);
  }
}

const PAGE_ITEM_LISTS = ["tasks", "fragments", "bullets", "photos", "stickers"];

function normalizeStoredHealth(health) {
  if (health == null) return { summaries: {}, source: "", connection: null };
  requireBackupField(isRecord(health), "health");
  const summaries = health.summaries ?? {};
  requireBackupField(isRecord(summaries), "health.summaries");
  for (const [key, summary] of Object.entries(summaries)) {
    const path = `health.summaries.${key}`;
    requireBackupField(validBackupDate(key) && isRecord(summary), path);
    checkBackupFields(summary, ["steps", "activeEnergy", "distance", "sleepHours", "heartRateAvg"],
      value => Number.isFinite(value) && value >= 0, path);
  }
  requireBackupField(health.source == null || typeof health.source === "string", "health.source");
  requireBackupField(health.connection == null || isRecord(health.connection), "health.connection");
  return { ...health, summaries, connection: health.connection ?? null };
}

function validateBackupPage(page, path, { template = false, version = false } = {}) {
  const check = (ok, field) => requireBackupField(ok, `${path}.${field}`);
  const string = value => typeof value === "string";
  const boolean = value => typeof value === "boolean";
  const strings = value => Array.isArray(value) && value.every(string);
  const records = value => Array.isArray(value) && value.every(isRecord);
  const stringMap = value => isRecord(value) && Object.values(value).every(string);
  requireBackupField(isRecord(page), path);
  checkBackupFields(page, ["id", "name", "mode", "title", "text", "html", "focus", "mood", "stamp", "ink",
    "pageStyle", "pagePalette", "pageAccent", "pageIllustration"], string, path);
  checkBackupFields(page, ["bookmarked", "leftInk"], boolean, path);
  checkBackupFields(page, ["week", "drafts", "lastPageGroupByScope"], stringMap, path);
  checkBackupFields(page, ["modules", "habits", "metrics"], isRecord, path);
  checkBackupFields(page, template ? ["tags", "tasks", "fragments"] : ["tags"], strings, path);
  checkBackupFields(page, template ? ["bullets", "photos"] :
    ["tasks", "stickers", "photos", "bullets", "fragments", "versions", "strokes"], records, path);
  if (page.habits) checkBackupFields(page.habits, ["water", "sleep", "move", "read"], boolean, `${path}.habits`);
  if (page.metrics) checkBackupFields(page.metrics, ["energy", "stress", "sleep"], Number.isFinite, `${path}.metrics`);
  for (const module of Object.values(page.modules ?? {})) {
    check(isRecord(module), "modules");
    for (const [key, value] of Object.entries(module)) {
      check(key === "days" ? stringMap(value) : string(value) || Number.isFinite(value), `modules.${key}`);
    }
  }
  for (const field of template ? ["bullets", "photos"] : PAGE_ITEM_LISTS) {
    for (const [i, item] of (page[field] ?? []).entries()) {
      const where = `${path}.${field}[${i}]`;
      checkBackupFields(item, ["id", "name", "type", "text", "src", "photo", "className", "caption"], string, where);
      checkBackupFields(item, ["x", "y", "rotate", "scale"], Number.isFinite, where);
      checkBackupFields(item, ["fields"], stringMap, where);
      checkBackupFields(item, ["done"], boolean, where);
      if (["tasks", "bullets", "fragments"].includes(field)) requireBackupField(string(item.text), `${where}.text`);
    }
    if (!template) ensureListIds(page[field]);
  }
  if (template) {
    // Early templates did not always include empty lists. Applying them must
    // not fail halfway through filling a spread.
    for (const field of ["tasks", "bullets", "fragments", "photos", "tags"]) page[field] ??= [];
    page.name ||= page.title || "导入模板";
    page.title ??= page.name;
    page.focus ??= "";
    page.text ??= "";
    return;
  }
  if (Array.isArray(page.marks)) page.marks = { left: [], right: page.marks };
  checkBackupFields(page, ["marks"], isRecord, path);
  // Guard legacy pixel interpolation and canvas size calculations against
  // non-renderable coordinates, far outside any page in previous releases.
  const pixel = n => Number.isFinite(n) && Math.abs(n) <= 65536;
  for (const side of ["left", "right"]) {
    const strokes = page.marks?.[side];
    if (strokes === undefined) continue;
    check(records(strokes), `marks.${side}`);
    for (const stroke of strokes) {
      checkBackupFields(stroke, ["t", "c", "b"], string, `${path}.marks.${side}`);
      checkBackupFields(stroke, ["aspect", "s", "w", "smoothing"], Number.isFinite, `${path}.marks.${side}`);
      check(Array.isArray(stroke.p) && stroke.p.every(point =>
        Array.isArray(point) && point.length >= 2 && point.every(pixel)), `marks.${side}.p`);
    }
  }
  for (const stroke of page.strokes ?? []) {
    check(records(stroke.points) && stroke.points.every(point =>
      pixel(point.x) && pixel(point.y)), "strokes.points");
  }
  if (version) check(!page.versions?.length, "versions");
  const versions = new Set();
  for (const [i, snapshot] of (page.versions ?? []).entries()) {
    const where = `${path}.versions[${i}]`;
    validateBackupPage(snapshot.data, `${where}.data`, { version: true });
    checkBackupFields(snapshot, ["id", "kind", "savedAt"], string, where);
    if (!snapshot.id) snapshot.id = crypto.randomUUID();
    requireBackupField(!versions.has(snapshot.id), `${where}.id`);
    versions.add(snapshot.id);
  }
}

function validateBackupEntry(key, entry) {
  requireBackupField(validBackupDate(key), `日期 ${key}`);
  validateBackupPage(entry, key);
  const groups = entry.pageGroups === undefined ? [] : entry.pageGroups;
  requireBackupField(Array.isArray(groups), `${key}.pageGroups`);
  groups.forEach((page, index) => validateBackupPage(page, `${key}.pageGroups[${index}]`));
  // Some older files contain only the spreads and no copy of the active spread.
  const index = Number(entry.activePageGroup ?? 0);
  requireBackupField(Number.isInteger(index) && index >= 0 && index < Math.max(groups.length, 1), `${key}.activePageGroup`);
  restoreMissingPageFields(entry, groups[index]);
  normalizeEntry(entry, key);
  const ids = entry.pageGroups.map(page => page.id);
  requireBackupField(new Set(ids).size === ids.length, `${key}.pageGroups.id`);
}

function validateBackup(data, singleDay) {
  requireBackupField(isRecord(data), "JSON");
  // A portable backup must contain the original media, never another device's IDs.
  requireBackupField(collectMediaRefs(data).size === 0, "图片或手写仅含本机引用");
  if (singleDay) {
    requireBackupField(data.entry?.mode, "entry.mode");
    return validateBackupEntry(data.date, data.entry);
  }
  requireBackupField(data.version === 1, "version");
  requireBackupField(isRecord(data.entries), "entries");
  for (const key of ["selectedDate", "calendarFocusDate"]) {
    if (data[key] != null) requireBackupField(validBackupDate(data[key]), key);
  }
  data.health = normalizeStoredHealth(data.health);
  const strings = value => Array.isArray(value) && value.every(item => typeof item === "string");
  checkBackupFields(data, ["unlockedPacks", "customInkColors"], strings, "手帐");
  checkBackupFields(data, ["customTemplates", "trash"], Array.isArray, "手帐");
  checkBackupFields(data, ["ribbon", "binding", "backupSource"], isRecord, "手帐");
  const dateStamp = value => typeof value === "string" && Number.isFinite(Date.parse(value));
  checkBackupFields(data, ["partialBackupAt"], dateStamp, "手帐");
  if (data.backupSource) checkBackupFields(data.backupSource, ["partialAt"], dateStamp, "backupSource");
  for (const [key, entry] of Object.entries(data.entries)) validateBackupEntry(key, entry);
  for (const [i, template] of (data.customTemplates ?? []).entries()) {
    validateBackupPage(template, `模板[${i}]`, { template: true });
  }
  for (const [i, item] of (data.trash ?? []).entries()) {
    requireBackupField(isRecord(item) && validBackupDate(item.date) && Number.isFinite(Date.parse(item.deletedAt)),
      `最近删除[${i}]`);
    if (item.kind === "group") validateBackupPage(item.group, `最近删除.${item.date}`);
    else validateBackupEntry(item.date, item.entry);
  }
}
