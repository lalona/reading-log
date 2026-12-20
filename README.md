# Reading Log

A simple reading journal and habit tracker that runs in the browser and installs on your phone like an app. Track books, articles, videos and podcasts, and write about what you read in a notebook of topics.

You log each reading session: which book, from page → to page, when you read and for how long, and a note on what you thought. The app turns those sessions into a journal for each book and a picture of your reading habit.

Live site (once GitHub Pages is on): https://lalona.github.io/reading-log/

## What it stores

| Item | Fields |
|---|---|
| Library item | type (book, article, video, podcast), title, author, counted by pages, paragraphs, percent or time, total or length, link (optional) |
| Session | book, date, start time, minutes read, from, to, notes along the way, final note, where I stopped |

Current page, pages read, streak and weekly minutes are calculated from the sessions. "From page" fills in automatically from where your last session ended.

## Screens

1. **Home**: a "Start reading" button, the session in progress, the books you're reading
2. **Start → Reading → Finish**: pick a book and confirm the start page (it fills in from where you left off), read with a running clock, then enter the ending page and an optional note. While reading you can add quick notes, each with a timestamp and an optional page, and edit or delete them; they're saved with the session. You can cancel at any point without saving.
   **Log a past session**: a form for reading you already did
3. **Book**: progress, plus every session and its note, which becomes your journal for that book
4. **Habit**: your streak (any session counts; it stays alive until today ends), today's minutes against a daily goal, this week's minutes by day, a monthly calendar shaded by minutes (tap a day to see its sessions) and all-time totals
5. **Write**: topics, each with thoughts, notes and drafts; cite sources from your library; send reading notes to a topic; export a topic as Markdown
6. **Backup & settings**: download or share a backup file, restore one (add to what's here, or replace everything) after a preview, delete all data. The home screen reminds you if you haven't backed up in 14 days.

## Continue reading where you stopped

When you finish a session you can paste the last sentence you read into **Where I stopped**. If the book has a link, the app builds a [text fragment](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment/Text_fragments) link (`…#:~:text=…`), so **Continue reading** opens the page scrolled to that sentence and highlighted. You can also paste a link from Chrome's "Copy link to highlight". If the page's text changes, the link simply opens the top of the page, and your % or page number is still there.

## How it's built

- Plain HTML, CSS and JavaScript, with no build step
- Data saved on the device with IndexedDB, plus a JSON backup you can export
- Installable and usable offline as a PWA: `manifest.webmanifest` + `sw.js`
  - The service worker is network-first: online you always get the newest files, offline it uses the saved copy
  - **When you add a new file the app needs, add it to `SHELL` in `sw.js`** so it's available offline
- Asks the browser to keep the data even when the phone is low on space (`navigator.storage.persist`)
- Hosted on GitHub Pages from the `main` branch

## Roadmap

- [x] **Step 1:** repo, GitHub Pages, a first page live
- [x] **Step 2:** books, session logging, and the start → reading → finish flow
- [x] **Step 3:** habit tracking: streak, daily goal, this week, monthly calendar
- [x] **Step 4:** installable app with icon, works offline
- [x] **Step 5:** backup: download or share a file, restore (merge or replace), delete all data
- [x] **Step 6:** documentation so a new chat, agent or developer can pick up the project and make changes safely
- [x] **Item types:** books, articles, videos and podcasts
- [x] **Writing:** topics, entries, sources, writing streak
- [x] **Archive:** move finished items out of Home, bring them back any time
- [ ] **Later:** sync between devices, daily reminders

## Install it on your phone

- **Android (Chrome):** open the site and tap **Install** on the home screen card, or use Chrome's menu → **Add to Home screen**.
- **iPhone (Safari):** tap **Share → Add to Home Screen**.

Long-press the icon for shortcuts to **Start reading** and **Your reading habit** (Android).

## Run it locally

No build needed. From the repo folder:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Tests

```sh
python3 tests/run_all.py --unit   # Node unit tests, no install needed
python3 tests/run_all.py          # plus browser tests (needs Playwright)
```

See [docs/TESTING.md](docs/TESTING.md).

## For developers and AI agents

- [AGENTS.md](AGENTS.md): start here. What the app is, ground rules, how to make common changes safely
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): routes, data model, storage, how each feature works, decisions
- [docs/TESTING.md](docs/TESTING.md): unit and browser tests
- [CHANGELOG.md](CHANGELOG.md): what changed in each step
