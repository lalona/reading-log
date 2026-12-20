// The Write tab: topics, entries, the editor (with autosave), sources, and
// "Send to a topic" from reading. Screens get shared UI helpers from app.js as `ui`:
//   ui.app, ui.header(title, opts), ui.go(hash), ui.setFlash(msg), ui.takeFlash(), ui.plural(n, word)

import * as db from "./db.js";
import { esc, todayISO, formatDate, currentPosition } from "./format.js";
import { posAttrs, posValue, readPos, setPosInput, TIME_HELP } from "./fields.js";
import { KINDS, countWords, wordsAdded, sourceLabel, makeSource, entryHeading, topicToMarkdown, markdownFileName } from "./writing.js";

// ---------- Autosave safety ----------
// The open editor registers a flush function; the router calls it before leaving,
// and it also runs when the app goes to the background.

let pendingFlush = null;
export async function flushPending() {
  if (pendingFlush) await pendingFlush();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flushPending();
});
addEventListener("pagehide", () => flushPending());

// ---------- Send to a topic (from reading) ----------
// app.js sets this, then opens #/send: { text, source, returnTo }.

let pendingSend = null;
export function sendToTopic(payload) {
  pendingSend = payload;
  location.hash = "#/send";
}

// ---------- Shared pieces ----------

const shortDate = (ms) => new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function sourceHTML(s, { removable = false, index } = {}) {
  return `<div class="source">
    ${s.quote ? `<q>${esc(s.quote)}</q>` : ""}
    <span class="source-label">${s.bookId ? `<a href="#/book/${esc(s.bookId)}">${esc(sourceLabel(s))}</a>` : esc(sourceLabel(s))}</span>
    ${removable ? `<button type="button" class="btn small danger" data-remove-source="${index}">Remove</button>` : ""}
  </div>`;
}

const kindTag = (kind) => `<span class="kind-tag k-${esc(kind)}">${esc(KINDS[kind]?.label || "Note")}</span>`;

async function topicsWithStats() {
  const [topics, entries] = await Promise.all([db.getTopics(), db.getEntries()]);
  const stats = {};
  for (const e of entries) {
    const st = (stats[e.topicId] ||= { count: 0, last: 0, words: 0 });
    st.count++;
    st.words += e.words || 0;
    st.last = Math.max(st.last, e.updatedAt || 0);
  }
  const list = topics
    .map((t) => ({ ...t, ...(stats[t.id] || { count: 0, last: 0, words: 0 }) }))
    .sort((a, b) => Math.max(b.last, b.updatedAt || 0) - Math.max(a.last, a.updatedAt || 0));
  return { list, entries };
}

// ---------- #/write: topics ----------

export async function writeView(ui) {
  const { list, entries } = await topicsWithStats();
  const sub = list.length
    ? `${ui.plural(list.length, "topic")} · ${ui.plural(entries.length, "entry", "entries")}`
    : "Your thoughts, notes and drafts, by topic";

  ui.app.innerHTML = `${ui.header("Write", { sub, tab: "write" })}
    <main class="wrap">
      ${ui.takeFlash()}
      ${list.length ? `<div class="actions"><a class="btn primary" href="#/entry/new">New entry</a></div>` : ""}
      ${list.length ? `<h2>Your topics</h2>
      <div class="cards">${list.map((t) => `
        <a class="card topic-card" href="#/topic/${esc(t.id)}">
          <span class="t">${esc(t.title)}</span>
          ${t.description ? `<span class="a">${esc(t.description)}</span>` : ""}
          <span class="m">${ui.plural(t.count, "entry", "entries")}${t.words ? ` · ${ui.plural(t.words, "word")}` : ""}${t.last ? ` · last written ${esc(shortDate(t.last))}` : ""}</span>
        </a>`).join("")}</div>` : `<section class="empty-state">
          <h2>Start with a topic</h2>
          <p>A topic is a theme you want to think and write about, like <i>El bien común</i> or <i>Trabajo y dignidad</i>. Inside it you can add quick thoughts, notes or long drafts, and send notes from your reading.</p>
        </section>`}

      <form id="newTopic" class="form new-topic" novalidate>
        <h2>${list.length ? "New topic" : "Your first topic"}</h2>
        <label>Topic<input name="title" required autocomplete="off" placeholder="e.g. El bien común"></label>
        <label><span>What it's about <small>optional</small></span><input name="description" autocomplete="off"></label>
        <p class="error" id="err" role="alert"></p>
        <button class="btn ${list.length ? "" : "primary"}" type="submit">Create topic</button>
      </form>
    </main>`;

  const form = document.getElementById("newTopic");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = form.title.value.trim();
    if (!title) return (document.getElementById("err").textContent = "Give the topic a name.");
    if (list.some((t) => t.title.toLowerCase() === title.toLowerCase())) {
      return (document.getElementById("err").textContent = "You already have a topic with that name.");
    }
    const topic = { id: db.newId(), title, description: form.description.value.trim(), createdAt: Date.now() };
    await db.saveTopic(topic);
    ui.go(`#/topic/${topic.id}`);
  });
}

// ---------- #/topic/:id ----------

export async function topicView(ui, id) {
  const topic = await db.getTopic(id);
  if (!topic) return ui.go("#/write");
  const entries = (await db.getEntriesForTopic(id)).sort((a, b) => b.createdAt - a.createdAt);
  const words = entries.reduce((n, e) => n + (e.words || 0), 0);

  ui.app.innerHTML = `${ui.header(topic.title, { back: "#/write", sub: topic.description ? esc(topic.description) : "" })}
    <main class="wrap">
      ${ui.takeFlash()}
      <p class="muted topic-stats">${ui.plural(entries.length, "entry", "entries")}${words ? ` · ${ui.plural(words, "word")}` : ""}</p>
      <div class="actions">
        <a class="btn primary" href="#/entry/new/${esc(topic.id)}">Write</a>
        ${entries.length ? `<button type="button" class="btn" id="export">Export as Markdown</button>` : ""}
      </div>
      <p class="error" id="exportErr" role="alert"></p>

      ${entries.length ? entries.map((e) => `
        <article class="entry-card" data-id="${esc(e.id)}">
          <div class="eh">${kindTag(e.kind)}<span>${esc(formatDate(todayISO(new Date(e.createdAt))))}${e.updatedAt - e.createdAt > 60000 ? " · edited" : ""}</span></div>
          ${e.title ? `<h3>${esc(e.title)}</h3>` : ""}
          ${e.text ? `<div class="entry-text clamp">${esc(e.text)}</div>
          <button type="button" class="link-btn more" hidden>Read more</button>` : ""}
          ${(e.sources || []).map((s) => sourceHTML(s)).join("")}
          <a class="edit" href="#/entry/${esc(e.id)}">Edit</a>
        </article>`).join("") : `<p class="muted">Nothing here yet. Tap "Write" to add a first thought, or send a note from your reading.</p>`}

      <details class="topic-edit">
        <summary>Edit topic</summary>
        <form id="tf" class="form" novalidate>
          <label>Topic<input name="title" required value="${esc(topic.title)}"></label>
          <label><span>What it's about <small>optional</small></span><input name="description" value="${esc(topic.description)}"></label>
          <p class="error" id="terr" role="alert"></p>
          <button class="btn primary" type="submit">Save topic</button>
          <button class="btn danger" type="button" id="delTopic">Delete topic</button>
        </form>
      </details>
    </main>`;

  // "Read more" only where the text is actually cut off.
  ui.app.querySelectorAll(".entry-card").forEach((card) => {
    const text = card.querySelector(".entry-text");
    const more = card.querySelector(".more");
    if (text && more && text.scrollHeight > text.clientHeight + 4) {
      more.hidden = false;
      more.addEventListener("click", () => {
        const open = text.classList.toggle("clamp");
        more.textContent = open ? "Read more" : "Show less";
      });
    }
  });

  document.getElementById("export")?.addEventListener("click", async () => {
    const md = topicToMarkdown(topic, entries);
    const file = new File([md], markdownFileName(topic.title), { type: "text/markdown" });
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: topic.title });
        return;
      }
    } catch (e) {
      if (e?.name === "AbortError") return;
    }
    const url = URL.createObjectURL(file);
    const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });

  const tf = document.getElementById("tf");
  tf.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = tf.title.value.trim();
    if (!title) return (document.getElementById("terr").textContent = "Give the topic a name.");
    await db.saveTopic({ ...topic, title, description: tf.description.value.trim() });
    ui.setFlash("Topic saved.");
    topicView(ui, id);
  });
  document.getElementById("delTopic").addEventListener("click", async () => {
    const msg = entries.length
      ? `Delete "${topic.title}" and its ${ui.plural(entries.length, "entry", "entries")}? This can't be undone.`
      : `Delete "${topic.title}"?`;
    if (!confirm(msg)) return;
    await db.deleteTopic(topic.id);
    ui.setFlash(`Deleted "${topic.title}".`);
    ui.go("#/write");
  });
}

// ---------- Source picker (used by the editor and Send to a topic) ----------

// Renders an "Add a source" panel into `box`; calls onAdd(source) when added.
async function mountSourcePicker(box, onAdd) {
  const [books, sessions] = await Promise.all([db.getBooks(), db.getSessions()]);
  if (!books.length) {
    box.innerHTML = `<p class="hint">Add something to your library first to cite it here.</p>`;
    return;
  }
  books.sort((a, b) => a.title.localeCompare(b.title));
  const posOf = (id) => currentPosition(sessions.filter((s) => s.bookId === id));
  box.innerHTML = `<div class="source-picker">
    <label>From your library
      <select data-sp="book">${(() => {
        const opt = (b) => `<option value="${esc(b.id)}">${esc(b.title)}</option>`;
        const active = books.filter((b) => !b.archivedAt), archived = books.filter((b) => b.archivedAt);
        return archived.length
          ? `<optgroup label="Active">${active.map(opt).join("")}</optgroup><optgroup label="Archive">${archived.map(opt).join("")}</optgroup>`
          : active.map(opt).join("");
      })()}</select>
    </label>
    <label><span><span data-sp="unit">Page</span> <small>optional</small></span><input data-sp="pos"></label>
    <label><span>Quote <small>optional</small></span><textarea data-sp="quote" rows="3" placeholder="The words you want to keep"></textarea></label>
    <p class="error" data-sp="err" role="alert"></p>
    <div class="row"><button type="button" class="btn primary" data-sp="add">Add source</button><button type="button" class="btn" data-sp="cancel">Cancel</button></div>
  </div>`;
  const $ = (k) => box.querySelector(`[data-sp="${k}"]`);
  const sync = () => {
    const book = books.find((b) => b.id === $("book").value);
    const label = book.unit === "time" ? "Time" : book.unit === "percent" ? "Position (%)" : book.unit === "paragraph" ? "Paragraph" : "Page";
    $("unit").textContent = label;
    setPosInput($("pos"), book);
    $("pos").value = posValue(book, posOf(book.id) || "");
  };
  $("book").addEventListener("change", sync);
  sync();
  $("cancel").addEventListener("click", () => (box.innerHTML = ""));
  $("add").addEventListener("click", () => {
    const book = books.find((b) => b.id === $("book").value);
    const p = readPos(book, $("pos").value);
    if (Number.isNaN(p)) return ($("err").textContent = book.unit === "time" ? `${TIME_HELP} Or leave it empty.` : "The position should be a whole number, or left empty.");
    if (book.total && p > book.total) return ($("err").textContent = "That's past the end.");
    onAdd(makeSource(book, p, $("quote").value));
    box.innerHTML = "";
  });
}

// ---------- #/entry/new[/:topicId] and #/entry/:id: the editor ----------

export async function entryView(ui, entryId, topicIdFromRoute) {
  const topics = (await db.getTopics()).sort((a, b) => a.title.localeCompare(b.title));
  const existing = entryId ? await db.getEntry(entryId) : null;
  if (entryId && !existing) return ui.go("#/write");
  if (!topics.length) {
    ui.setFlash("Create a topic first, then write in it.");
    return ui.go("#/write");
  }

  // The most recently active topic is the default for a new entry.
  const recent = [...topics].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
  const entry = existing ? { ...existing, sources: [...(existing.sources || [])] } : {
    id: null, topicId: topics.some((t) => t.id === topicIdFromRoute) ? topicIdFromRoute : recent.id,
    kind: "thought", title: "", text: "", words: 0, sources: [], createdAt: null,
  };
  let savedText = existing ? existing.text : ""; // words are counted against what's already saved
  const back = () => `#/topic/${entry.topicId}`;

  ui.app.innerHTML = `${ui.header(existing ? "Edit entry" : "New entry", { back: back() })}
    <main class="wrap editor">
      <form id="ef" class="form" novalidate>
        <div class="editor-top">
          <label class="topic-pick">Topic
            <select name="topic">${topics.map((t) => `<option value="${esc(t.id)}" ${t.id === entry.topicId ? "selected" : ""}>${esc(t.title)}</option>`).join("")}</select>
          </label>
          <div class="kinds" role="group" aria-label="Kind of entry">
            ${Object.entries(KINDS).map(([k, v]) => `<button type="button" data-kind="${k}" aria-pressed="${k === entry.kind}">${esc(v.label)}</button>`).join("")}
          </div>
        </div>
        <label class="sr" for="etitle">Title</label>
        <input id="etitle" name="title" class="title-input" placeholder="Title (optional)" value="${esc(entry.title)}" autocomplete="off">
        <label class="sr" for="etext">Text</label>
        <textarea id="etext" name="text" class="write-area" placeholder="Write here…">${esc(entry.text)}</textarea>
        <div class="editor-status"><span id="wc"></span><span id="saved" aria-live="polite"></span></div>

        <section class="sources">
          <h2 class="small-h">Sources</h2>
          <div id="sourceList"></div>
          <div id="sourcePicker"></div>
          <button type="button" class="btn" id="addSource">Add a source</button>
        </section>

        <p class="error" id="err" role="alert"></p>
        <button type="button" class="btn primary" id="done">Done</button>
        ${existing ? `<button type="button" class="btn danger" id="delEntry">Delete entry</button>` : ""}
      </form>
    </main>`;

  const form = document.getElementById("ef");
  const text = document.getElementById("etext");
  const wc = document.getElementById("wc");
  const savedEl = document.getElementById("saved");
  const err = document.getElementById("err");

  const grow = () => { text.style.height = "auto"; text.style.height = Math.max(240, text.scrollHeight + 2) + "px"; };
  const isEmpty = () => !text.value.trim() && !form.title.value.trim() && !entry.sources.some((s) => s.quote);
  const showCount = () => (wc.textContent = ui.plural(countWords(text.value), "word"));

  const renderSources = () => {
    document.getElementById("sourceList").innerHTML = entry.sources.length
      ? entry.sources.map((s, i) => sourceHTML(s, { removable: true, index: i })).join("")
      : `<p class="hint">Cite a book, article or video, with an optional quote.</p>`;
  };

  // ---- Autosave
  let timer = null;
  let saving = Promise.resolve();
  const save = async () => {
    clearTimeout(timer);
    timer = null;
    if (isEmpty()) return; // a blank entry is never saved
    const now = Date.now();
    if (!entry.id) { entry.id = db.newId(); entry.createdAt = now; }
    const record = {
      ...entry,
      topicId: form.topic.value,
      title: form.title.value.trim(),
      text: text.value,
      words: countWords(text.value),
    };
    const added = wordsAdded(savedText, record.text);
    const before = savedText;
    savedText = record.text;
    saving = saving.then(() => db.saveEntry(record, { wordsAdded: added, date: todayISO() })).then(
      () => { entry.topicId = record.topicId; savedEl.textContent = "Saved"; },
      (e) => { savedText = before; savedEl.textContent = ""; err.textContent = "Couldn't save. Keep this screen open and try again."; console.error(e); }
    );
    await saving;
  };
  const schedule = () => {
    savedEl.textContent = isEmpty() ? "" : "Saving…";
    clearTimeout(timer);
    timer = setTimeout(save, 700);
  };
  pendingFlush = async () => { if (timer) await save(); else await saving; };

  text.addEventListener("input", () => { grow(); showCount(); schedule(); });
  form.title.addEventListener("input", schedule);
  form.topic.addEventListener("change", schedule);
  form.querySelectorAll("[data-kind]").forEach((b) => b.addEventListener("click", () => {
    entry.kind = b.dataset.kind;
    form.querySelectorAll("[data-kind]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    schedule();
  }));

  // ---- Sources
  document.getElementById("addSource").addEventListener("click", () =>
    mountSourcePicker(document.getElementById("sourcePicker"), (source) => {
      entry.sources.push(source);
      renderSources();
      schedule();
    }));
  document.getElementById("sourceList").addEventListener("click", (e) => {
    const b = e.target.closest("[data-remove-source]");
    if (!b) return;
    entry.sources.splice(Number(b.dataset.removeSource), 1);
    renderSources();
    schedule();
  });

  // ---- Done / delete
  document.getElementById("done").addEventListener("click", async () => {
    if (isEmpty() && existing) {
      if (!confirm("This entry is empty. Delete it?")) return;
      clearTimeout(timer);
      pendingFlush = null;
      await db.deleteEntry(existing.id);
      ui.setFlash("Entry deleted.");
      return ui.go(back());
    }
    await save();
    pendingFlush = null;
    if (!isEmpty()) ui.setFlash(existing ? "Entry saved." : "Entry added.");
    ui.go(`#/topic/${form.topic.value}`);
  });
  document.getElementById("delEntry")?.addEventListener("click", async () => {
    if (!confirm("Delete this entry? This can't be undone.")) return;
    clearTimeout(timer);
    pendingFlush = null;
    await db.deleteEntry(existing.id);
    ui.setFlash("Entry deleted.");
    ui.go(back());
  });

  renderSources();
  showCount();
  grow();
  if (!existing) text.focus();
}

// ---------- #/send: Send to a topic ----------

export async function sendView(ui) {
  const payload = pendingSend;
  if (!payload) return ui.go("#/write"); // e.g. after a reload
  const topics = (await db.getTopics()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const returnTo = payload.returnTo || "#/";
  const source = payload.source;

  ui.app.innerHTML = `${ui.header("Send to a topic", { back: returnTo })}
    <main class="wrap">
      <form id="sf" class="form" novalidate>
        ${source ? `<div><span class="k">From</span>${sourceHTML(source)}</div>` : ""}
        <label><span>${source?.quote ? "Your thought about it" : "Text"} <small>${source?.quote ? "optional" : "you can edit it"}</small></span>
          <textarea name="text" rows="5">${esc(payload.text || "")}</textarea></label>
        <fieldset class="topic-list">
          <legend>Topic</legend>
          ${topics.map((t, i) => `<label class="topic-opt"><input type="radio" name="topic" value="${esc(t.id)}" ${i === 0 ? "checked" : ""}><span>${esc(t.title)}</span></label>`).join("")}
          <label class="topic-opt"><input type="radio" name="topic" value="__new" ${topics.length ? "" : "checked"}><span>New topic…</span></label>
          <input name="newTopic" placeholder="Name of the new topic" autocomplete="off" ${topics.length ? "hidden" : ""}>
        </fieldset>
        <p class="error" id="err" role="alert"></p>
        <button class="btn primary" type="submit">Save to topic</button>
        <a class="btn" href="${esc(returnTo)}">Cancel</a>
      </form>
    </main>`;

  const form = document.getElementById("sf");
  const err = document.getElementById("err");
  const newField = form.newTopic;
  form.querySelectorAll('input[name="topic"]').forEach((r) => r.addEventListener("change", () => {
    newField.hidden = form.topic.value !== "__new";
    if (!newField.hidden) newField.focus();
  }));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const body = form.text.value;
    if (!body.trim() && !source?.quote) return (err.textContent = "Write something to save.");
    let topicId = form.topic.value;
    let topicTitle;
    if (topicId === "__new") {
      const title = newField.value.trim();
      if (!title) return (err.textContent = "Give the new topic a name.");
      const found = topics.find((t) => t.title.toLowerCase() === title.toLowerCase());
      if (found) { topicId = found.id; topicTitle = found.title; }
      else {
        const t = { id: db.newId(), title, description: "", createdAt: Date.now() };
        await db.saveTopic(t);
        topicId = t.id;
        topicTitle = title;
      }
    } else {
      topicTitle = topics.find((t) => t.id === topicId)?.title;
    }
    const now = Date.now();
    await db.saveEntry({
      id: db.newId(), topicId, kind: "note", title: "", text: body.trim(), words: countWords(body),
      sources: source ? [source] : [], createdAt: now,
    }, { wordsAdded: wordsAdded(payload.text || "", body), date: todayISO() }); // only new words count as writing
    pendingSend = null;
    ui.setFlash(`Sent to "${topicTitle}".`);
    ui.go(returnTo);
  });
}

// ---------- Helpers for app.js ----------

export const entryHeadingFor = (entry) => entryHeading(entry) || "Untitled";

// Builds the payload for a note taken while reading or watching.
export const sendPayload = (book, { text = "", position = null, quote = "", returnTo }) =>
  ({ text, source: makeSource(book, position, quote), returnTo });

