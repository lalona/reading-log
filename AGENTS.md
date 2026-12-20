# Reading Log: guide for agents and developers

Start here if you are a new chat, coding agent or developer picking up this project.
It tells you what the app is, how it's built, how to test and ship a change, and the rules
that keep users' data safe. Details live in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
and [docs/TESTING.md](docs/TESTING.md).

## What it is

A personal reading journal and habit tracker that runs in the browser and installs on a
phone as an app (PWA). The library holds four **types** of items: books, articles / web
pages, videos and podcasts. The owner reads books, long web pages (for example the Vatican's
*Compendio de la Doctrina Social de la Iglesia*, counted by its 583 numbered paragraphs),
articles and watches talks, mostly on an Android phone with Chrome.

In the code and data an item is still called a "book" (`books` store, `bookId`, `bookView`,
`#/book/:id`). Only the screens say "library" / "item". Don't rename the stored names: old
data and backups depend on them.

The app has three tabs: **Read** (library and sessions), **Write** (a notebook of topics)
and **Habit** (reading and writing streaks). Finished items can be moved to an **Archive**
(`archivedAt` on the item): they leave Home and the Start/Log pickers but keep their journal,
still count in the habit, can still be cited, and can be brought back.

The core loop: **Start reading / watching / listening** (pick an item, the start position is
prefilled) → a clock runs, and they can add quick notes → **Finish** (ending position, final
thoughts, and for text "where I stopped", the last sentence read, which becomes a link back
to that spot; for videos and podcasts the ending time itself becomes a link that opens at that second).
On top of that: a journal per book, habit tracking (streak, daily goal, calendar), offline
use, and backup files.

**Writing:** topics (a simple list), each with entries (Thought, Note or Draft) written in an
editor that autosaves. Entries can cite sources from the library (item + position + quote),
and any reading note, final thought or "where I stopped" quote can be sent to a topic.
Words added count toward a writing streak on the Habit tab. Topics export as Markdown.

- Live site: https://lalona.github.io/reading-log/
- Repo: https://github.com/lalona/reading-log (deploys from `main` via GitHub Pages)
- The owner writes in English and reads in Spanish. UI text is English.

## Ground rules

1. **No build step, no dependencies.** Plain HTML, CSS and JavaScript ES modules, served as
   static files. Don't add a bundler, framework or npm packages for the app itself.
2. **Data stays on the device.** Books, sessions and settings are in IndexedDB; the running
   session is in localStorage. There is no server. Never send user data anywhere.
3. **Never lose user data.** Any change to stored data must keep old data loading
   (see "Checklist for common changes" below). Users only have what's on their phone plus backups.
4. **Escape everything the user typed** before putting it in HTML: use `esc()` from
   `src/format.js` in every template string. Only allow `http(s)` links (`safeLink`, `isLink`).
5. **Relative paths only** (`./src/app.js`, not `/src/app.js`). The site is served from
   `/reading-log/`, not the domain root.
6. **Prefix any new localStorage key with `reading-log:`.** All of the owner's GitHub Pages
   sites share the origin `lalona.github.io`, so storage is shared between them.
7. **Phone first.** Check every screen at 390 px wide, in light and dark mode. Tap targets
   at least 44 px. Inputs 16 px or larger (iOS zooms smaller ones).
8. **Keep tests passing** and add checks for new behavior.

## Project map

| Path | What it is |
|---|---|
| `index.html` | App shell: head tags, `#app` container, offline notice, loads `src/app.js` |
| `styles.css` | All styles. Color tokens at the top, sections per screen |
| `src/app.js` | Router and every screen (render functions that write `app.innerHTML`) |
| `src/db.js` | IndexedDB: books, sessions, settings; backup export/import |
| `src/format.js` | Escaping, dates, item types (`TYPES`, `typeOf`), units (pages, paragraphs, percent, time), progress helpers |
| `src/timer.js` | The running session in localStorage, with its in-session notes |
| `src/resume.js` | "Where I stopped" → text-fragment links (`#:~:text=`); `linkAtTime` for videos and podcasts |
| `src/habit.js` | Streaks, weeks, month grid, calendar shading (pure functions) |
| `src/backup.js` | Backup file format: build, validate, merge (pure functions) |
| `src/fields.js` | Position inputs shared by every screen (`posAttrs`, `readPos`, `posValue`, `setPosInput`, `wholeNumber`) |
| `src/writing.js` | Writing helpers: word counts, source labels, Markdown export (pure functions) |
| `src/write.js` | Write tab screens: topics, topic, editor with autosave, Send to a topic. Gets shared UI from `app.js` via `uiKit()` |
| `src/pwa.js` | Service worker registration, install prompt, persistent storage |
| `sw.js` | Service worker: network first, cached copy when offline |
| `manifest.webmanifest`, `icons/` | Install metadata and icons (`icons/*.svg` are the sources) |
| `tests/` | Node unit tests (`*.test.mjs`), browser tests (`e2e/`), `run_all.py` |
| `docs/` | Architecture and testing docs |

## Run, test, ship

```sh
python3 -m http.server 8000          # then open http://localhost:8000
python3 tests/run_all.py --unit      # fast: Node unit tests (no install needed)
python3 tests/run_all.py             # everything, including browser tests (needs Playwright)
git push origin main                 # deploys; live in about a minute
```

The site is public and deploys on every push to `main`, so only push working code.
Ask the owner before pushing if they haven't asked for the change to go live.

## Checklist for common changes

**Adding a screen.** Add a route in `route()` in `src/app.js` (and to the route list comment
at the top), write an `async function fooView()` that sets `app.innerHTML` using `header()`,
link to it with `href="#/foo"`. Show messages after an action with `flash = "..."` then `go(...)`.

**Adding a writing screen.** Put it in `src/write.js` as `export async function fooView(ui, ...)`,
using `ui.header`, `ui.go`, `ui.setFlash`, and route to it in `route()` in `app.js`.
The editor must keep `pendingFlush` set while it has unsaved text: `route()` awaits
`W.flushPending()` before changing screens, so text is never lost on navigation.

**Adding a field to a book or session.** Objects in IndexedDB are schemaless, so no database
migration is needed, but you must:
1. Treat the field as optional when reading (old records won't have it).
2. Add it to `cleanBook` / `cleanSession` (or `cleanTopic` / `cleanEntry`) in `src/backup.js`, or **backups will drop it**.
3. Add it to the data model in `docs/ARCHITECTURE.md` and a check in `tests/backup.test.mjs`.

**Adding an item type.** Add it to `TYPES` in `src/format.js` (label, noun, units, wording),
to `TYPES` in `src/backup.js`, to `LINK_HINTS` in `src/app.js`, and check the type picker on a
phone (it's a 2-column grid). A new unit also needs `UNITS` in both files, input handling in
`posAttrs` / `readPos` / `posValue`, and tests.

**Adding a new object store or index.** Bump `DB_VERSION` in `src/db.js` and create it in
`onupgradeneeded` with an `if (!db.objectStoreNames.contains(...))` guard, never by
deleting stores. Include it in `exportAll`, `importAll`, `deleteEverything` and the backup format.

**Adding a new file the app loads.** Add it to `SHELL` in `sw.js` so it works offline, and
bump `CACHE` (for example `reading-log-v5` → `v6`).

**Changing the backup format.** Bump `FORMAT` in `src/backup.js` and keep reading every older
format. A backup made today must restore in every future version.

**Changing the running-session shape** (`reading-log:active`). Keep `getActive()` able to read
the old shape; a session may be running on the phone while the new version loads.
See how the step-2 `reading-log:timer` key is still migrated.

## Current status

All six planned steps are done, plus item types and the writing module (see the roadmap in
[README.md](README.md) and [CHANGELOG.md](CHANGELOG.md)): books and sessions, the start →
reading → finish flow with in-session notes, continue-reading links and a percent unit for
articles, habit tracking, install and offline, backup and restore, these docs, videos and
podcasts tracked by time, Write: topics, entries, sources, Send to a topic, writing streak,
and the Archive for finished items.

Ideas the owner has mentioned or that came up, not built yet:
- Sync between devices (would need an account or a storage service; today it's backup files)
- Daily reading reminders (push notifications need a server, or use Android alarms)
- Android share target: share an article or a highlight link from Chrome straight into the app
- Optional screenshot attached to a note
- A per-book "notes" export (topics already export to Markdown)
- Topics inside topics (the owner chose a simple list for now)
- A daily writing goal in words (today only the streak and word counts exist)

## Working with the owner

- They test on their phone right after a push, so say what to check and where.
- They like plans before big changes and clear notes on edge cases.
- Explain changes in plain words; they are building this to learn as well as to use it.
