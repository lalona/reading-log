// Backup file format, checking and merging. Pure functions (no browser APIs),
// so they can be tested with Node.
//
// File: {
//   app: "reading-log", format: 2, exportedAt: <ms>,
//   data: { books, sessions, settings: [{ key, value }], topics, entries, writingDays }
// }
// Format 1 (before writing) had no topics, entries or writingDays; it still restores.

export const APP_ID = "reading-log";
export const FORMAT = 2;

export function makeBackup({ books, sessions, settings, topics = [], entries = [], writingDays = [] }, now = Date.now()) {
  return { app: APP_ID, format: FORMAT, exportedAt: now, data: { books, sessions, settings, topics, entries, writingDays } };
}

export function backupFileName(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `reading-log-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const str = (v, max = 20000) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
const time = (v) => (Number.isFinite(v) && v > 0 ? v : null);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const LINK = /^https?:\/\/\S+$/i;
const UNITS = ["page", "paragraph", "percent", "time"];
const TYPES = ["book", "article", "video", "podcast"];

function cleanBook(b) {
  if (!isObj(b) || !str(b.id) || !str(b.title).trim()) return null;
  return {
    id: str(b.id, 200),
    title: str(b.title, 500).trim(),
    author: str(b.author, 500),
    ...(TYPES.includes(b.type) ? { type: b.type } : {}),
    unit: UNITS.includes(b.unit) ? b.unit : "page",
    total: b.unit === "percent" ? 100 : int(b.total) || null,
    link: LINK.test(str(b.link)) ? str(b.link, 4000) : "",
    ...(time(b.archivedAt) ? { archivedAt: b.archivedAt } : {}),
    createdAt: time(b.createdAt) || Date.now(),
    updatedAt: time(b.updatedAt) || time(b.createdAt) || Date.now(),
  };
}

function cleanNote(n) {
  if (!isObj(n) || !str(n.text).trim()) return null;
  return { id: str(n.id, 200) || String(time(n.at) || Math.random()), text: str(n.text), page: int(n.page), at: time(n.at) || Date.now() };
}

function cleanSession(s) {
  if (!isObj(s) || !str(s.id) || !str(s.bookId) || !DATE.test(str(s.date))) return null;
  const from = int(s.from), to = int(s.to);
  if (from === null || to === null || to < from) return null;
  return {
    id: str(s.id, 200),
    bookId: str(s.bookId, 200),
    date: s.date,
    startTime: TIME.test(str(s.startTime)) ? s.startTime : "",
    minutes: int(s.minutes),
    from,
    to,
    note: str(s.note),
    notes: Array.isArray(s.notes) ? s.notes.map(cleanNote).filter(Boolean) : [],
    stopText: str(s.stopText, 2000),
    stopLink: LINK.test(str(s.stopLink)) ? str(s.stopLink, 4000) : "",
    ...(time(s.startedAt) ? { startedAt: s.startedAt } : {}),
    createdAt: time(s.createdAt) || Date.now(),
    updatedAt: time(s.updatedAt) || time(s.createdAt) || Date.now(),
  };
}

const KINDS = ["thought", "note", "draft"];
const TEXT_MAX = 2_000_000; // long drafts

function cleanTopic(t) {
  if (!isObj(t) || !str(t.id) || !str(t.title).trim()) return null;
  return {
    id: str(t.id, 200),
    title: str(t.title, 300).trim(),
    description: str(t.description, 2000),
    createdAt: time(t.createdAt) || Date.now(),
    updatedAt: time(t.updatedAt) || time(t.createdAt) || Date.now(),
  };
}

function cleanSource(x) {
  if (!isObj(x) || !str(x.title).trim()) return null;
  return {
    bookId: str(x.bookId, 200),
    title: str(x.title, 500),
    unit: UNITS.includes(x.unit) ? x.unit : "page",
    pos: int(x.pos),
    quote: str(x.quote, 5000),
  };
}

function cleanEntry(e) {
  if (!isObj(e) || !str(e.id) || !str(e.topicId)) return null;
  const text = str(e.text, TEXT_MAX), title = str(e.title, 500);
  const sources = Array.isArray(e.sources) ? e.sources.slice(0, 50).map(cleanSource).filter(Boolean) : [];
  if (!text.trim() && !title.trim() && !sources.some((x) => x.quote.trim())) return null;
  return {
    id: str(e.id, 200),
    topicId: str(e.topicId, 200),
    kind: KINDS.includes(e.kind) ? e.kind : "note",
    title,
    text,
    words: int(e.words) ?? 0,
    sources,
    createdAt: time(e.createdAt) || Date.now(),
    updatedAt: time(e.updatedAt) || time(e.createdAt) || Date.now(),
  };
}

const cleanDay = (d) => (isObj(d) && DATE.test(str(d.date)) && int(d.words) ? { date: d.date, words: d.words } : null);

const SETTINGS = { dailyGoal: (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 600) };

// Checks a parsed file. Returns { ok, error } or { ok, backup, skipped } with cleaned records.
export function readBackup(parsed) {
  if (!isObj(parsed) || parsed.app !== APP_ID || !isObj(parsed.data)) {
    return { ok: false, error: "This isn't a Reading Log backup file." };
  }
  if (!Number.isInteger(parsed.format) || parsed.format > FORMAT) {
    return { ok: false, error: "This backup was made by a newer version of Reading Log. Reload the app to update it, then try again." };
  }
  const d = parsed.data;
  if (!Array.isArray(d.books) || !Array.isArray(d.sessions)) {
    return { ok: false, error: "The backup file is incomplete or damaged." };
  }

  const books = d.books.map(cleanBook).filter(Boolean);
  const bookIds = new Set(books.map((b) => b.id));
  const sessions = d.sessions.map(cleanSession).filter((s) => s && bookIds.has(s.bookId));
  const settings = (Array.isArray(d.settings) ? d.settings : [])
    .filter((x) => isObj(x) && SETTINGS[x.key]?.(x.value))
    .map((x) => ({ key: x.key, value: x.value }));

  // Writing (format 2). Missing in format 1 files: treated as empty.
  const list = (v) => (Array.isArray(v) ? v : []);
  const topics = list(d.topics).map(cleanTopic).filter(Boolean);
  const topicIds = new Set(topics.map((t) => t.id));
  const entries = list(d.entries).map(cleanEntry).filter((e) => e && topicIds.has(e.topicId));
  const writingDays = list(d.writingDays).map(cleanDay).filter(Boolean);

  return {
    ok: true,
    backup: { exportedAt: time(parsed.exportedAt), format: parsed.format, books, sessions, settings, topics, entries, writingDays },
    skipped: {
      books: d.books.length - books.length,
      sessions: d.sessions.length - sessions.length,
      topics: list(d.topics).length - topics.length,
      entries: list(d.entries).length - entries.length,
    },
  };
}

// Combines what's on the device with a backup. For a record in both, the one
// changed most recently wins. Nothing on the device is deleted.
// Settings: the device keeps its own unless it has none.
// Writing days: for a day in both, the larger word count is kept.
export function mergeData(local, incoming) {
  const merge = (mine, theirs) => {
    const byId = new Map(mine.map((r) => [r.id, r]));
    let added = 0, updated = 0;
    for (const r of theirs) {
      const cur = byId.get(r.id);
      if (!cur) { byId.set(r.id, r); added++; }
      else if ((r.updatedAt || 0) > (cur.updatedAt || 0)) { byId.set(r.id, r); updated++; }
    }
    return { list: [...byId.values()], added, updated };
  };
  const books = merge(local.books, incoming.books);
  const sessions = merge(local.sessions, incoming.sessions);
  const topics = merge(local.topics || [], incoming.topics || []);
  const entries = merge(local.entries || [], incoming.entries || []);
  const days = new Map((local.writingDays || []).map((d) => [d.date, d]));
  for (const d of incoming.writingDays || []) {
    if ((days.get(d.date)?.words || 0) < d.words) days.set(d.date, d);
  }
  const localKeys = new Map(local.settings.map((s) => [s.key, s]));
  for (const s of incoming.settings) {
    if (!localKeys.has(s.key) || localKeys.get(s.key).value == null) localKeys.set(s.key, s);
  }
  return {
    data: {
      books: books.list, sessions: sessions.list, settings: [...localKeys.values()],
      topics: topics.list, entries: entries.list, writingDays: [...days.values()],
    },
    counts: {
      booksAdded: books.added, booksUpdated: books.updated, sessionsAdded: sessions.added, sessionsUpdated: sessions.updated,
      topicsAdded: topics.added, topicsUpdated: topics.updated, entriesAdded: entries.added, entriesUpdated: entries.updated,
    },
  };
}
