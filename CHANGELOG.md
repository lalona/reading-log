# Changelog

All changes are on `main` and deploy to https://lalona.github.io/reading-log/ automatically.

## Archive (2026-12-20)
- "Move to archive" on an item's page (suggested once it's finished); Archive (N) link on Home
- Archived items leave Home and the Start / Log pickers; "Bring back to active" from the
  Archive screen or the item's page
- Archived items keep their journal, count in the habit, can be cited when writing, and are backed up

## Writing (2026-12-19)
- New tabs: Read · Write · Habit
- Write: topics (simple list), entries as Thought, Note or Draft, in an editor that saves as you type
- Sources: cite an item from the library at a position, with a quote; links back to it
- "To a topic": send quick notes, final thoughts and "where I stopped" quotes from reading
- Habit: writing streak, words today and this week, writing dots on the calendar, line on the home card
- Export a topic as Markdown
- Database version 3; backup format 2 includes writing (format 1 backups still restore)

## Item types: books, articles, videos, podcasts (2026-12-19)
- Library items have a type, picked when adding: Book, Article / web page, Video, Podcast / audio
- Videos and podcasts track progress by time (type `25`, `25:30` or `1:02:03`)
- "Continue watching / listening" opens YouTube, Vimeo and media files at the second you stopped
- Quick notes can be tagged with a time; wording matches the type (Start watching, Watching for…)
- "Your books" is now "Your library"; cards show the type
- Fix: a session logged by hand today without a start time now counts as the latest one

## Step 6 — Documentation (2026-12-19)
- `AGENTS.md` (and `CLAUDE.md`, which imports it): project guide, ground rules, checklists
- `docs/ARCHITECTURE.md`: routes, data model, storage keys, feature rules, decisions
- `docs/TESTING.md`; browser tests moved into the repo (`tests/e2e/`) with `tests/run_all.py`
- Offline notice now rechecks the connection on every screen change

## Step 5 — Backup and restore (2026-12-19)
- Backup & settings screen: download or share a JSON backup; last backup date
- Restore with a preview: add to what's here (merge) or replace everything
- Damaged files and records are refused or skipped; unsafe links dropped
- Delete all data (two confirmations); home reminder after 14 days without a backup

## Step 4 — Install and offline (2026-12-19)
- App icon, web app manifest with shortcuts, install card (Android) and steps (iPhone)
- Service worker: network first with cached fallback; full use offline
- Offline notice; persistent storage request

## Step 3 — Habit tracking (2026-12-19)
- Habit screen: streak, longest streak, goal streak, today vs daily goal, week bars,
  monthly calendar with day details, all-time totals; habit card on home
- Settings store in IndexedDB (database version 2)

## Continue reading and articles (2026-12-19)
- "Where I stopped": the last sentence read becomes a text-fragment link that opens the
  page at that sentence; Chrome "Copy link to highlight" links accepted
- New "Percent (articles)" unit

## In-session notes (2026-12-19)
- Quick notes while reading, with time and optional page; edit, delete; saved with the session
- Cancel and discard warn how many notes would be lost

## Session flow (2026-12-19)
- Start reading → running clock → finish with ending page and note; cancel anywhere
- Start page prefilled from where you left off; validation; one session at a time
- Manual form renamed "Log a past session"

## Step 2 — Books and sessions (2026-12-19)
- Books (pages or paragraphs, optional total and link), session logging, journal per book
- IndexedDB storage, hash routing

## Step 1 — Setup (2026-12-19)
- Repository, GitHub Pages, first page
