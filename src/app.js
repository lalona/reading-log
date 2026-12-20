import * as db from "./db.js";
import {
  esc, todayISO, nowTime, formatDate, formatTime, formatMinutes,
  unitOf, pos, isPercent, isTime, tooFar, byReadingOrder, currentPosition, percent, safeLink,
  TYPES, typeOf, typeInfo, formatClock, parseClock, durationWords,
} from "./format.js";
import { stopOf, stopFields, stopFieldValue, opensAtTime } from "./resume.js";
import { makeBackup, backupFileName, readBackup, mergeData } from "./backup.js";
import { registerServiceWorker, keepDataSafe, installOffer, promptInstall, dismissInstall, onInstallChange } from "./pwa.js";
import { addDays, dayTotals, streaks, goalStreak, weekStartDay, weekOf, monthGrid, level, sumMinutes } from "./habit.js";
import { POS_TIME_ATTRS, POS_NUM_ATTRS, posAttrs, posValue, readPos, TIME_HELP, totalText, setPosInput, wholeNumber } from "./fields.js";
import * as W from "./write.js";
import { countWords } from "./writing.js";
import { getActive, startActive, updateActive, clearActive, elapsedMs, elapsedMinutes, formatElapsed } from "./timer.js";

const app = document.getElementById("app");
let tick = null;
let flash = ""; // one-time message shown on the next screen

const go = (hash) => {
  if (location.hash === hash) route();
  else location.hash = hash;
};

// ---------- Routing ----------
// #/                  home
// #/start[/:bookId]   start a reading session
// #/reading           the session in progress
// #/finish            finish the session: ending page and note
// #/habit             streak, daily goal, week and calendar (reading and writing)
// #/write             writing: topics
// #/topic/:id         a topic and its entries
// #/entry/new[/:topicId], #/entry/:id   the writing editor (autosaves)
// #/send              send a reading note to a topic
// #/settings          backup (export, import), delete all data
// #/archive           finished items, with "Bring back to active"
// #/book/new          add a book
// #/book/:id          a book and its journal
// #/book/:id/edit     edit a book
// #/log[/:bookId]     log a past session by hand
// #/session/:id       edit a session

async function route() {
  syncOnline();
  clearInterval(tick);
  tick = null;
  const h = location.hash || "#/";
  let m;
  try {
    await W.flushPending(); // an open editor saves before the screen changes
    window.scrollTo(0, 0);
    if (h === "#/write") return await W.writeView(uiKit());
    if ((m = h.match(/^#\/topic\/([\w-]+)$/))) return await W.topicView(uiKit(), m[1]);
    if ((m = h.match(/^#\/entry\/new(?:\/([\w-]+))?$/))) return await W.entryView(uiKit(), null, m[1]);
    if ((m = h.match(/^#\/entry\/([\w-]+)$/))) return await W.entryView(uiKit(), m[1]);
    if (h === "#/send") return await W.sendView(uiKit());
    if ((m = h.match(/^#\/start(?:\/([\w-]+))?$/))) return await startView(m[1]);
    if (h === "#/reading") return await readingView();
    if (h === "#/finish") return await finishView();
    if (h === "#/habit") return await habitView();
    if (h === "#/settings") return await settingsView();
    if (h === "#/archive") return await archiveView();
    if (h === "#/book/new") return await bookForm();
    if ((m = h.match(/^#\/book\/([\w-]+)\/edit$/))) return await bookForm(m[1]);
    if ((m = h.match(/^#\/book\/([\w-]+)$/))) return await bookView(m[1]);
    if ((m = h.match(/^#\/log(?:\/([\w-]+))?$/))) return await sessionForm(null, m[1]);
    if ((m = h.match(/^#\/session\/([\w-]+)$/))) return await sessionForm(m[1]);
    return await home();
  } catch (err) {
    console.error(err);
    app.innerHTML = `${header("Reading Log")}<main class="wrap"><p class="error">Something went wrong: ${esc(err.message)}</p><a class="btn" href="#/">Back home</a></main>`;
  }
}

// Offline notice: the app keeps working, this just lets you know.
const offlinePill = document.getElementById("offline");
function syncOnline() { if (offlinePill) offlinePill.hidden = navigator.onLine; }
for (const ev of ["online", "offline", "pageshow", "focus"]) addEventListener(ev, syncOnline);
syncOnline();

addEventListener("hashchange", route);
route();
registerServiceWorker();
keepDataSafe();


// The install card on the home screen updates when Chrome makes installing possible.
onInstallChange(() => {
  const slot = document.getElementById("installSlot");
  if (slot) renderInstall(slot);
});

function renderInstall(slot) {
  const offer = installOffer();
  if (!offer) return (slot.innerHTML = "");
  slot.innerHTML = offer === "button"
    ? `<div class="install">
        <div><b>Install Reading Log</b><span>Opens from your home screen like an app and works without internet.</span></div>
        <div class="row"><button type="button" class="btn primary" id="installBtn">Install</button><button type="button" class="btn" id="installLater">Not now</button></div>
      </div>`
    : `<div class="install">
        <div><b>Add Reading Log to your home screen</b><span>In Safari, tap the Share button, then "Add to Home Screen". It will open like an app and work without internet.</span></div>
        <div class="row"><button type="button" class="btn" id="installLater">Got it</button></div>
      </div>`;
  slot.querySelector("#installBtn")?.addEventListener("click", async () => {
    if (await promptInstall()) slot.innerHTML = "";
  });
  slot.querySelector("#installLater").addEventListener("click", () => dismissInstall());
}

// ---------- Shared pieces ----------

// tab: "read" | "write" | "habit" shows the tab bar on the three main screens.
function header(title, { back, sub, tab } = {}) {
  const tabs = [["read", "#/", "Read"], ["write", "#/write", "Write"], ["habit", "#/habit", "Habit"]];
  return `<header class="band"><div class="wrap">
    ${tab ? `<nav class="tabs" aria-label="Sections">${tabs.map(([k, href, label]) =>
      `<a href="${href}" ${k === tab ? 'aria-current="page"' : ""}>${label}</a>`).join("")}</nav>` : ""}
    ${back ? `<a class="back" href="${back}">‹ Back</a>` : ""}
    <h1>${esc(title)}</h1>
    ${sub ? `<p class="sub">${sub}</p>` : ""}
  </div></header>`;
}

// What the writing screens (src/write.js) get from this file.
function uiKit() {
  return {
    app,
    header,
    go,
    setFlash: (msg) => { flash = msg; },
    takeFlash,
    plural,
  };
}

function takeFlash() {
  const msg = flash;
  flash = "";
  return msg ? `<p class="flash" role="status">${esc(msg)}</p>` : "";
}

function activeBanner(books) {
  const a = getActive();
  if (!a) return "";
  const book = books.find((b) => b.id === a.bookId);
  return `<a class="timer-banner" href="#/reading">
    <span>${esc(book ? typeInfo(book).ing : "Reading")}${book ? ` <i>${esc(book.title)}</i>` : ""}${book && a.startPage != null ? ` · from ${esc(pos(book, a.startPage))}` : ""}</span>
    <b data-elapsed>${formatElapsed(elapsedMs(a))}</b>
    <span class="go">Finish session ›</span>
  </a>`;
}

function startTick() {
  clearInterval(tick);
  const a = getActive();
  if (!a) return;
  const update = () =>
    document.querySelectorAll("[data-elapsed]").forEach((el) => (el.textContent = formatElapsed(elapsedMs(a))));
  update();
  tick = setInterval(update, 1000);
}

const groupByBook = (sessions) =>
  sessions.reduce((acc, s) => ((acc[s.bookId] ||= []).push(s), acc), {});

function progressText(book, n) {
  const p = percent(n, book.total);
  if (isPercent(book)) return `${pos(book, n)} read`;
  return book.total ? `${pos(book, n)} of ${totalText(book)} · ${p}%` : pos(book, n);
}

const isArchived = (book) => Boolean(book?.archivedAt);
const isFinished = (book, sessions) => Boolean(book.total) && currentPosition(sessions) >= book.total;

// Books sorted with the most recently read first.
function booksByRecent(books, sessions) {
  const last = {};
  for (const s of sessions) {
    const key = s.date + (s.startTime || "");
    if (!last[s.bookId] || key > last[s.bookId]) last[s.bookId] = key;
  }
  return [...books].sort((a, b) =>
    (last[b.id] || "").localeCompare(last[a.id] || "") || (b.updatedAt || 0) - (a.updatedAt || 0));
}

// ---------- Notes taken during a session ----------
// A note: { id, text, page (number or null), at (timestamp) }

const notesInOrder = (notes) => [...(notes || [])].sort((a, b) => a.at - b.at);

function noteMeta(note, book, startedAt) {
  const parts = [formatTime(nowTime(new Date(note.at)))];
  if (startedAt) {
    const min = Math.max(0, Math.round((note.at - startedAt) / 60000));
    parts.push(min ? `${min} min in` : "at the start");
  }
  return parts.join(" · ");
}

// When a saved session started, as a timestamp (null if no start time was given).
function sessionStart(s) {
  if (!s.startTime) return null;
  // Exact start for sessions timed in the app, as long as the date and time weren't edited since.
  if (s.startedAt) {
    const d = new Date(s.startedAt);
    if (todayISO(d) === s.date && nowTime(d) === s.startTime) return s.startedAt;
  }
  const [y, m, d] = s.date.split("-").map(Number);
  const [h, mi] = s.startTime.split(":").map(Number);
  return new Date(y, m - 1, d, h, mi).getTime();
}

// Read-only list, used in the journal.
// With `sessionId`, each note gets a "To a topic" button (data-send="note").
function notesListHTML(notes, book, startedAt, sessionId) {
  const list = notesInOrder(notes);
  if (!list.length) return "";
  return `<ul class="notes">${list.map((n) => `
    <li>
      <div class="nm">${n.page != null ? `<b>${esc(pos(book, n.page))}</b>` : ""}<span>${esc(noteMeta(n, book, startedAt))}</span></div>
      <p>${esc(n.text)}</p>
      ${sessionId ? sendButton("note", sessionId, n.id) : ""}
    </li>`).join("")}</ul>`;
}

const sendButton = (what, sessionId, noteId = "") =>
  `<button type="button" class="link-btn send" data-send="${what}" data-session="${esc(sessionId)}" data-note="${esc(noteId)}">To a topic ›</button>`;

// Editable list: renders into `el`, edits go through read() and write(notes).
// write() returns false if the change couldn't be saved.
function mountNotesEditor(el, { book, startedAt, read, write, onChange, onSend }) {
  let editingId = null;
  const u = unitOf(book);

  const render = () => {
    const keep = editingId && el.querySelector("[data-edit-text]") ? {
      text: el.querySelector("[data-edit-text]").value,
      page: el.querySelector("[data-edit-page]").value,
    } : null;
    const list = notesInOrder(read());
    el.innerHTML = list.length ? `<ul class="notes">${list.map((n) => editingId === n.id ? `
      <li class="editing" data-id="${esc(n.id)}">
        <div class="two">
          <label class="grow">Note<textarea data-edit-text rows="3">${esc(n.text)}</textarea></label>
          <label class="page">${u.Label} <small>optional</small><input data-edit-page ${posAttrs(book)} value="${esc(posValue(book, n.page))}"></label>
        </div>
        <p class="error" data-edit-err role="alert"></p>
        <div class="na"><button type="button" class="btn primary" data-save>Save note</button><button type="button" class="btn" data-cancel>Cancel</button></div>
      </li>` : `
      <li data-id="${esc(n.id)}">
        <div class="nm">${n.page != null ? `<b>${esc(pos(book, n.page))}</b>` : ""}<span>${esc(noteMeta(n, book, startedAt))}</span></div>
        <p>${esc(n.text)}</p>
        <div class="na"><button type="button" class="btn small" data-edit>Edit</button><button type="button" class="btn small danger" data-del>Delete</button>${onSend ? `<button type="button" class="btn small" data-send-note>To a topic</button>` : ""}</div>
      </li>`).join("")}</ul>` : "";
    if (keep) {
      el.querySelector("[data-edit-text]").value = keep.text;
      el.querySelector("[data-edit-page]").value = keep.page;
    }
    onChange?.(list);
  };

  el.addEventListener("click", (e) => {
    const btn = e.target.closest("button");
    const li = e.target.closest("li[data-id]");
    if (!btn || !li) return;
    const id = li.dataset.id;
    if (btn.hasAttribute("data-send-note")) {
      const note = read().find((n) => n.id === id);
      if (note) onSend(note);
      return;
    }
    if (btn.hasAttribute("data-edit")) {
      editingId = id;
      render();
      el.querySelector("[data-edit-text]")?.focus();
    } else if (btn.hasAttribute("data-cancel")) {
      editingId = null;
      render();
    } else if (btn.hasAttribute("data-del")) {
      if (!confirm("Delete this note?")) return;
      if (write(read().filter((n) => n.id !== id)) === false) return;
      if (editingId === id) editingId = null;
      render();
    } else if (btn.hasAttribute("data-save")) {
      const err = li.querySelector("[data-edit-err]");
      const text = li.querySelector("[data-edit-text]").value.trim();
      const page = readPos(book, li.querySelector("[data-edit-page]").value);
      if (!text) return (err.textContent = "A note can't be empty. Use Delete to remove it.");
      if (Number.isNaN(page)) return (err.textContent = isTime(book) ? `${TIME_HELP} Or leave it empty.` : `The ${u.one} should be a whole number, or left empty.`);
      if (book.total && page > book.total) return (err.textContent = tooFar(book));
      if (write(read().map((n) => (n.id === id ? { ...n, text, page } : n))) === false) return;
      editingId = null;
      render();
    }
  });

  render();
  return { render };
}

// "Where I stopped" field, for the finish screen and the session form.
function stopFieldHTML(book, value = "") {
  const t = typeInfo(book);
  if (isTime(book)) {
    // Videos and podcasts stop at the ending time; no sentence needed.
    const link = safeLink(book.link);
    return `<input type="hidden" name="stop" value="">${link ? `<p class="hint">"${esc(t.cont)}" will open the ${esc(t.noun)} at the ending time${opensAtTime(link) ? "" : ". This site may not support starting at a time; the app will show you the time to jump to"}.</p>` : ""}`;
  }
  return `<label><span>Where I stopped <small>optional</small></span>
    <textarea name="stop" rows="2" placeholder="Paste the last sentence you read">${esc(value)}</textarea>
    <span class="hint">${book?.link
      ? `"${esc(t.cont)}" will open the ${esc(t.noun)} at this sentence. You can also paste a "Copy link to highlight" link from Chrome.`
      : `Helps you find your place next time. Add a link to the ${esc(t.noun)} to get a "${esc(t.cont)}" button, or paste a "Copy link to highlight" link here.`}</span>
  </label>`;
}

// "You stopped at …" box with a Continue reading button.
function stopBoxHTML(stop, { label = "You stopped at", book } = {}) {
  if (!stop || (!stop.text && !stop.link)) return "";
  const t = typeInfo(book);
  const button = stop.time && !stop.exact ? `${t.open} ›` : `${t.cont} ›`;
  return `<div class="stop ${stop.time ? "at-time" : ""}">
    <span class="k">${esc(label)}</span>
    ${stop.text ? (stop.time ? `<b class="clock-at">${esc(stop.text)}</b>` : `<q>${esc(stop.text)}</q>`) : ""}
    ${stop.link ? `<a class="btn primary" href="${esc(stop.link)}" target="_blank" rel="noopener">${esc(button)}</a>` : ""}
    ${stop.time && stop.link && !stop.exact ? `<span class="hint">This site can't start at a time, so jump to ${esc(stop.text)} after it opens.</span>` : ""}
  </div>`;
}

// One line in the journal: Stopped at "…" · Open here
function stopLineHTML(stop) {
  if (!stop || (!stop.text && !stop.link) || stop.time) return "";
  return `<p class="stopline"><span>Stopped at</span> ${stop.text ? `<q>${esc(stop.text)}</q>` : ""}${stop.link ? ` <a href="${esc(stop.link)}" target="_blank" rel="noopener">Open here ›</a>` : ""}</p>`;
}

// The latest session of a book that has a "Where I stopped".
const lastStop = (sessions, book) => {
  if (isTime(book)) {
    // Videos and podcasts: where the latest session ended, if there's a link to go back to.
    const latest = [...sessions].sort(byReadingOrder).at(-1);
    return latest && safeLink(book.link) ? stopOf(latest, book) : null;
  }
  const s = [...sessions].sort(byReadingOrder).reverse().find((x) => x.stopText || x.stopLink);
  return s ? stopOf(s, book) : null;
};

// ---------- Home ----------

async function home() {
  const [books, sessions] = await Promise.all([db.getBooks(), db.getSessions()]);
  const grouped = groupByBook(sessions);
  const activeBooks = books.filter((b) => !isArchived(b));
  const archivedCount = books.length - activeBooks.length;
  const sorted = booksByRecent(activeBooks, sessions);

  const sub = sessions.length
    ? `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"} logged`
    : "Your reading journal and habit tracker";

  if (!books.length) {
    app.innerHTML = `${header("Reading Log", { sub, tab: "read" })}
      <main class="wrap">
        ${takeFlash()}
        <section class="empty-state">
          <h2>Start with a book, article or video</h2>
          <p>Add what you're reading, watching or listening to. Then start a session when you sit down with it, and finish it with where you got to and what you thought.</p>
          <a class="btn primary" href="#/book/new">Add to library</a>
        </section>
      </main>`;
    return;
  }

  const active = getActive();
  const [goal, lastBackupAt, writingDays] = await Promise.all([db.getSetting("dailyGoal"), db.getSetting("lastBackupAt"), db.getWritingDays()]);
  const backupDue = sessions.length >= 3 && (!lastBackupAt || Date.now() - lastBackupAt > 14 * 86400000);
  app.innerHTML = `${header("Reading Log", { sub, tab: "read" })}
    <main class="wrap">
      ${takeFlash()}
      ${activeBanner(books)}
      ${habitCardHTML(sessions, goal, writingDays)}
      <div id="installSlot"></div>
      <div class="actions">
        ${active || !activeBooks.length ? "" : `<a class="btn primary" href="#/start">Start a session</a>`}
        ${activeBooks.length ? `<a class="btn" href="#/log">Log a past session</a>` : ""}
      </div>

      <h2>Your library</h2>
      ${activeBooks.length ? "" : `<p class="muted">Nothing active right now: everything is in your archive. Add something new, or bring an item back from the archive.</p>`}
      <div class="cards">
        ${sorted.map((b) => {
          const s = (grouped[b.id] || []).sort(byReadingOrder);
          const cur = currentPosition(s);
          const last = s.at(-1);
          const p = percent(cur, b.total);
          return `<a class="card" href="#/book/${esc(b.id)}">
            <span class="type-tag">${esc(typeInfo(b).label.split(" /")[0])}</span>
            <span class="t">${esc(b.title)}</span>
            ${b.author ? `<span class="a">${esc(b.author)}</span>` : ""}
            ${p !== null ? `<span class="bar"><b style="width:${p}%"></b></span>` : ""}
            <span class="m">${esc(progressText(b, cur))} · ${s.length} ${s.length === 1 ? "session" : "sessions"}${last ? ` · last session ${esc(formatDate(last.date))}` : ""}</span>
          </a>`;
        }).join("")}
      </div>
      <div class="actions lib-actions">
        <a class="btn" href="#/book/new">Add to library</a>
        ${archivedCount ? `<a class="btn" href="#/archive">Archive (${archivedCount}) ›</a>` : ""}
      </div>
      ${backupDue ? `<a class="backup-due" href="#/settings"><b>${lastBackupAt ? `Last backup ${esc(timeAgo(lastBackupAt))}` : "No backup yet"}</b><span>Your reading log lives only on this phone. Save a backup file ›</span></a>` : ""}
      <p class="footer-links"><a href="#/settings">Backup &amp; settings</a></p>
    </main>`;

  startTick();
  renderInstall(document.getElementById("installSlot"));
}

// ---------- Habit ----------

const weekdayShort = (iso) => new Date(iso + "T12:00").toLocaleDateString(undefined, { weekday: "short" });
const weekdayNarrow = (iso) => new Date(iso + "T12:00").toLocaleDateString(undefined, { weekday: "narrow" });

// Writing days as { date: { minutes: words } }, so the reading streak helpers work on them.
const writingDayMap = (writingDays) =>
  Object.fromEntries(writingDays.filter((d) => d.words > 0).map((d) => [d.date, { minutes: d.words, sessions: 1 }]));

function habitCardHTML(sessions, goal, writingDays = []) {
  const days = dayTotals(sessions);
  const today = todayISO();
  const { current, readToday } = streaks(days, today);
  const mins = days[today]?.minutes || 0;
  const p = goal ? Math.min(100, Math.round((mins / goal) * 100)) : null;
  const line = !sessions.length
    ? "Your streak starts with your first session."
    : readToday
      ? (goal ? (mins >= goal ? "Goal met today. Nice work." : `${goal - mins} min to reach your goal.`) : "You had a session today.")
      : current ? `Have a session today to keep your ${current}-day streak.` : "Start a new streak today.";
  return `<a class="habit-card" href="#/habit">
    <div class="hc-streak"><b>${current}</b><span>day${current === 1 ? "" : "s"} in a row</span></div>
    <div class="hc-today">
      <span class="k">Today</span>
      <b>${goal ? `${mins} / ${goal} min` : `${mins} min`}</b>
      ${p !== null ? `<span class="bar"><b style="width:${p}%"></b></span>` : ""}
      <span class="hc-line">${esc(line)}</span>
    </div>
    ${writingDays.length ? (() => {
      const w = writingDayMap(writingDays);
      const ws = streaks(w, today);
      const words = w[today]?.minutes || 0;
      return `<span class="hc-write">Writing: ${ws.current}-day streak · ${words} word${words === 1 ? "" : "s"} today</span>`;
    })() : ""}
    <span class="go">Habit ›</span>
  </a>`;
}

async function habitView() {
  const [books, sessions, goal, writingDays, entries, topics] = await Promise.all([
    db.getBooks(), db.getSessions(), db.getSetting("dailyGoal"), db.getWritingDays(), db.getEntries(), db.getTopics(),
  ]);
  const bookById = Object.fromEntries(books.map((b) => [b.id, b]));
  const topicById = Object.fromEntries(topics.map((t) => [t.id, t]));
  const wdays = writingDayMap(writingDays);
  const days = dayTotals(sessions);
  const today = todayISO();
  const start = weekStartDay(navigator.language);
  const { current, longest, readToday } = streaks(days, today);
  const goalDays = goalStreak(days, today, goal);
  const week = weekOf(today, start);
  const weekMins = sumMinutes(days, week);
  const weekRead = week.filter((d) => days[d]).length;
  const todayMins = days[today]?.minutes || 0;
  const lastWeekMins = sumMinutes(days, week.map((d) => addDays(d, -7)));
  const totalMins = sessions.reduce((s, x) => s + (x.minutes || 0), 0);
  const readingDays = Object.keys(days).length;
  const finished = books.filter((b) => {
    if (!b.total) return false;
    return currentPosition(sessions.filter((s) => s.bookId === b.id)) >= b.total;
  }).length;

  const scale = Math.max(goal || 0, ...week.map((d) => days[d]?.minutes || 0), 10);
  const weekBars = week.map((d) => {
    const m = days[d]?.minutes || 0;
    const h = Math.round((m / scale) * 100);
    const met = goal && m >= goal;
    return `<div class="wd ${d === today ? "today" : ""} ${d > today ? "future" : ""}" title="${esc(formatDate(d))}: ${m} min">
      <span class="wm">${m ? m : days[d] ? "✓" : ""}</span>
      <span class="wcol"><b class="${met ? "met" : ""}" style="height:${days[d] && !m ? 4 : h}%"></b>${goal ? `<i class="gl" style="bottom:${Math.round((goal / scale) * 100)}%"></i>` : ""}</span>
      <span class="wl">${esc(weekdayNarrow(d))}</span>
    </div>`;
  }).join("");

  const todayP = goal ? Math.min(100, Math.round((todayMins / goal) * 100)) : null;
  const weekDiff = weekMins - lastWeekMins;
  const ws = streaks(wdays, today);
  const wordsToday = wdays[today]?.minutes || 0;
  const wordsWeek = sumMinutes(wdays, week);
  const wordsTotal = writingDays.reduce((n, d) => n + d.words, 0);

  app.innerHTML = `${header("Your habit", { tab: "habit" })}
    <main class="wrap">
      <section class="streak-hero">
        <h2 class="section-k">Reading</h2>
        <div class="big-num"><b>${current}</b><span>day${current === 1 ? "" : "s"} in a row</span></div>
        <p>${!sessions.length ? "Finish your first session to start a streak."
          : readToday ? "You've had a session today. Your streak is safe."
          : current ? `Have a session today to keep it going.` : "No sessions yesterday or today yet. Today is a good day to start again."}</p>
        <p class="muted">Longest streak: ${longest} day${longest === 1 ? "" : "s"}${goal ? ` · Goal met ${goalDays} day${goalDays === 1 ? "" : "s"} in a row` : ""}</p>
      </section>

      <section class="today-box">
        <div class="tb-head"><span class="k">Today</span><b>${todayMins} min</b>${goal ? `<span class="muted">of ${goal} min goal</span>` : ""}</div>
        ${todayP !== null ? `<div class="bar big"><b style="width:${todayP}%"></b></div>
          <p class="muted">${todayMins >= goal ? "Goal met." : `${goal - todayMins} min to go.`}</p>` : `<p class="muted">Set a daily goal below to track it here.</p>`}
      </section>

      <section class="writing-habit">
        <h2>Writing</h2>
        <div class="totals">
          <div><b>${ws.current}</b><span>day${ws.current === 1 ? "" : "s"} in a row</span></div>
          <div><b>${wordsToday}</b><span>word${wordsToday === 1 ? "" : "s"} today</span></div>
          <div><b>${wordsWeek}</b><span>words this week</span></div>
          <div><b>${ws.longest}</b><span>longest streak</span></div>
        </div>
        <p class="hint">${wordsTotal
          ? (ws.readToday ? "You wrote today." : ws.current ? "Write a few words today to keep your writing streak." : "Write a few words today to start a writing streak.")
          : "Words you add in the Write tab count here. Editing or deleting never takes words away."} <a href="#/write">Write ›</a></p>
      </section>

      <h2>Reading this week</h2>
      <p class="muted">${weekMins} min · read on ${weekRead} of 7 days${lastWeekMins || weekMins ? ` · ${weekDiff === 0 ? "same as" : `${Math.abs(weekDiff)} min ${weekDiff > 0 ? "more than" : "less than"}`} last week` : ""}</p>
      <div class="week">${weekBars}</div>
      ${goal ? `<p class="hint week-key"><i class="gl-key"></i> Daily goal (${goal} min)</p>` : ""}

      <h2>Calendar</h2>
      <div id="cal"></div>
      <div id="dayDetail" class="day-detail"></div>

      <h2>Daily goal</h2>
      <form id="goalForm" class="goal-form" novalidate>
        <label><span>Minutes per day</span>
          <input name="goal" type="number" inputmode="numeric" min="1" max="600" placeholder="e.g. 20" value="${esc(goal ?? "")}"></label>
        <button class="btn primary" type="submit">Save goal</button>
        ${goal ? `<button class="btn" type="button" id="clearGoal">No goal</button>` : ""}
      </form>
      <p class="error" id="goalErr" role="alert"></p>
      <p class="hint">Any session counts toward your streak. The goal tracks minutes, so log minutes or start a session to time them. Reading, watching and listening all count.</p>

      <h2>All time</h2>
      <div class="totals">
        <div><b>${formatMinutes(totalMins) || "0 min"}</b><span>reading</span></div>
        <div><b>${sessions.length}</b><span>session${sessions.length === 1 ? "" : "s"}</span></div>
        <div><b>${readingDays}</b><span>reading day${readingDays === 1 ? "" : "s"}</span></div>
        <div><b>${finished}</b><span>finished</span></div>
      </div>
    </main>`;

  // Calendar with month navigation and day details.
  const now = new Date();
  let year = now.getFullYear(), month = now.getMonth();
  let selected = null;
  const firstSessionDate = [...sessions.map((s) => s.date), ...writingDays.map((d) => d.date)].sort()[0];

  const renderCal = () => {
    const weeks = monthGrid(year, month, start);
    const label = new Date(year, month, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
    const monthDays = weeks.flat().filter(Boolean);
    const monthMins = sumMinutes(days, monthDays);
    const monthRead = monthDays.filter((d) => days[d]).length;
    const isCurrent = year === now.getFullYear() && month === now.getMonth();
    const canBack = firstSessionDate && `${year}-${String(month + 1).padStart(2, "0")}` > firstSessionDate.slice(0, 7);
    document.getElementById("cal").innerHTML = `
      <div class="cal-head">
        <button type="button" class="btn small" id="prevM" ${canBack ? "" : "disabled"} aria-label="Previous month">‹</button>
        <div><b>${esc(label)}</b><span class="muted">${monthRead} day${monthRead === 1 ? "" : "s"} · ${formatMinutes(monthMins) || "0 min"}</span></div>
        <button type="button" class="btn small" id="nextM" ${isCurrent ? "disabled" : ""} aria-label="Next month">›</button>
      </div>
      <div class="cal-grid" role="grid">
        ${weeks[0].map((_, i) => `<span class="cal-wd">${esc(weekdayNarrow(addDays(weekOf(today, start)[0], i)))}</span>`).join("")}
        ${weeks.flat().map((d) => d ? `<button type="button" class="cal-day l${level(days[d], goal)} ${wdays[d] ? "w" : ""} ${d === today ? "today" : ""} ${d === selected ? "sel" : ""}" data-day="${d}" ${d > today ? "disabled" : ""}
            aria-label="${esc(formatDate(d))}: ${days[d] ? `${days[d].minutes} min reading` : "no reading"}${wdays[d] ? `, ${wdays[d].minutes} words written` : ""}">${Number(d.slice(8))}</button>` : `<span></span>`).join("")}
      </div>
      <div class="legend"><span>Less</span><i class="l1"></i><i class="l2"></i><i class="l3"></i><span>${goal ? "Goal met" : "More"}</span><span class="wdot-key"><i class="wdot"></i>Writing</span></div>`;
    document.getElementById("prevM").onclick = () => { month--; if (month < 0) { month = 11; year--; } renderCal(); };
    document.getElementById("nextM").onclick = () => { month++; if (month > 11) { month = 0; year++; } renderCal(); };
  };

  const renderDay = () => {
    const box = document.getElementById("dayDetail");
    if (!selected) return (box.innerHTML = "");
    const list = sessions.filter((s) => s.date === selected).sort(byReadingOrder);
    const written = entries.filter((e) => todayISO(new Date(e.updatedAt)) === selected || todayISO(new Date(e.createdAt)) === selected);
    const writingHTML = wdays[selected] || written.length
      ? `<p class="muted day-writing">${wdays[selected] ? `${wdays[selected].minutes} word${wdays[selected].minutes === 1 ? "" : "s"} written` : "Writing edited"}</p>
         <ul class="day-list">${written.map((e) => `<li><a href="#/entry/${esc(e.id)}"><b>${esc(W.entryHeadingFor(e))}</b><span>${esc(topicById[e.topicId]?.title || "")}</span></a></li>`).join("")}</ul>`
      : "";
    box.innerHTML = `<h3>${esc(formatDate(selected))}</h3>` + writingHTML + (list.length
      ? `<p class="muted">${formatMinutes(days[selected].minutes) || "No minutes logged"} · ${list.length} session${list.length === 1 ? "" : "s"}</p>
         <ul class="day-list">${list.map((s) => {
           const b = bookById[s.bookId];
           return `<li><a href="#/book/${esc(s.bookId)}"><b>${esc(b?.title || "Deleted book")}</b>
             <span>${[formatTime(s.startTime), formatMinutes(s.minutes), b ? `${pos(b, s.from)} → ${pos(b, s.to)}` : ""].filter(Boolean).map(esc).join(" · ")}</span></a></li>`;
         }).join("")}</ul>`
      : `<p class="muted">No reading this day.</p>`);
  };

  document.getElementById("cal").addEventListener("click", (e) => {
    const cell = e.target.closest("[data-day]");
    if (!cell) return;
    selected = selected === cell.dataset.day ? null : cell.dataset.day;
    renderCal();
    renderDay();
  });
  renderCal();

  // Goal
  const gf = document.getElementById("goalForm");
  const gErr = document.getElementById("goalErr");
  gf.addEventListener("submit", async (e) => {
    e.preventDefault();
    const g = wholeNumber(gf.goal.value);
    if (g === null || Number.isNaN(g) || g < 1 || g > 600) return (gErr.textContent = "Enter a goal between 1 and 600 minutes.");
    await db.setSetting("dailyGoal", g);
    flash = `Daily goal set to ${g} min.`;
    habitView().then(showFlashAtTop);
  });
  document.getElementById("clearGoal")?.addEventListener("click", async () => {
    await db.setSetting("dailyGoal", null);
    flash = "Daily goal removed.";
    habitView().then(showFlashAtTop);
  });
}

// For screens that re-render themselves: show the pending flash under the header.
function showFlashAtTop() {
  const main = app.querySelector("main");
  if (main && flash) main.insertAdjacentHTML("afterbegin", takeFlash());
  window.scrollTo(0, 0);
}

// ---------- Archive ----------

async function archiveView() {
  const [books, sessions] = await Promise.all([db.getBooks(), db.getSessions()]);
  const grouped = groupByBook(sessions);
  const list = books.filter(isArchived).sort((a, b) => b.archivedAt - a.archivedAt);

  app.innerHTML = `${header("Archive", { back: "#/", sub: list.length ? plural(list.length, "item") : "Finished books, articles and videos" })}
    <main class="wrap">
      ${takeFlash()}
      ${list.length ? `<div class="cards">${list.map((b) => {
        const s = (grouped[b.id] || []).sort(byReadingOrder);
        const cur = currentPosition(s);
        const mins = s.reduce((n, x) => n + (x.minutes || 0), 0);
        return `<div class="card archive-card">
          <a href="#/book/${esc(b.id)}">
            <span class="type-tag">${esc(typeInfo(b).label.split(" /")[0])}</span>
            <span class="t">${esc(b.title)}</span>
            ${b.author ? `<span class="a">${esc(b.author)}</span>` : ""}
            <span class="m">Archived ${esc(formatDate(todayISO(new Date(b.archivedAt))))} · ${esc(progressText(b, cur))} · ${plural(s.length, "session")}${mins ? ` · ${esc(formatMinutes(mins))}` : ""}</span>
          </a>
          <button type="button" class="btn small" data-restore="${esc(b.id)}">Bring back to active</button>
        </div>`;
      }).join("")}</div>` : `<section class="empty-state">
          <h2>Nothing archived yet</h2>
          <p>When you finish a book, article or video, open it and tap "Move to archive". It leaves Home and the list for starting a session, but keeps its journal, notes and habit history. You can bring it back any time.</p>
        </section>`}
    </main>`;

  app.querySelector("main").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-restore]");
    if (!b) return;
    const book = list.find((x) => x.id === b.dataset.restore);
    await db.setArchived(book.id, false);
    flash = `"${book.title}" is back in your library.`;
    archiveView();
  });
}

// ---------- Backup & settings ----------

function timeAgo(ts) {
  const days = Math.floor((Date.now() - ts) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  return `on ${new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}`;
}

const countNotes = (sessions) => sessions.reduce((n, s) => n + (s.notes?.length || 0) + (s.note ? 1 : 0), 0);
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const summary = ({ books, sessions, topics = [], entries = [] }) =>
  `${plural(books.length, "item")}, ${plural(sessions.length, "session")}, ${plural(countNotes(sessions), "note")}` +
  (topics.length || entries.length ? `, ${plural(topics.length, "topic")}, ${plural(entries.length, "entry", "entries")}` : "");

async function settingsView() {
  const [data, lastBackupAt] = await Promise.all([db.exportAll(), db.getSetting("lastBackupAt")]);
  const active = getActive();
  const canShareFiles = (() => {
    try { return !!navigator.canShare?.({ files: [new File(["{}"], "x.json", { type: "application/json" })] }); } catch { return false; }
  })();

  app.innerHTML = `${header("Backup & settings", { back: "#/" })}
    <main class="wrap">
      ${takeFlash()}
      <section>
        <h2>Back up your data</h2>
        <p>Your reading log is saved only in this browser on this phone. A backup file keeps it safe if you change phones, clear Chrome's data or uninstall the app. Save it somewhere outside the phone, like Google Drive or email.</p>
        <div class="status-box">
          <div><span class="k">On this phone</span><b>${esc(summary(data))}</b></div>
          <div><span class="k">Last backup</span><b>${lastBackupAt ? esc(timeAgo(lastBackupAt)) : "Never"}</b></div>
        </div>
        ${active ? `<p class="hint">A reading session is running. It will be included in backups once you finish it.</p>` : ""}
        <div class="actions">
          ${canShareFiles ? `<button type="button" class="btn primary" id="share">Share backup…</button>` : ""}
          <button type="button" class="btn ${canShareFiles ? "" : "primary"}" id="download">Download backup</button>
        </div>
        ${canShareFiles ? `<p class="hint">"Share" lets you send the file straight to Drive, email or a chat. "Download" saves it to your Downloads folder.</p>` : ""}
        <p class="error" id="exportErr" role="alert"></p>
      </section>

      <section>
        <h2>Restore from a backup</h2>
        <p>Choose a backup file. You'll see what's in it before anything changes.</p>
        <label class="file-pick btn"><input type="file" id="file" accept=".json,application/json"> Choose backup file…</label>
        <p class="error" id="importErr" role="alert"></p>
        <div id="preview"></div>
      </section>

      <section class="danger-zone">
        <h2>Start over</h2>
        <p>Deletes everything in your library, every session and note, all your writing and your goal from this phone. Download a backup first if you might want them back.</p>
        <button type="button" class="btn danger" id="wipe">Delete all data</button>
      </section>

      <p class="footer-links"><a href="https://github.com/lalona/reading-log" target="_blank" rel="noopener">Reading Log on GitHub</a></p>
    </main>`;

  // ---- Export
  const exportErr = document.getElementById("exportErr");
  const buildFile = async () => {
    const now = Date.now();
    const json = JSON.stringify(makeBackup(await db.exportAll(), now), null, 1);
    return new File([json], backupFileName(new Date(now)), { type: "application/json" });
  };
  const markBackedUp = async () => {
    await db.setSetting("lastBackupAt", Date.now());
    flash = "Backup saved. Keep the file somewhere outside this phone.";
    settingsView();
  };
  document.getElementById("download").addEventListener("click", async () => {
    try {
      const file = await buildFile();
      const url = URL.createObjectURL(file);
      const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      await markBackedUp();
    } catch (e) {
      exportErr.textContent = "Couldn't create the backup file. Please try again.";
    }
  });
  document.getElementById("share")?.addEventListener("click", async () => {
    try {
      const file = await buildFile();
      await navigator.share({ files: [file], title: "Reading Log backup" });
      await markBackedUp();
    } catch (e) {
      if (e?.name !== "AbortError") exportErr.textContent = "Couldn't share the file. Try \"Download backup\" instead.";
    }
  });

  // ---- Import
  const importErr = document.getElementById("importErr");
  const preview = document.getElementById("preview");
  document.getElementById("file").addEventListener("change", async (e) => {
    importErr.textContent = "";
    preview.innerHTML = "";
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) return (importErr.textContent = "That file is too large to be a Reading Log backup.");
    let parsed;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      return (importErr.textContent = "This file can't be read. Choose a backup file made by Reading Log (it ends in .json).");
    }
    const result = readBackup(parsed);
    if (!result.ok) return (importErr.textContent = result.error);
    const { backup, skipped } = result;
    const local = await db.exportAll();
    const skippedText = skipped.books || skipped.sessions
      ? `<p class="hint">${[skipped.books && plural(skipped.books, "item"), skipped.sessions && plural(skipped.sessions, "session")].filter(Boolean).join(" and ")} in the file ${skipped.books + skipped.sessions === 1 ? "is" : "are"} damaged and will be skipped.</p>` : "";

    if (!backup.books.length) {
      return (importErr.textContent = "This backup is empty: it has no books.");
    }

    preview.innerHTML = `<div class="status-box preview">
        <div><span class="k">In the backup${backup.exportedAt ? ` (${esc(new Date(backup.exportedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }))})` : ""}</span><b>${esc(summary(backup))}</b></div>
        <div><span class="k">On this phone now</span><b>${esc(summary(local))}</b></div>
      </div>
      ${skippedText}
      <div class="choice">
        <button type="button" class="btn primary" id="merge">Add to what's here</button>
        <p class="hint">Keeps everything on this phone and adds what's missing from the backup. If something is in both, the most recently changed version is kept.</p>
      </div>
      <div class="choice">
        <button type="button" class="btn danger" id="replace">Replace everything on this phone</button>
        <p class="hint">This phone ends up exactly like the backup. Anything not in the backup is deleted.</p>
      </div>
      <button type="button" class="btn" id="cancelImport">Cancel</button>`;

    document.getElementById("cancelImport").onclick = () => (preview.innerHTML = "");
    document.getElementById("merge").onclick = async () => {
      const { data: merged, counts } = mergeData(local, backup);
      await db.importAll(merged);
      const added = counts.booksAdded + counts.sessionsAdded + counts.topicsAdded + counts.entriesAdded;
      const updated = counts.booksUpdated + counts.sessionsUpdated + counts.topicsUpdated + counts.entriesUpdated;
      flash = added || updated
        ? `Backup added: ${plural(counts.booksAdded, "new item")}, ${plural(counts.sessionsAdded, "new session")}${counts.entriesAdded || counts.topicsAdded ? `, ${plural(counts.topicsAdded, "new topic")}, ${plural(counts.entriesAdded, "new entry", "new entries")}` : ""}${updated ? `, ${plural(updated, "thing")} updated` : ""}.`
        : "Nothing new: everything in the backup was already on this phone.";
      settingsView();
    };
    document.getElementById("replace").onclick = async () => {
      if (local.books.length || local.sessions.length) {
        if (!confirm(`Replace everything? The ${summary(local)} on this phone will be deleted and replaced by the backup. This can't be undone.`)) return;
      }
      const running = getActive();
      if (running && !backup.books.some((b) => b.id === running.bookId)) clearActive();
      await db.importAll(backup, { replace: true });
      flash = `Restored from backup: ${summary(backup)}.`;
      settingsView();
    };
  });

  // ---- Delete all
  document.getElementById("wipe").addEventListener("click", async () => {
    const total = data.books.length + data.sessions.length;
    if (!confirm(total ? `Delete all data? This removes ${summary(data)} from this phone.` : "Delete all data?")) return;
    if (total && !confirm("Are you sure? This can't be undone unless you have a backup file.")) return;
    await db.deleteEverything();
    clearActive();
    flash = "All data deleted.";
    go("#/");
  });
}

// ---------- Start a session ----------

async function startView(bookIdFromRoute) {
  const [books, sessions] = await Promise.all([db.getBooks(), db.getSessions()]);
  const back = bookIdFromRoute ? `#/book/${esc(bookIdFromRoute)}` : "#/";

  if (!books.length) {
    app.innerHTML = `${header("Start a session", { back: "#/" })}
      <main class="wrap"><p>Add something to your library first, then you can start a session for it.</p><a class="btn primary" href="#/book/new">Add to library</a></main>`;
    return;
  }

  // Only one session at a time.
  const active = getActive();
  if (active) {
    const book = books.find((b) => b.id === active.bookId);
    app.innerHTML = `${header("Start a session", { back })}
      <main class="wrap">
        <section class="notice">
          <h2>A session is already running</h2>
          <p>You started ${book ? `<i>${esc(book.title)}</i>` : "a session"} <b data-elapsed>${formatElapsed(elapsedMs(active))}</b> ago. Finish it or discard it before starting a new one.</p>
          <div class="actions">
            <a class="btn primary" href="#/reading">Go to that session</a>
            <button type="button" class="btn danger" id="discard">Discard it</button>
          </div>
        </section>
      </main>`;
    startTick();
    document.getElementById("discard").addEventListener("click", () => {
      if (!confirm(discardMessage("Discard the running session?", getActive()))) return;
      clearActive();
      startView(bookIdFromRoute);
    });
    return;
  }

  const pool = books.filter((b) => !isArchived(b));
  if (!pool.length) {
    app.innerHTML = `${header("Start a session", { back })}
      <main class="wrap"><p>Everything in your library is in the archive. Bring an item back to start a session with it, or add something new.</p>
        <div class="actions"><a class="btn primary" href="#/archive">Open the archive</a><a class="btn" href="#/book/new">Add to library</a></div></main>`;
    return;
  }
  const sorted = booksByRecent(pool, sessions);
  const bookId = bookIdFromRoute && pool.some((b) => b.id === bookIdFromRoute) ? bookIdFromRoute : sorted[0].id;
  const lastPageOf = (id) => currentPosition(sessions.filter((s) => s.bookId === id));
  const hasSessions = (id) => sessions.some((s) => s.bookId === id);

  app.innerHTML = `${header("Start a session", { back })}
    <main class="wrap">
      <form id="f" class="form" novalidate>
        <label>From your library
          <select name="book">
            ${sorted.map((b) => `<option value="${esc(b.id)}" ${b.id === bookId ? "selected" : ""}>${esc(b.title)}</option>`).join("")}
          </select>
        </label>
        <label><span data-unit="start">Start page</span>
          <input name="start" ${POS_NUM_ATTRS} required>
          <span class="hint" id="startHint"></span>
        </label>
        <div id="stopBox"></div>
        <p class="error" id="err" role="alert"></p>
        <button class="btn primary" type="submit" id="go">Start session</button>
        <a class="btn" href="${back}">Cancel</a>
      </form>
    </main>`;

  const form = document.getElementById("f");
  const err = document.getElementById("err");
  let touched = false;

  const fill = () => {
    const book = books.find((b) => b.id === form.book.value);
    const u = unitOf(book);
    document.querySelector('[data-unit="start"]').textContent = `Start ${u.label}`;
    document.getElementById("go").textContent = typeInfo(book).start;
    const last = lastPageOf(book.id);
    setPosInput(form.start, book);
    if (!touched) form.start.value = posValue(book, last);
    document.getElementById("startHint").textContent = hasSessions(book.id)
      ? `You left off at ${pos(book, last)}. Change it if you're starting somewhere else.${isTime(book) ? " " + TIME_HELP : ""}`
      : isTime(book) ? `No sessions yet. 0:00 is the beginning. ${TIME_HELP}` : `No sessions yet. 0 means you're starting from the beginning.`;
    if (!isTime(book)) form.start.max = book.total || "";
    document.getElementById("stopBox").innerHTML =
      stopBoxHTML(lastStop(sessions.filter((s) => s.bookId === book.id), book), { label: "Last time you stopped at", book });
  };
  fill();

  form.start.addEventListener("input", () => (touched = true));
  form.book.addEventListener("change", () => { touched = false; err.textContent = ""; fill(); });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const book = books.find((b) => b.id === form.book.value);
    const u = unitOf(book);
    const start = readPos(book, form.start.value);
    if (start === null || Number.isNaN(start)) return (err.textContent = isTime(book) ? `Please enter where you're starting. ${TIME_HELP}` : `Please enter the ${u.one} you're starting at (a whole number, 0 or more).`);
    if (book.total && start > book.total) return (err.textContent = tooFar(book));
    if (book.total && start === book.total) return (err.textContent = isPercent(book) ? "You're already at 100%." : isTime(book) ? `You're already at the end (${totalText(book)}). Edit the length if it's wrong.` : `You're already at the last ${u.one}. Edit the ${typeInfo(book).noun}'s total if it's wrong.`);
    startActive({ bookId: book.id, startPage: start });
    go("#/reading");
  });
}

// ---------- Session in progress ----------

function discardMessage(question, active) {
  const n = active?.notes?.length || 0;
  return n
    ? `${question} Its ${n === 1 ? "note" : `${n} notes`} will be lost too. Nothing from it will be saved.`
    : `${question} Nothing from it will be saved.`;
}

// The page of the latest note that has one, if any.
const lastNotedPage = (notes) => {
  const withPage = notesInOrder(notes).filter((n) => n.page != null);
  return withPage.length ? withPage.at(-1).page : null;
};

async function loadActive() {
  const active = getActive();
  if (!active) return { active: null, book: null };
  const book = active.bookId ? await db.getBook(active.bookId) : null;
  if (!book) {
    clearActive();
    flash = "The book for that session was deleted, so the session was discarded.";
    return { active: null, book: null };
  }
  // A timer from an earlier version has no start page yet: use where the book was left off.
  if (active.startPage == null) {
    active.startPage = currentPosition(await db.getSessionsForBook(book.id));
  }
  return { active, book };
}

async function readingView() {
  const { active, book } = await loadActive();
  if (!active) return go("#/");
  const started = new Date(active.startedAt);
  const u = unitOf(book);
  const stop = lastStop(await db.getSessionsForBook(book.id), book);
  const t = typeInfo(book);

  app.innerHTML = `${header(book.title, { back: "#/", sub: book.author ? esc(book.author) : "" })}
    <main class="wrap">
      <section class="clock">
        <span>${esc(t.ing)} for</span>
        <b data-elapsed>${formatElapsed(elapsedMs(active))}</b>
        <p class="muted">Started ${esc(formatTime(nowTime(started)))}${todayISO(started) !== todayISO() ? ` on ${esc(formatDate(todayISO(started)))}` : ""} at ${esc(pos(book, active.startPage))}</p>
      </section>
      ${stopBoxHTML(stop, { label: "Pick up from", book })}
      ${!stop?.link && safeLink(book.link) ? `<div class="actions"><a class="btn" href="${esc(safeLink(book.link))}" target="_blank" rel="noopener">${esc(t.open)} ›</a></div>` : ""}
      <div class="actions stack">
        <a class="btn primary big" href="#/finish">Finish session</a>
      </div>
      <p class="hint center">You can close the app. The clock and your notes are kept until you finish.</p>

      <section class="quick">
        <h2>Notes along the way <span class="count" id="noteCount"></span></h2>
        <form id="qn" class="quick-form" novalidate>
          <label class="sr" for="qnText">Note</label>
          <textarea id="qnText" rows="3" placeholder="A thought, a quote, a question…"></textarea>
          <div class="quick-row">
            <label class="page"><span>${u.Label} <small>optional</small></span>
              <input id="qnPage" ${isTime(book) ? POS_TIME_ATTRS : `${POS_NUM_ATTRS} ${book.total ? `max="${book.total}"` : ""} placeholder="e.g. ${esc(lastNotedPage(active.notes) ?? active.startPage)}"`}></label>
            <button class="btn primary" type="submit">Add note</button>
          </div>
          <p class="error" id="qnErr" role="alert"></p>
        </form>
        <div id="noteList"></div>
      </section>

      <div class="actions stack">
        <button type="button" class="btn danger" id="cancel">Cancel session</button>
      </div>
    </main>`;

  startTick();

  // Notes are kept on the running session (in localStorage) until it is finished.
  const read = () => getActive()?.notes || [];
  const write = (notes) => {
    if (!updateActive(active.startedAt, (a) => ({ ...a, notes }))) {
      alert("This session was already finished or canceled.");
      go("#/");
      return false;
    }
  };
  const count = document.getElementById("noteCount");
  const editor = mountNotesEditor(document.getElementById("noteList"), {
    book, startedAt: active.startedAt, read, write,
    onChange: (list) => (count.textContent = list.length ? `(${list.length})` : ""),
    onSend: (note) => W.sendToTopic(W.sendPayload(book, { text: note.text, position: note.page, returnTo: "#/reading" })),
  });

  const qn = document.getElementById("qn");
  const text = document.getElementById("qnText");
  const page = document.getElementById("qnPage");
  const qnErr = document.getElementById("qnErr");
  qn.addEventListener("submit", (e) => {
    e.preventDefault();
    qnErr.textContent = "";
    const t = text.value.trim();
    const p = readPos(book, page.value);
    if (!t) { qnErr.textContent = "Write something first."; return text.focus(); }
    if (Number.isNaN(p)) return (qnErr.textContent = isTime(book) ? `${TIME_HELP} Or leave it empty.` : `The ${u.one} should be a whole number, or left empty.`);
    if (book.total && p > book.total) return (qnErr.textContent = tooFar(book));
    if (write([...read(), { id: db.newId(), text: t, page: p, at: Date.now() }]) === false) return;
    text.value = "";
    if (p != null && !isTime(book)) page.placeholder = `e.g. ${p}`;
    page.value = "";
    editor.render();
    text.focus();
  });

  document.getElementById("cancel").addEventListener("click", () => {
    if (!confirm(discardMessage("Cancel this session?", getActive()))) return;
    clearActive();
    flash = "Session canceled. Nothing was saved.";
    go(`#/book/${book.id}`);
  });
}

async function finishView() {
  const { active, book } = await loadActive();
  if (!active) return go("#/");
  const u = unitOf(book);
  const started = new Date(active.startedAt);

  app.innerHTML = `${header("Finish session", { back: "#/reading", sub: esc(book.title) })}
    <main class="wrap">
      <p class="muted summary">${esc(typeInfo(book).ing)} for <b data-elapsed>${formatElapsed(elapsedMs(active))}</b>, started at ${esc(pos(book, active.startPage))}.</p>
      <form id="f" class="form" novalidate>
        <div class="two">
          <label>Start ${u.label}<input name="start" ${posAttrs(book)} required value="${esc(posValue(book, active.startPage))}"></label>
          <label>Ending ${u.label}<input name="end" ${isTime(book) ? POS_TIME_ATTRS : `${POS_NUM_ATTRS} ${book.total ? `max="${book.total}"` : ""}`} required></label>
        </div>
        <p class="hint" id="count">${lastNotedPage(active.notes) != null ? `Your last note was at ${esc(pos(book, lastNotedPage(active.notes)))}.` : isTime(book) ? TIME_HELP : ""}</p>
        <label><span>Minutes read <small>you can adjust it</small></span>
          <input name="minutes" type="number" inputmode="numeric" min="0" value="${elapsedMinutes(active)}"></label>
        <div id="notesWrap" ${active.notes.length ? "" : "hidden"}>
          <h2 class="small-h">Notes along the way <span class="count" id="noteCount"></span></h2>
          <p class="hint">These are saved with the session. You can still edit or delete them.</p>
          <div id="noteList"></div>
        </div>
        <label><span>${active.notes.length ? "Final thoughts" : "What did you think?"} <small>optional</small></span>
          <textarea name="note" rows="5" placeholder="An idea that stayed with you, a passage worth remembering, a question"></textarea></label>
        ${stopFieldHTML(book)}
        <p class="error" id="err" role="alert"></p>
        <button class="btn primary" type="submit" id="save">Save session</button>
        <a class="btn" href="#/reading">Back to reading</a>
        <button class="btn danger" type="button" id="discard">Discard session</button>
      </form>
    </main>`;

  startTick();
  const form = document.getElementById("f");
  const err = document.getElementById("err");
  const count = document.getElementById("count");
  const initialHint = count.textContent;
  form.end.focus();

  // Notes taken while reading: still editable here.
  const noteCount = document.getElementById("noteCount");
  mountNotesEditor(document.getElementById("noteList"), {
    book,
    startedAt: active.startedAt,
    read: () => getActive()?.notes || [],
    write: (notes) => {
      if (!updateActive(active.startedAt, (a) => ({ ...a, notes }))) {
        alert("This session was already finished or canceled.");
        go("#/");
        return false;
      }
    },
    onChange: (list) => {
      noteCount.textContent = list.length ? `(${list.length})` : "";
      document.getElementById("notesWrap").hidden = !list.length;
    },
  });

  // Live check while typing.
  const check = () => {
    const start = readPos(book, form.start.value), end = readPos(book, form.end.value);
    if (!isTime(book)) form.end.min = Number.isInteger(start) ? start : 0;
    if (!Number.isInteger(start) || !Number.isInteger(end)) return (count.textContent = initialHint);
    if (end < start) return (count.textContent = `The ending ${u.one} can't be before the start (${pos(book, start)}).`);
    const n = end - start;
    count.textContent = n === 0 ? `No progress this time. You can still save notes.` : `That's ${u.amount(n)}.`;
  };
  form.start.addEventListener("input", check);
  form.end.addEventListener("input", check);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    const start = readPos(book, form.start.value);
    const end = readPos(book, form.end.value);
    const minutes = wholeNumber(form.minutes.value);

    if (start === null || Number.isNaN(start)) return (err.textContent = isTime(book) ? `Please enter where you started. ${TIME_HELP}` : `Please enter the ${u.one} you started at.`);
    if (end === null) { err.textContent = `Please enter the ${u.one} you stopped at.`; return form.end.focus(); }
    if (Number.isNaN(end)) return (err.textContent = isTime(book) ? `The ending time doesn't look right. ${TIME_HELP}` : `The ending ${u.one} should be a whole number.`);
    if (end < start) { err.textContent = `The ending ${u.one} (${pos(book, end)}) can't be less than the start ${u.one} (${pos(book, start)}).`; return form.end.focus(); }
    if (book.total && end > book.total) return (err.textContent = `${tooFar(book)}${isPercent(book) ? "" : ` Edit the ${typeInfo(book).noun} if that's wrong.`}`);
    if (Number.isNaN(minutes)) return (err.textContent = "Minutes should be a whole number, or left empty.");

    document.getElementById("save").disabled = true;
    try {
      // Still running? (Another tab could have finished or canceled it.)
      const still = getActive();
      if (!still || still.startedAt !== active.startedAt) {
        flash = "That session was already finished or canceled.";
        return go(`#/book/${book.id}`);
      }
      await db.saveSession({
        id: db.newId(),
        bookId: book.id,
        date: todayISO(started),
        startTime: nowTime(started),
        minutes,
        from: start,
        to: end,
        note: form.note.value.trim(),
        notes: notesInOrder(still.notes),
        ...stopFields(isTime(book) ? "" : form.stop.value),
        startedAt: active.startedAt,
        createdAt: Date.now(),
      });
      await db.saveBook(book); // marks the book as recently updated
      clearActive();
      const done = book.total && end >= book.total;
      flash = done ? `Saved. You finished ${book.title}!` : `Saved. You're now at ${pos(book, end)}.`;
      go(`#/book/${book.id}`);
    } catch (e2) {
      console.error(e2);
      document.getElementById("save").disabled = false;
      err.textContent = "Couldn't save the session. Please try again. Your session is still running.";
    }
  });

  document.getElementById("discard").addEventListener("click", () => {
    if (!confirm(discardMessage("Discard this session?", getActive()))) return;
    clearActive();
    flash = "Session discarded. Nothing was saved.";
    go(`#/book/${book.id}`);
  });
}

// ---------- One book ----------

async function bookView(id) {
  const book = await db.getBook(id);
  if (!book) return go("#/");
  const sessions = (await db.getSessionsForBook(id)).sort(byReadingOrder);
  const cur = currentPosition(sessions);
  const p = percent(cur, book.total);
  const u = unitOf(book);
  const minutes = sessions.reduce((sum, s) => sum + (s.minutes || 0), 0);
  const read = sessions.reduce((sum, s) => sum + Math.max(0, s.to - s.from), 0);
  const link = safeLink(book.link);
  const journal = [...sessions].reverse();
  const active = getActive();
  const activeHere = active && active.bookId === book.id;
  const stop = lastStop(sessions, book);
  const t = typeInfo(book);
  const archived = isArchived(book);
  const finished = isFinished(book, sessions);

  app.innerHTML = `${header(book.title, { back: archived ? "#/archive" : "#/", sub: book.author ? esc(book.author) : "" })}
    <main class="wrap">
      ${takeFlash()}
      ${activeHere ? activeBanner([book]) : ""}
      ${archived ? `<div class="archive-note">
          <span>In your archive since ${esc(formatDate(todayISO(new Date(book.archivedAt))))}. It won't show on Home or when starting a session.</span>
          <button type="button" class="btn primary" id="unarchive">Bring back to active</button>
        </div>` : finished && !activeHere ? `<div class="archive-note done">
          <span>You finished this ${esc(t.noun)}. Move it to the archive to keep Home for what you're reading now.</span>
          <button type="button" class="btn primary" id="archive">Move to archive</button>
        </div>` : ""}
      <section class="progress">
        <div class="where"><b>${esc(pos(book, cur))}</b>${book.total && !isPercent(book) ? `<span>of ${esc(totalText(book))}${isTime(book) ? "" : ` ${u.many}`} · ${p}%</span>` : ""}</div>
        ${p !== null ? `<div class="bar big"><b style="width:${p}%"></b></div>` : ""}
        <p class="muted">${sessions.length} ${sessions.length === 1 ? "session" : "sessions"} · ${esc(u.amount(read))} ${esc(t.done)}${minutes ? ` · ${formatMinutes(minutes)}` : ""}</p>
      </section>
      ${stopBoxHTML(stop, { book })}

      <div class="actions">
        ${active || archived ? "" : `<a class="btn primary" href="#/start/${esc(book.id)}">${esc(t.start)}</a>`}
        <a class="btn" href="#/log/${esc(book.id)}">Log a past session</a>
        ${link && !stop?.link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener">${esc(t.open)}</a>` : ""}
        <a class="btn" href="#/book/${esc(book.id)}/edit">Edit details</a>
        ${archived || finished ? "" : `<button type="button" class="btn" id="archive">Move to archive</button>`}
      </div>
      <p class="error" id="archiveErr" role="alert"></p>

      <h2>Journal</h2>
      ${journal.length ? journal.map((s) => `
        <article class="entry">
          <div class="eh">
            <b>${esc(formatDate(s.date))}</b>
            <span>${[formatTime(s.startTime), formatMinutes(s.minutes)].filter(Boolean).map(esc).join(" · ")}</span>
          </div>
          <div class="range">${esc(pos(book, s.from))} → ${esc(pos(book, s.to))} <em>+${esc(isTime(book) ? durationWords(Math.max(0, s.to - s.from)) : Math.max(0, s.to - s.from) + (isPercent(book) ? "%" : ""))}</em></div>
          ${notesListHTML(s.notes, book, sessionStart(s), s.id)}
          ${s.note ? `<p class="final">${esc(s.note)}</p>${sendButton("final", s.id)}` : ""}
          ${stopLineHTML(stopOf(s, book))}${!isTime(book) && (s.stopText || s.stopLink) && stopOf(s, book)?.text ? sendButton("stop", s.id) : ""}
          <a class="edit" href="#/session/${esc(s.id)}">Edit</a>
        </article>`).join("") : `<p class="muted">No sessions yet. Tap "${esc(t.start)}" when you sit down with it.</p>`}
    </main>`;

  if (activeHere) startTick();

  document.getElementById("archive")?.addEventListener("click", async () => {
    if (getActive()?.bookId === book.id) {
      document.getElementById("archiveErr").textContent = "A session with this is running. Finish or cancel it first, then archive.";
      return;
    }
    await db.setArchived(book.id, true);
    flash = `"${book.title}" moved to the archive. Find it under Archive at the bottom of Home.`;
    go("#/");
  });
  document.getElementById("unarchive")?.addEventListener("click", async () => {
    await db.setArchived(book.id, false);
    flash = `"${book.title}" is back in your library.`;
    bookView(book.id);
  });

  // "To a topic" on notes, final thoughts and where-I-stopped quotes.
  app.querySelector("main").addEventListener("click", (e) => {
    const b = e.target.closest("[data-send]");
    if (!b) return;
    const s = sessions.find((x) => x.id === b.dataset.session);
    if (!s) return;
    const returnTo = `#/book/${book.id}`;
    if (b.dataset.send === "note") {
      const n = (s.notes || []).find((x) => x.id === b.dataset.note);
      if (n) W.sendToTopic(W.sendPayload(book, { text: n.text, position: n.page, returnTo }));
    } else if (b.dataset.send === "final") {
      W.sendToTopic(W.sendPayload(book, { text: s.note, position: s.to, returnTo }));
    } else if (b.dataset.send === "stop") {
      W.sendToTopic(W.sendPayload(book, { quote: stopOf(s, book).text, position: s.to, returnTo }));
    }
  });
}

// ---------- Add or edit an item (book, article, video, podcast) ----------

const UNIT_LABELS = { page: "Pages", paragraph: "Paragraphs", percent: "Percent", time: "Time (minutes:seconds)" };
const TOTAL_LABELS = { page: "Total pages", paragraph: "Total paragraphs", time: "Length" };
const LINK_HINTS = {
  book: `For an e-book or a book on a website. With a link, "Where I stopped" can take you back to the exact sentence. Leave it empty for a physical book.`,
  article: `The article's address. With it, "Where I stopped" can take you back to the exact sentence.`,
  video: `YouTube, Vimeo or a video file: "Continue watching" opens it at the second you stopped. Other sites open at the start.`,
  podcast: `A YouTube or audio file link opens at the second you stopped. Other podcast apps open at the episode.`,
};

async function bookForm(id) {
  const book = id ? await db.getBook(id) : null;
  if (id && !book) return go("#/");
  const type = book ? typeOf(book) : "book";
  const v = book || { title: "", author: "", unit: "page", total: "", link: "" };

  app.innerHTML = `${header(book ? "Edit details" : "Add to your library", { back: book ? `#/book/${esc(book.id)}` : "#/" })}
    <main class="wrap">
      <form id="f" class="form" novalidate>
        <fieldset class="types">
          <legend>What is it?</legend>
          ${Object.entries(TYPES).map(([key, t]) => `<label class="type-opt"><input type="radio" name="type" value="${key}" ${key === type ? "checked" : ""}><span>${esc(t.label)}</span></label>`).join("")}
        </fieldset>
        <label>Title<input name="title" required value="${esc(v.title)}" autocomplete="off"></label>
        <label><span><span id="authorLabel">Author</span> <small>optional</small></span><input name="author" value="${esc(v.author)}" autocomplete="off"></label>
        <div class="two">
          <label id="unitField">Count by
            <select name="unit"></select>
          </label>
          <label id="totalField"><span><span id="totalLabel">Total</span> <small>optional</small></span><input name="total" ${POS_NUM_ATTRS}></label>
        </div>
        <p class="hint" id="unitHint"></p>
        <label><span>Link <small id="linkOptional">optional</small></span><input name="link" type="url" inputmode="url" placeholder="https://…" value="${esc(v.link)}">
          <span class="hint" id="linkHint"></span></label>
        <p class="error" id="err" role="alert"></p>
        <button class="btn primary" type="submit">${book ? "Save changes" : "Add to library"}</button>
        ${book ? `<button class="btn danger" type="button" id="del">Delete ${esc(typeInfo(book).noun)}</button>` : ""}
      </form>
    </main>`;

  const form = document.getElementById("f");
  const err = document.getElementById("err");
  if (!book) form.title.focus();
  let unit = v.unit;
  let totalValue = v.total ?? "";

  const currentType = () => form.querySelector('input[name="type"]:checked').value;
  const sync = () => {
    const t = currentType();
    const units = TYPES[t].units;
    if (!units.includes(unit)) unit = units[0];
    form.unit.innerHTML = units.map((u) => `<option value="${u}" ${u === unit ? "selected" : ""}>${UNIT_LABELS[u]}</option>`).join("");
    document.getElementById("unitField").hidden = units.length === 1;
    const showTotal = unit !== "percent";
    document.getElementById("totalField").hidden = !showTotal;
    document.getElementById("totalLabel").textContent = TOTAL_LABELS[unit] || "Total";
    const tmp = { unit };
    setPosInput(form.total, tmp);
    if (unit !== "time") form.total.min = "1";
    form.total.value = totalValue === "" || totalValue == null || unit === "percent" ? "" : posValue(tmp, totalValue);
    document.getElementById("unitHint").textContent =
      unit === "percent" ? "For pages without page numbers: you log how far you got, from 0% to 100%."
      : unit === "time" ? `You log where you are in it, like 25:30. ${TIME_HELP}`
      : "";
    document.getElementById("unitHint").hidden = !document.getElementById("unitHint").textContent;
    document.getElementById("authorLabel").textContent = t === "video" ? "Channel or creator" : t === "podcast" ? "Show" : "Author";
    document.getElementById("linkHint").textContent = LINK_HINTS[t];
  };
  // Keep what was typed in "total" when switching between types with the same unit.
  form.total.addEventListener("input", () => { totalValue = readPos({ unit }, form.total.value); if (Number.isNaN(totalValue)) totalValue = ""; });
  // Choosing a type picks its usual unit (articles: percent); "Count by" can still change it.
  form.querySelectorAll('input[name="type"]').forEach((r) => r.addEventListener("change", () => {
    const next = TYPES[currentType()].units[0];
    if (next !== unit) { unit = next; totalValue = ""; }
    sync();
  }));
  form.unit.addEventListener("change", () => { unit = form.unit.value; totalValue = ""; sync(); });
  sync();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const type = currentType();
    const title = form.title.value.trim();
    const pct = unit === "percent";
    const total = pct ? 100 : readPos({ unit }, form.total.value);
    const link = safeLink(form.link.value);
    if (!title) return (err.textContent = "Please give it a title.");
    if (Number.isNaN(total) || total === 0) {
      return (err.textContent = unit === "time" ? `The length doesn't look right. ${TIME_HELP} Or leave it empty.` : "The total should be a whole number above zero, or left empty.");
    }
    if (link === null) return (err.textContent = "The link should be a web address, like https://example.com/page");

    // Changing how progress is counted reinterprets the numbers already logged.
    if (book && unit !== book.unit) {
      const count = (await db.getSessionsForBook(book.id)).length;
      if (count && !confirm(`This changes how progress is counted (${UNIT_LABELS[book.unit]} → ${UNIT_LABELS[unit]}). Your ${plural(count, "session")} keep their numbers, which may no longer make sense. Continue?`)) return;
    }

    const saved = {
      id: book?.id || db.newId(),
      type,
      title,
      author: form.author.value.trim(),
      unit,
      total,
      link,
      createdAt: book?.createdAt || Date.now(),
    };
    await db.saveBook(saved);
    go(`#/book/${saved.id}`);
  });

  document.getElementById("del")?.addEventListener("click", async () => {
    const count = (await db.getSessionsForBook(book.id)).length;
    const msg = `Delete "${book.title}"${count ? ` and its ${count} ${count === 1 ? "session" : "sessions"}` : ""}? This can't be undone.`;
    if (!confirm(msg)) return;
    if (getActive()?.bookId === book.id) clearActive();
    await db.deleteBook(book.id);
    flash = `Deleted "${book.title}".`;
    go("#/");
  });
}

// ---------- Log a past session, or edit one ----------

async function sessionForm(sessionId, bookIdFromRoute) {
  const [books, all] = await Promise.all([db.getBooks(), db.getSessions()]);
  if (!books.length) {
    app.innerHTML = `${header("Log a past session", { back: "#/" })}
      <main class="wrap"><p>Add something to your library first, then you can log sessions for it.</p><a class="btn primary" href="#/book/new">Add to library</a></main>`;
    return;
  }
  const session = sessionId ? await db.getSession(sessionId) : null;
  if (sessionId && !session) return go("#/");
  const editing = !!session;

  // Active items, plus an archived one if this session belongs to it (or we came from its page).
  const keep = new Set([session?.bookId, bookIdFromRoute].filter(Boolean));
  const pool = books.filter((b) => !isArchived(b) || keep.has(b.id));
  if (!pool.length) {
    app.innerHTML = `${header("Log a past session", { back: "#/" })}
      <main class="wrap"><p>Everything in your library is in the archive. Bring an item back first, or add something new.</p>
        <div class="actions"><a class="btn primary" href="#/archive">Open the archive</a><a class="btn" href="#/book/new">Add to library</a></div></main>`;
    return;
  }
  const sorted = booksByRecent(pool, all);
  let bookId = session?.bookId || bookIdFromRoute || sorted[0].id;
  if (!pool.some((b) => b.id === bookId)) bookId = sorted[0].id;

  const fromFor = (id) => currentPosition(all.filter((s) => s.bookId === id && s.id !== sessionId));
  const v = session || { date: todayISO(), startTime: "", minutes: "", from: fromFor(bookId), to: "", note: "" };
  const back = editing ? `#/book/${esc(session.bookId)}` : bookIdFromRoute ? `#/book/${esc(bookIdFromRoute)}` : "#/";

  app.innerHTML = `${header(editing ? "Edit session" : "Log a past session", { back })}
    <main class="wrap">
      ${editing ? "" : `<p class="muted intro">For a session you already did. To time one as you go, use <a href="#/start${bookIdFromRoute ? "/" + esc(bookIdFromRoute) : ""}">Start a session</a>.</p>`}
      <form id="f" class="form" novalidate>
        <label>From your library
          <select name="book">
            ${sorted.map((b) => `<option value="${esc(b.id)}" ${b.id === bookId ? "selected" : ""}>${esc(b.title)}</option>`).join("")}
          </select>
        </label>
        <div class="two">
          <label>Date<input name="date" type="date" required value="${esc(v.date)}"></label>
          <label><span>Start time <small>optional</small></span><input name="startTime" type="time" value="${esc(v.startTime || "")}"></label>
        </div>
        <label><span>Minutes read <small>optional</small></span><input name="minutes" type="number" inputmode="numeric" min="0" value="${esc(v.minutes ?? "")}"></label>
        <div class="two">
          <label><span data-unit="from">From page</span><input name="from" ${POS_NUM_ATTRS} required></label>
          <label><span data-unit="to">To page</span><input name="to" ${POS_NUM_ATTRS} required></label>
        </div>
        ${editing && session.notes?.length ? `<div>
          <h2 class="small-h">Notes along the way</h2>
          <p class="hint">Edits and deletions here are saved when you tap "Save changes".</p>
          <div id="noteList"></div>
        </div>` : ""}
        <label><span>${editing && session.notes?.length ? "Final thoughts" : "What did you think?"} <small>optional</small></span>
          <textarea name="note" rows="5" placeholder="An idea that stayed with you, a passage worth remembering, a question">${esc(v.note)}</textarea>
        </label>
        <div id="stopField">${stopFieldHTML(books.find((b) => b.id === bookId), stopFieldValue(session))}</div>
        <p class="error" id="err" role="alert"></p>
        <button class="btn primary" type="submit">${editing ? "Save changes" : "Save session"}</button>
        <a class="btn" href="${back}">Cancel</a>
        ${editing ? `<button class="btn danger" type="button" id="del">Delete session</button>` : ""}
      </form>
    </main>`;

  const form = document.getElementById("f");
  const err = document.getElementById("err");
  let fromTouched = editing;

  // Notes taken during the session: edited here, saved with "Save changes".
  let notes = [...(session?.notes || [])];
  const noteList = document.getElementById("noteList");
  if (noteList) {
    mountNotesEditor(noteList, {
      book: books.find((b) => b.id === bookId),
      startedAt: sessionStart(session),
      read: () => notes,
      write: (next) => { notes = next; },
    });
  }

  const bookById = (id) => books.find((b) => b.id === id);
  let shownUnit = null;
  const applyUnit = (first = false) => {
    const book = bookById(form.book.value);
    const u = unitOf(book);
    document.querySelector('[data-unit="from"]').textContent = `From ${u.label}`;
    document.querySelector('[data-unit="to"]').textContent = `To ${u.label}`;
    if (first) {
      setPosInput(form.from, book); setPosInput(form.to, book);
      form.from.value = posValue(book, v.from);
      form.to.value = posValue(book, v.to);
    } else if (book.unit !== shownUnit) {
      // Different kind of position (e.g. pages → time): start these fields over.
      setPosInput(form.from, book); setPosInput(form.to, book);
      form.from.value = posValue(book, fromFor(book.id));
      form.to.value = "";
      fromTouched = false;
    }
    if (!first) {
      const keep = form.stop?.value || "";
      document.getElementById("stopField").innerHTML = stopFieldHTML(book, isTime(book) ? "" : keep);
    }
    shownUnit = book.unit;
  };
  applyUnit(true);

  form.from.addEventListener("input", () => (fromTouched = true));
  form.book.addEventListener("change", () => {
    applyUnit();
    if (!fromTouched) form.from.value = posValue(bookById(form.book.value), fromFor(form.book.value));
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    const book = bookById(form.book.value);
    const u = unitOf(book);
    const from = readPos(book, form.from.value);
    const to = readPos(book, form.to.value);
    const minutes = wholeNumber(form.minutes.value);

    if (!form.date.value) return (err.textContent = "Please choose the date you read.");
    const help = isTime(book) ? ` ${TIME_HELP}` : "";
    if (from === null || Number.isNaN(from)) return (err.textContent = `Please enter the ${u.one} you started at.${help}`);
    if (to === null || Number.isNaN(to)) return (err.textContent = `Please enter the ${u.one} you stopped at.${help}`);
    if (to < from) return (err.textContent = `The ending ${u.one} (${pos(book, to)}) can't be less than the start ${u.one} (${pos(book, from)}).`);
    if (book.total && to > book.total) return (err.textContent = tooFar(book));
    if (Number.isNaN(minutes)) return (err.textContent = "Minutes should be a whole number, or left empty.");

    await db.saveSession({
      id: session?.id || db.newId(),
      bookId: book.id,
      date: form.date.value,
      startTime: form.startTime.value || "",
      minutes,
      from,
      to,
      note: form.note.value.trim(),
      notes: notesInOrder(notes),
      ...stopFields(form.stop.value),
      ...(session?.startedAt ? { startedAt: session.startedAt } : {}),
      createdAt: session?.createdAt || Date.now(),
    });
    flash = editing ? "Session updated." : `Saved. You're now at ${pos(book, to)}.`;
    go(`#/book/${book.id}`);
  });

  document.getElementById("del")?.addEventListener("click", async () => {
    if (!confirm("Delete this session? This can't be undone.")) return;
    await db.deleteSession(session.id);
    flash = "Session deleted.";
    go(`#/book/${session.bookId}`);
  });
}
