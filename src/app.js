import * as db from "./db.js";
import {
  esc, todayISO, nowTime, formatDate, formatTime, formatMinutes,
  unitOf, pos, byReadingOrder, currentPosition, percent, safeLink,
} from "./format.js";
import { getTimer, startTimer, clearTimer, elapsedMs, elapsedMinutes, formatElapsed } from "./timer.js";

const app = document.getElementById("app");
let tick = null;

const go = (hash) => {
  if (location.hash === hash) route();
  else location.hash = hash;
};

// ---------- Routing ----------
// #/                  home
// #/book/new          add a book
// #/book/:id          a book and its journal
// #/book/:id/edit     edit a book
// #/log[/:bookId]     log a new session
// #/session/:id       edit a session

async function route() {
  clearInterval(tick);
  tick = null;
  window.scrollTo(0, 0);
  const h = location.hash || "#/";
  let m;
  try {
    if ((m = h.match(/^#\/book\/new$/))) return await bookForm();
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

addEventListener("hashchange", route);
route();

// ---------- Shared pieces ----------

function header(title, { back, sub } = {}) {
  return `<header class="band"><div class="wrap">
    ${back ? `<a class="back" href="${back}">‹ Back</a>` : ""}
    <h1>${esc(title)}</h1>
    ${sub ? `<p class="sub">${sub}</p>` : ""}
  </div></header>`;
}

function timerBanner(books) {
  const t = getTimer();
  if (!t) return "";
  const book = books.find((b) => b.id === t.bookId);
  return `<a class="timer-banner" href="#/log${t.bookId ? "/" + esc(t.bookId) : ""}">
    <span>Reading${book ? ` <i>${esc(book.title)}</i>` : ""}</span>
    <b data-elapsed>${formatElapsed(elapsedMs(t))}</b>
    <span class="go">Stop and log ›</span>
  </a>`;
}

function startTick() {
  clearInterval(tick);
  const t = getTimer();
  if (!t) return;
  const update = () =>
    document.querySelectorAll("[data-elapsed]").forEach((el) => (el.textContent = formatElapsed(elapsedMs(t))));
  update();
  tick = setInterval(update, 1000);
}

const groupByBook = (sessions) =>
  sessions.reduce((acc, s) => ((acc[s.bookId] ||= []).push(s), acc), {});

function progressText(book, n) {
  const p = percent(n, book.total);
  return book.total ? `${pos(book, n)} of ${book.total} · ${p}%` : pos(book, n);
}

// ---------- Home ----------

async function home() {
  const [books, sessions] = await Promise.all([db.getBooks(), db.getSessions()]);
  const grouped = groupByBook(sessions);

  const rows = books
    .map((b) => {
      const s = (grouped[b.id] || []).sort(byReadingOrder);
      return { b, count: s.length, cur: currentPosition(s), last: s.at(-1) || null };
    })
    .sort((x, y) => (y.last?.date || "").localeCompare(x.last?.date || "") || (y.b.updatedAt || 0) - (x.b.updatedAt || 0));

  const sub = sessions.length
    ? `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"} logged`
    : "Your reading journal and habit tracker";

  if (!books.length) {
    app.innerHTML = `${header("Reading Log", { sub })}
      <main class="wrap">
        <section class="empty-state">
          <h2>Start with a book</h2>
          <p>Add the book you're reading. Then log each session: from which page to which page, when, for how long, and what you thought.</p>
          <a class="btn primary" href="#/book/new">Add a book</a>
        </section>
      </main>`;
    return;
  }

  const running = getTimer();
  app.innerHTML = `${header("Reading Log", { sub })}
    <main class="wrap">
      ${timerBanner(books)}
      <div class="actions">
        <a class="btn primary" href="#/log">Log a session</a>
        ${running ? "" : `<button type="button" class="btn" id="start">Start reading timer</button>`}
      </div>

      <h2>Your books</h2>
      <div class="cards">
        ${rows.map(({ b, count, cur, last }) => {
          const p = percent(cur, b.total);
          return `<a class="card" href="#/book/${esc(b.id)}">
            <span class="t">${esc(b.title)}</span>
            ${b.author ? `<span class="a">${esc(b.author)}</span>` : ""}
            ${p !== null ? `<span class="bar"><b style="width:${p}%"></b></span>` : ""}
            <span class="m">${esc(progressText(b, cur))} · ${count} ${count === 1 ? "session" : "sessions"}${last ? ` · last read ${esc(formatDate(last.date))}` : ""}</span>
          </a>`;
        }).join("")}
      </div>
      <a class="btn" href="#/book/new">Add a book</a>
    </main>`;

  startTick();
  document.getElementById("start")?.addEventListener("click", () => {
    startTimer(rows[0]?.b.id);
    home();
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

  app.innerHTML = `${header(book.title, { back: "#/", sub: book.author ? esc(book.author) : "" })}
    <main class="wrap">
      <section class="progress">
        <div class="where"><b>${esc(pos(book, cur))}</b>${book.total ? `<span>of ${book.total} ${u.many} · ${p}%</span>` : ""}</div>
        ${p !== null ? `<div class="bar big"><b style="width:${p}%"></b></div>` : ""}
        <p class="muted">${sessions.length} ${sessions.length === 1 ? "session" : "sessions"} · ${read} ${read === 1 ? u.one : u.many} read${minutes ? ` · ${formatMinutes(minutes)}` : ""}</p>
      </section>

      <div class="actions">
        <a class="btn primary" href="#/log/${esc(book.id)}">Log a session</a>
        ${link ? `<a class="btn" href="${esc(link)}" target="_blank" rel="noopener">Open book</a>` : ""}
        <a class="btn" href="#/book/${esc(book.id)}/edit">Edit book</a>
      </div>

      <h2>Journal</h2>
      ${journal.length ? journal.map((s) => `
        <article class="entry">
          <div class="eh">
            <b>${esc(formatDate(s.date))}</b>
            <span>${[formatTime(s.startTime), formatMinutes(s.minutes)].filter(Boolean).map(esc).join(" · ")}</span>
          </div>
          <div class="range">${esc(pos(book, s.from))} → ${esc(pos(book, s.to))} <em>+${Math.max(0, s.to - s.from)}</em></div>
          ${s.note ? `<p>${esc(s.note)}</p>` : ""}
          <a class="edit" href="#/session/${esc(s.id)}">Edit</a>
        </article>`).join("") : `<p class="muted">No sessions yet. Log your first one above.</p>`}
    </main>`;
}

// ---------- Add or edit a book ----------

async function bookForm(id) {
  const book = id ? await db.getBook(id) : null;
  if (id && !book) return go("#/");
  const v = book || { title: "", author: "", unit: "page", total: "", link: "" };

  app.innerHTML = `${header(book ? "Edit book" : "Add a book", { back: book ? `#/book/${esc(book.id)}` : "#/" })}
    <main class="wrap">
      <form id="f" class="form" novalidate>
        <label>Title<input name="title" required value="${esc(v.title)}" autocomplete="off"></label>
        <label><span>Author <small>optional</small></span><input name="author" value="${esc(v.author)}" autocomplete="off"></label>
        <div class="two">
          <label>Count by
            <select name="unit">
              <option value="page" ${v.unit === "page" ? "selected" : ""}>Pages</option>
              <option value="paragraph" ${v.unit === "paragraph" ? "selected" : ""}>Paragraphs</option>
            </select>
          </label>
          <label><span>Total <small>optional</small></span><input name="total" type="number" inputmode="numeric" min="1" value="${esc(v.total ?? "")}"></label>
        </div>
        <label><span>Link <small>optional</small></span><input name="link" type="url" inputmode="url" placeholder="https://…" value="${esc(v.link)}">
          <span class="hint">For an e-book or web page. Leave it empty for a physical book.</span></label>
        <p class="error" id="err" role="alert"></p>
        <button class="btn primary" type="submit">${book ? "Save changes" : "Add book"}</button>
        ${book ? `<button class="btn danger" type="button" id="del">Delete book</button>` : ""}
      </form>
    </main>`;

  const form = document.getElementById("f");
  const err = document.getElementById("err");
  form.title.focus();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = form.title.value.trim();
    const totalRaw = form.total.value.trim();
    const total = totalRaw ? Math.round(Number(totalRaw)) : null;
    const link = safeLink(form.link.value);
    if (!title) return (err.textContent = "Please give the book a title.");
    if (totalRaw && !(total > 0)) return (err.textContent = "The total should be a number above zero, or left empty.");
    if (link === null) return (err.textContent = "The link should be a web address, like https://example.com/book");

    const saved = {
      id: book?.id || db.newId(),
      title,
      author: form.author.value.trim(),
      unit: form.unit.value,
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
    await db.deleteBook(book.id);
    go("#/");
  });
}

// ---------- Log or edit a session ----------

async function sessionForm(sessionId, bookIdFromRoute) {
  const [books, all] = await Promise.all([db.getBooks(), db.getSessions()]);
  if (!books.length) {
    app.innerHTML = `${header("Log a session", { back: "#/" })}
      <main class="wrap"><p>Add a book first, then you can log sessions for it.</p><a class="btn primary" href="#/book/new">Add a book</a></main>`;
    return;
  }
  const session = sessionId ? await db.getSession(sessionId) : null;
  if (sessionId && !session) return go("#/");
  const editing = !!session;

  books.sort((a, b) => a.title.localeCompare(b.title));
  const recent = [...all].sort(byReadingOrder).at(-1);
  const timer = editing ? null : getTimer();
  let bookId = session?.bookId || bookIdFromRoute || timer?.bookId || recent?.bookId || books[0].id;
  if (!books.some((b) => b.id === bookId)) bookId = books[0].id;

  const fromFor = (id) => currentPosition(all.filter((s) => s.bookId === id && s.id !== sessionId));
  const v = session || {
    date: todayISO(), startTime: nowTime(), minutes: "", from: fromFor(bookId), to: "", note: "",
  };
  const back = editing ? `#/book/${esc(session.bookId)}` : bookIdFromRoute ? `#/book/${esc(bookIdFromRoute)}` : "#/";

  app.innerHTML = `${header(editing ? "Edit session" : "Log a session", { back })}
    <main class="wrap">
      <form id="f" class="form" novalidate>
        <label>Book
          <select name="book">
            ${books.map((b) => `<option value="${esc(b.id)}" ${b.id === bookId ? "selected" : ""}>${esc(b.title)}</option>`).join("")}
          </select>
        </label>

        ${editing ? "" : `<div class="timer" id="timer"></div>`}

        <div class="two">
          <label>Date<input name="date" type="date" required value="${esc(v.date)}"></label>
          <label><span>Start time <small>optional</small></span><input name="startTime" type="time" value="${esc(v.startTime || "")}"></label>
        </div>
        <label><span>Minutes read <small>optional</small></span><input name="minutes" type="number" inputmode="numeric" min="0" value="${esc(v.minutes ?? "")}"></label>

        <div class="two">
          <label><span data-unit="from">From page</span><input name="from" type="number" inputmode="numeric" min="0" required value="${esc(v.from)}"></label>
          <label><span data-unit="to">To page</span><input name="to" type="number" inputmode="numeric" min="0" required value="${esc(v.to)}"></label>
        </div>

        <label><span>What did you think? <small>optional</small></span>
          <textarea name="note" rows="5" placeholder="An idea that stayed with you, a passage worth remembering, a question">${esc(v.note)}</textarea>
        </label>

        <p class="error" id="err" role="alert"></p>
        <button class="btn primary" type="submit">${editing ? "Save changes" : "Save session"}</button>
        ${editing ? `<button class="btn danger" type="button" id="del">Delete session</button>` : ""}
      </form>
    </main>`;

  const form = document.getElementById("f");
  const err = document.getElementById("err");
  let fromTouched = editing;

  const bookById = (id) => books.find((b) => b.id === id);
  const applyUnit = () => {
    const u = unitOf(bookById(form.book.value));
    document.querySelector('[data-unit="from"]').textContent = `From ${u.one}`;
    document.querySelector('[data-unit="to"]').textContent = `To ${u.one}`;
  };
  applyUnit();

  form.from.addEventListener("input", () => (fromTouched = true));
  form.book.addEventListener("change", () => {
    applyUnit();
    if (!fromTouched) form.from.value = fromFor(form.book.value);
  });

  // Timer (new sessions only)
  const timerBox = document.getElementById("timer");
  const stopTimer = () => {
    const t = getTimer();
    if (!t) return;
    const started = new Date(t.startedAt);
    form.minutes.value = elapsedMinutes(t);
    form.date.value = todayISO(started);
    form.startTime.value = nowTime(started);
    clearTimer();
    renderTimer(`Timer stopped at ${formatMinutes(Number(form.minutes.value))}. Now fill in where you stopped.`);
    form.to.focus();
  };
  function renderTimer(message = "") {
    if (!timerBox) return;
    clearInterval(tick);
    const t = getTimer();
    if (t) {
      timerBox.innerHTML = `<div class="running"><span>Reading for</span><b data-elapsed>${formatElapsed(elapsedMs(t))}</b></div>
        <div class="row"><button type="button" class="btn primary" id="stop">Stop timer</button><button type="button" class="btn" id="cancel">Cancel</button></div>`;
      startTick();
      timerBox.querySelector("#stop").addEventListener("click", stopTimer);
      timerBox.querySelector("#cancel").addEventListener("click", () => { clearTimer(); renderTimer(); });
    } else {
      timerBox.innerHTML = `${message ? `<p class="ok">${esc(message)}</p>` : ""}
        <button type="button" class="btn" id="go">Start reading timer</button>
        <span class="hint">Or just type the minutes below.</span>`;
      timerBox.querySelector("#go").addEventListener("click", () => {
        startTimer(form.book.value);
        form.date.value = todayISO();
        form.startTime.value = nowTime();
        renderTimer();
      });
    }
  }
  renderTimer();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    err.textContent = "";
    if (!editing && getTimer() && !form.minutes.value) stopTimer();

    const book = bookById(form.book.value);
    const u = unitOf(book);
    const from = Math.round(Number(form.from.value));
    const to = Math.round(Number(form.to.value));
    const minutesRaw = form.minutes.value.trim();
    const minutes = minutesRaw ? Math.round(Number(minutesRaw)) : null;

    if (!form.date.value) return (err.textContent = "Please choose the date you read.");
    if (form.from.value === "" || !(from >= 0)) return (err.textContent = `Please enter the ${u.one} you started at.`);
    if (form.to.value === "" || !(to >= 0)) return (err.textContent = `Please enter the ${u.one} you stopped at.`);
    if (to < from) return (err.textContent = `"To" should be the same as or after "From".`);
    if (book.total && to > book.total) return (err.textContent = `This book has ${book.total} ${u.many}.`);
    if (minutesRaw && !(minutes >= 0)) return (err.textContent = "Minutes should be a number, or left empty.");

    const saved = {
      id: session?.id || db.newId(),
      bookId: book.id,
      date: form.date.value,
      startTime: form.startTime.value || "",
      minutes,
      from,
      to,
      note: form.note.value.trim(),
      createdAt: session?.createdAt || Date.now(),
    };
    await db.saveSession(saved);
    go(`#/book/${book.id}`);
  });

  document.getElementById("del")?.addEventListener("click", async () => {
    if (!confirm("Delete this session? This can't be undone.")) return;
    await db.deleteSession(session.id);
    go(`#/book/${session.bookId}`);
  });
}
