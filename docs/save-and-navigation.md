# Navigation and Saving

## Interface responsibilities

The sidebar holds the notebook switcher, records, calendar and settings.
The top row handles dates, scope and search. The editing row contains writing,
photo, material and layout tools. The footer reserves its own space below the
paper for navigation, continuations, tasks, bookmarks and save status. The
left/right switch appears when only one sheet is visible.

`marks.js` handles input on both pages. The undo buttons stay outside the
scrolling pen tray. Smoothing belongs to the individual stroke, so adjusting
the slider leaves earlier handwriting unchanged. `ink.js` replays older
bitmap and vector canvases.

## Startup and screen cover

The shell stays inert until the journal finishes binding its controls. A failed
script load shows a retry dialog. The release bundle and its worker use a
separate cache from the source build. Updates apply on the next navigation
so a worker activation never forces a reload while the user is writing.

Alt+Shift+H and the 暂时遮住 controls open a modal over the current notebook.
Only 继续书写 dismisses it. This hides the page visually without authenticating
the reader or encrypting any data.

## Save Contract

- An edit immediately enters the pending state. After a 180 ms pause, a write
  is queued for idle time with an 800 ms timeout. A separate 2 s timer starts
  at the first pending edit so continuous typing cannot keep postponing a save.
  Background throttling and asynchronous media writes can delay completion.
- Only a successful localStorage write changes the indicator to saved.
- The successful timestamp is serialized with the data, never advanced on failure.
- Ctrl/Cmd+S captures the current form and writes immediately. The Save button
  is hidden while saving works (autosave makes it redundant, as in Notes and
  Pages) and appears as Retry after a failed write.
- Failure leaves an enduring status and Retry action. The memory copy remains
  available for retry or the existing full JSON export.
- Closing a page with pending changes attempts a final write. On failure, the
  browser's standard unsaved-changes confirmation is requested.
- Unchanged blur and backgrounding with no pending edits do not trigger a write.

Storage is local to the current browser/origin. It is not cloud synchronization
and cannot survive clearing that browser's site data without a separate backup.

## Media Storage

- Photo data URLs, legacy ink images and handwriting stroke arrays larger than
  2 KB are written to the `openpages-media` IndexedDB store, keyed by a content
  hash. localStorage keeps the journal with `opmedia:v1:<id>` references.
- Media is written first; the localStorage save follows only after it is stored,
  so a reference never points at missing media. Until then the indicator stays
  on saving and closing the page asks for confirmation.
- On launch, references are resolved before the first render. If media is
  missing, avoid overwriting the original. Exporting the readable content
  requires confirmation and marks the file as a partial backup. Retain the
  most recent complete backup.
- Inline media from older versions moves to IndexedDB on the first launch.
- Media no longer referenced by the last successful save is deleted 8 seconds
  after that save. Cleanup is skipped for the session if media could not be read.
- Without IndexedDB, the previous inline format is used unchanged.
- A stored journal that cannot be parsed is copied to
  `openpages.state.v1.unreadable-<time>` instead of being deleted.

## Page Turns

A turn lasts 460ms (400ms on narrow screens), driven by one CSS variable for all
layers. Navigation is never refused during a turn: a new tap settles the
current turn (its final content is applied at once) and continues, and taps in
quick succession switch without animation.

## Deleting and Undo

Deleting a page asks no confirmation. The page moves to 最近删除 and the toast
offers 撤销 for 8 seconds (paused while hovered or focused), which puts it back
at its original position.

## Recently Deleted

Deleting a page moves it to `state.trash` for 30 days. Restoring returns it to
its original date: it replaces a blank page there, otherwise it is added as a
new page group. Trash is included in JSON backups.

## Several Windows

Tabs and the installed PWA of the same origin share one journal. Every save
carries `lastSavedAt`; each window remembers the revision it last read or wrote.

- When another window saves, the `storage` event delivers the new journal. Its
  media is loaded from IndexedDB first, then this window adopts it while keeping
  its own selected date. If the page shown here changed, it is reloaded with a
  notice.
- Edits are compared with the last common snapshot by date and spread ID.
  Edits to separate spreads can coexist. When both windows changed the same
  existing spread differently, the other version is kept as a continuation.
  Drafts merge by field. Conflicting drafts also get a separate spread.
- Before every write the stored revision is compared again, so a window that
  missed the event (frozen in the background) merges instead of overwriting.
  Returning to a window (`visibilitychange`, `pageshow`) also checks.
- Media cleanup never deletes an item referenced by the journal currently in
  localStorage, even if this window has not seen that save.

These checks only cover changes visible to the writing window. A read and a
write to localStorage do not form an atomic cross-window transaction.

## Page History

Each page group keeps `versions`:

- `auto`: the content before the first edit of a written page, at most once
  every 30 minutes per page. The 6 most recent are kept, each for 30 days.
- `manual`: saved from the save details or the Plus panel; the last 12 are kept.
- `restore`: the content just before a restore, so a restore can be undone.

A version captures the current spread, including paper, text, lists, photos,
stickers and handwriting. Restoring keeps the current bookmark, unsubmitted
drafts and version list. Fields absent in an older version stay unchanged.
Manual and pre-restore snapshots share a limit of 12. Open 本页历史 in the
save details to review them.

## Cover

`coverDisplay` defaults to `always`. Options also include `daily` (first launch
each day) and `never`. The last opening day is stored per device in
`openpages.cover.openedOn`, outside the journal and its backups.

## Verification

`node --test tests/*.test.mjs` covers save transitions, failed writes, retry,
timestamps, shortcut dispatch, unload handling, unchanged blur, journal indexing,
several-window merges, page history, cover display,
linked plans, responsive handwriting ratios and offline resource lookup.

Browser checks use a separate local test origin, not the user's journal data.
