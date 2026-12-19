# Reading Log

A simple reading journal and habit tracker that runs in the browser and installs on your phone like an app.

You log each reading session: which book, from page → to page, when you read and for how long, and a note on what you thought. The app turns those sessions into a journal for each book and a picture of your reading habit.

Live site (once GitHub Pages is on): https://lalona.github.io/reading-log/

## What it stores

| Item | Fields |
|---|---|
| Book | title, author, total pages, link (optional, for e-books) |
| Session | book, date, start time, minutes read, from page, to page, note |

Current page, pages read, streak and weekly minutes are calculated from the sessions. "From page" fills in automatically from where your last session ended.

## Screens

1. **Home**: a "Start reading" button, the session in progress, the books you're reading
2. **Start → Reading → Finish**: pick a book and confirm the start page (it fills in from where you left off), read with a running clock, then enter the ending page and an optional note. While reading you can add quick notes, each with a timestamp and an optional page, and edit or delete them; they're saved with the session. You can cancel at any point without saving.
   **Log a past session**: a form for reading you already did
3. **Book**: progress, plus every session and its note, which becomes your journal for that book
4. **Habit**: calendar of reading days, streak, daily goal in minutes
5. **Settings**: export and import a backup file

## How it's built

- Plain HTML, CSS and JavaScript, with no build step
- Data saved on the device with IndexedDB, plus a JSON backup you can export
- Installable and usable offline as a PWA (web app manifest + service worker)
- Hosted on GitHub Pages from the `main` branch

## Roadmap

- [x] **Step 1:** repo, GitHub Pages, a first page live
- [x] **Step 2:** books, session logging, and the start → reading → finish flow
- [ ] **Step 3:** habit tracking: minutes, streak, calendar, daily goal
- [ ] **Step 4:** PWA: install to home screen, offline
- [ ] **Step 5:** backup export and import
- [ ] **Later:** sync between devices, daily reminders

## Run it locally

No build needed. From the repo folder:

```sh
python3 -m http.server 8000
```

Then open http://localhost:8000.
