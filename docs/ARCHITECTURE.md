# Architecture

How Reading Log works inside: where data lives, how screens are built, the rules behind
each feature, and why things are the way they are. Read [AGENTS.md](../AGENTS.md) first.

## Overview

```
index.html ──loads──▶ src/app.js (router + screens)
                         │
        ┌────────────────┼──────────────────────────────┬──────────────┐
        ▼                ▼                              ▼              ▼
   src/db.js        src/timer.js                  src/format.js   src/pwa.js ──▶ sw.js
   IndexedDB        localStorage                  src/resume.js
   books,           running session               src/habit.js
   sessions,        + its notes                   src/backup.js
   settings                                       (pure helpers)
```

- One page, many screens. `route()` reads `location.hash` and calls one view function.
  Each view fetches what it needs from `db.js`, then sets `app.innerHTML` with a template
  string and attaches event listeners. There is no virtual DOM and no global store.
- Views are re-rendered from data each time; nothing is cached in memory between screens,
  except `flash` (a one-time message) and the `tick` interval for running clocks.
- `src/format.js`, `src/resume.js`, `src/habit.js` and `src/backup.js` are pure functions with
  no browser APIs, which is why they can be tested with plain Node.

## Routes

| Hash | View function | Screen |
|---|---|---|
| `#/` | `home()` | Habit card, install card, start button, books, backup reminder |
| `#/start[/:bookId]` | `startView()` | Pick a book, confirm the start page |
| `#/reading` | `readingView()` | Running clock, "pick up from", quick notes, cancel |
| `#/finish` | `finishView()` | Ending page, minutes, notes, final thoughts, where I stopped |
| `#/habit` | `habitView()` | Streak, today vs goal, week bars, calendar, goal form, totals |
| `#/settings` | `settingsView()` | Backup download/share, restore preview, delete all |
| `#/book/new` | `bookForm()` | Add to library: type, title, unit, total/length, link |
| `#/book/:id` | `bookView()` | Progress, where you stopped, actions, journal |
| `#/book/:id/edit` | `bookForm(id)` | Edit details or delete an item |
| `#/log[/:bookId]` | `sessionForm(null, id)` | Log a past session by hand |
| `#/session/:id` | `sessionForm(id)` | Edit or delete a saved session |

Unknown hashes show home. The manifest's shortcuts open `#/start` and `#/habit`.

## Where data lives

### IndexedDB: database `reading-log`, version 2

Object stores are schemaless: records can gain fields without a migration, but every reader
must treat newer fields as optional.

**`books`** (key `id`). Every library item is stored here, whatever its type.

| Field | Type | Notes |
|---|---|---|
| `id` | string | `crypto.randomUUID()` |
| `type` | `"book"` \| `"article"` \| `"video"` \| `"podcast"`, optional | missing on items made before types; `typeOf()` infers it from `unit` (percent → article, time → video, else book) |
| `title` | string | required |
| `author` | string | may be empty (shown as "Channel or creator" for videos, "Show" for podcasts) |
| `unit` | `"page"` \| `"paragraph"` \| `"percent"` \| `"time"` | how progress is counted; `time` positions are **whole seconds** |
| `total` | number or null | optional; always `100` for `percent`; the length in seconds for `time` |
| `link` | string | `http(s)` URL or empty (physical books) |
| `createdAt`, `updatedAt` | ms timestamps | `saveBook()` sets `updatedAt` |

**`sessions`** (key `id`, index `bookId`)

| Field | Type | Notes |
|---|---|---|
| `id`, `bookId` | string | |
| `date` | `"YYYY-MM-DD"` | **local** date, never UTC |
| `startTime` | `"HH:MM"` or `""` | local time |
| `minutes` | number or null | null if not logged |
| `from`, `to` | whole numbers | `to >= from`; position in the item's unit (seconds for `time`) |
| `note` | string | "What did you think?" / "Final thoughts" |
| `notes` | array of `{ id, text, page, at }` | quick notes taken during the session; `page` is a position in the item's unit (seconds for videos) or null; `at` is a ms timestamp. Missing on sessions saved before that feature |
| `stopText` | string | "Where I stopped" as text |
| `stopLink` | string | or a pasted `http(s)` link (e.g. Chrome's "Copy link to highlight") |
| `startedAt` | ms timestamp, optional | exact start, only for sessions timed in the app |
| `createdAt`, `updatedAt` | ms timestamps | |

**`settings`** (key `key`): `{ key, value }`

| Key | Value |
|---|---|
| `dailyGoal` | minutes per day (1–600) or null |
| `lastBackupAt` | ms timestamp of the last download/share (not included in backups) |

### localStorage

All keys start with `reading-log:` because every GitHub Pages site of the owner shares the
origin `lalona.github.io`.

| Key | Value |
|---|---|
| `reading-log:active` | the running session: `{ bookId, startPage, startedAt, notes: [...] }` |
| `reading-log:timer` | legacy (step 2) `{ bookId, startedAt }`; still read by `getActive()` and migrated |
| `reading-log:install-dismissed` | `"1"` after "Not now" on the install card |

The running session lives in localStorage (not IndexedDB) because it must be read
synchronously on every screen and survive closing the app. It moves to IndexedDB as a
session only when the user finishes. `updateActive(startedAt, change)` refuses to write if
the session was finished or canceled in another tab (the `startedAt` no longer matches).

## Rules behind each feature

### Item types and units

| Type | Units offered (first is the default) | Wording | Continue |
|---|---|---|---|
| book | page, paragraph | Start reading · read | sentence link if it has a link |
| article | percent, page, paragraph | Start reading · read | sentence link |
| video | time | Start watching · watched | link at the second |
| podcast | time | Start listening · listened | link at the second where possible |

- Time is typed as `25` (minutes), `25:30` or `1:02:03`; `.`, `,` and spaces also work as
  separators because phone number keypads often lack `:` (`parseClock`). Shown as `25:30`
  (`formatClock`). Fields use `inputmode="decimal"`.
- `linkAtTime(url, seconds)`: YouTube `?t=1530s` (embeds `?start=`), Vimeo `#t=1530s`,
  video/audio files `#t=1530`; other sites unchanged, and the screen says which time to jump to.
- Changing the unit of an item that has sessions asks first: logged numbers are not converted.

### Progress

- The **current position** of an item is the `to` of its latest session in reading order:
  by `date`, then `startTime` (or, if empty, the time the session was logged), then
  `createdAt` (`currentPosition` / `byReadingOrder` in `format.js`). It's derived, never
  stored, so editing or deleting sessions keeps it right.
- Positions are shown with `pos(book, n)`: `p. 12`, `§12`, `12%` or `25:30`. Field labels use
  `unitOf(book).label` ("page", "paragraph", "position (%)", "time").
- A book is finished when its current position reaches `total`.

### Session lifecycle

1. **Start** (`startView`): start page = current position (0 if unread), editable.
   Only one running session at a time; a second start offers "Go to that session" or "Discard it".
2. **Reading** (`readingView`): clock from `startedAt`. Quick notes are saved into
   `reading-log:active` immediately, so reloads and closing the app keep them.
3. **Finish** (`finishView`): ending page must be a whole number, `>= start` and `<= total`.
   Equal is allowed (no progress, just notes). Minutes are prefilled from the clock and editable.
   Notes can still be edited. Saving writes one session, then clears the running session.
4. **Cancel/discard** at any point: confirm dialog mentions how many notes would be lost.
5. If the running session's book is deleted, the session is discarded with a message.

### Continue reading (`src/resume.js`)

- "Where I stopped" accepts text or a link. Text is cleaned (spaces, wrapping quotes).
- With a book link, `linkWithText(url, text)` builds `url#:~:text=...`. Up to 8 words match
  exactly; longer text becomes a range `text=first4,last4` so formatting differences in the
  middle don't break it. `-`, `,` and `&` are escaped. An existing `#section` is kept.
- A pasted link is stored as-is in `stopLink`; `textFromLink` reads the words back for display.
- If the page text changed, browsers just open the top of the page; the position is still there.

### Habit (`src/habit.js`)

- A **reading day** is any day with at least one session (minutes optional).
- **Current streak**: consecutive reading days ending today, or ending yesterday if today
  has no reading yet (the streak survives until the day ends).
- **Goal streak**: the same, counting only days with minutes `>= dailyGoal`.
- **Week** starts on the locale's first day (`Intl.Locale#getWeekInfo`; Sunday in en-US).
- **Calendar shade** (`level`): with a goal 1 = some, 2 = half the goal, 3 = goal met;
  without a goal 1 = under 15 min, 2 = under 30, 3 = 30 or more.
- All date math uses local `"YYYY-MM-DD"` strings and `addDays`, which is safe across
  daylight-saving changes.

### Backup (`src/backup.js`, `db.exportAll` / `db.importAll`)

File (`reading-log-backup-YYYY-MM-DD.json`):

```json
{ "app": "reading-log", "format": 1, "exportedAt": 1766170000000,
  "data": { "books": [...], "sessions": [...], "settings": [{ "key": "dailyGoal", "value": 20 }] } }
```

- `readBackup` refuses other files and newer formats, cleans every record field by field
  (`cleanBook`, `cleanSession`, `cleanNote`), drops invalid records and sessions whose book
  is missing, drops non-`http(s)` links, and reports how many were skipped.
- **Merge** (`mergeData`): nothing local is deleted; for records in both, the higher
  `updatedAt` wins; local settings win unless missing.
- **Replace**: clears books and sessions, then writes the backup.
- `importAll` runs in one transaction: everything is saved or nothing is.

### Offline and install (`sw.js`, `src/pwa.js`)

- The service worker caches the app shell (`SHELL`) on install.
- Fetches for the app's own files are **network first** with a 3.5 s timeout, then the
  cache. So online users always get the latest deploy, and offline users get the last copy.
  `CACHE` only needs bumping to clean old caches or when `SHELL` changes.
- Requests to other sites (book links) are not touched.
- `keepDataSafe()` calls `navigator.storage.persist()`; Chrome usually grants it to installed apps.
- The install card uses Chrome's `beforeinstallprompt`; iPhones get "Add to Home Screen" steps.

## UI conventions

- **Colors** (in `styles.css` `:root`, with a dark version): burgundy `--band #5b1023`,
  gold `--gold #f2b705` for primary buttons and bars, `--accent #7d1832` for emphasis,
  `--card` and `--line` for surfaces. Headings use Georgia; body uses the system font.
- **Buttons**: `.btn`, `.btn.primary` (gold), `.btn.danger` (red text), `.btn.small`.
- **Forms**: `<form class="form" novalidate>`, labels wrap their input, optional parts in
  `<small>`, errors in `<p class="error" role="alert">`. Validate in JavaScript.
- **Numbers from inputs**: `wholeNumber(value)` returns null (empty), NaN (invalid) or the number.
- **After an action**: set `flash = "..."`, then `go("#/somewhere")`.
- **Destructive actions** use `confirm()` and say what will be lost.
- `[hidden]` is forced to `display: none !important` so it beats layout rules like `.form label`.

## Decisions and why

| Decision | Why |
|---|---|
| No build step or framework | The owner edits files directly; GitHub Pages serves them as-is |
| Data only on the device | No accounts, no server costs, private by default; backups cover moving phones |
| Progress derived from sessions | One source of truth; edits and deletions can't make it wrong |
| Running session in localStorage | Synchronous, survives closing the app, separate from saved data |
| Network-first service worker | Updates show up right away; no stale app after a deploy |
| Text fragments for "where I stopped" | Works on any public page without extensions; degrades gracefully |
| Percent unit with total 100 | Articles have no page numbers; keeps habit and progress math the same |
| Hash routes | Static hosting can't rewrite paths; deep links work offline |
| Items stay in the `books` store | Renaming stored names would break old data and backups; only the UI says "library" |
| Time stored as seconds | Same whole-number math as pages: progress, deltas, validation, backups |
