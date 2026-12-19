# Changelog

All changes are on `main` and deploy to https://lalona.github.io/reading-log/ automatically.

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
