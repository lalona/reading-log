# Testing

Two kinds of tests, both run by one command:

```sh
python3 tests/run_all.py          # unit + browser tests
python3 tests/run_all.py --unit   # only the unit tests (seconds, no install)
```

## Unit tests (Node)

`tests/*.test.mjs` test the pure modules directly. They need only Node (any recent version).

| File | Covers |
|---|---|
| `habit.test.mjs` | date math across years, leap days and DST; streaks; goal streak; weeks; month grid; calendar levels |
| `resume.test.mjs` | building text-fragment links, escaping, ranges for long text, reading pasted links |
| `format.test.mjs` | time input and display, item types, positions, reading order for sessions without a start time |
| `writing.test.mjs` | word counts (accents, punctuation), only-growth counting, source labels, Markdown export, file names |
| `backup.test.mjs` | round trip, refusing wrong/newer/damaged files, cleaning bad records and links, merge rules |

Run one: `node tests/habit.test.mjs`. Each prints `ok`/`FAIL` lines and exits non-zero on failure.

## Browser tests (Playwright)

`tests/e2e/test_*.py` drive the real app in Chrome at phone size (390×844), in the
`America/Denver` time zone, with a fresh browser profile. Each suite starts its own static
server on a free port, so they don't interfere.

| File | Covers |
|---|---|
| `test_session_flow.py` | start → reading → finish, validation, cancel/discard, one session at a time, in-session notes (add, edit, delete, reload), editing past sessions, deleted book, old timer migration |
| `test_continue_reading.py` | percent unit, "Where I stopped", the Continue reading link actually scrolling a long page to the sentence, pasted highlight links, physical books |
| `test_habit.py` | seeded history → streak, longest streak, goal streak, today vs goal, calendar shading and day details, home card |
| `test_offline.py` | served under `/reading-log/` like GitHub Pages: manifest, installability, service worker control, a full session with no network, deep links offline |
| `test_media.py` | videos and podcasts: type picker, time fields and validation, notes at a time, Continue watching link at the second, sites that can't start at a time, switching items in the session form, unit-change warning |
| `test_writing.py` | tabs, topics, editor autosave (reload, flush on leaving), word counts for the habit, kinds, sources, moving entries, empty entries, Send to a topic from the journal and a running session, Markdown export, writing streak and calendar, backup and merge of writing |
| `test_archive.py` | finished items suggest archiving, Home/Start/Log hide archived items, archive list, bring back from the page or the list, no archiving during a session, everything archived, still citable, habit and backup keep them |
| `test_backup.py` | download a backup and check its contents, delete all, refuse bad files, restore, merge without duplicates, cancel and confirm replace |

Setup:

```sh
pip install playwright
python3 -m playwright install chromium     # or set CHROME_PATH=/usr/bin/google-chrome
cd tests/e2e && python3 test_habit.py      # run one suite
```

`tests/e2e/helpers.py` has the shared pieces: `serve()` (static server, optionally under a
path prefix), `Suite` (checks, page errors, dialog answers) and `SEED` (two books and ten
sessions over five weeks, relative to today).

Writing a check:

```python
s.check(await pg.input_value("input[name=start]") == "19", "next session starts where you left off")
```

A suite also fails if the page throws any JavaScript error.

Tips:
- `confirm()` dialogs: pass `dialogs = {"accept": True}` to `s.new_page` and flip
  `dialogs["accept"]` to test "No". Messages are in `dialogs["log"]`.
- Text selectors can match hints that quote button labels; prefer `button:has-text('…')` or ids.
- An open DevTools (CDP) session can stop offline emulation from working; detach it first.

## Checking by hand on a phone

After a deploy, on the phone: refresh once (or reopen the installed app), then try the
screen you changed in light and dark mode. Chrome's `chrome://inspect` from a computer can
debug the phone over USB.
