// Backup file format, checking and merging. Pure functions (no browser APIs),
// so they can be tested with Node.
//
// File: {
//   app: "reading-log", format: 1, exportedAt: <ms>,
//   data: { books: [...], sessions: [...], settings: [{ key, value }] }
// }

export const APP_ID = "reading-log";
export const FORMAT = 1;

export function makeBackup({ books, sessions, settings }, now = Date.now()) {
  return { app: APP_ID, format: FORMAT, exportedAt: now, data: { books, sessions, settings } };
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

  return {
    ok: true,
    backup: { exportedAt: time(parsed.exportedAt), books, sessions, settings },
    skipped: { books: d.books.length - books.length, sessions: d.sessions.length - sessions.length },
  };
}

// Combines what's on the device with a backup. For a record in both, the one
// changed most recently wins. Nothing on the device is deleted.
// Settings: the device keeps its own unless it has none.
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
  const localKeys = new Map(local.settings.map((s) => [s.key, s]));
  for (const s of incoming.settings) {
    if (!localKeys.has(s.key) || localKeys.get(s.key).value == null) localKeys.set(s.key, s);
  }
  return {
    data: { books: books.list, sessions: sessions.list, settings: [...localKeys.values()] },
    counts: { booksAdded: books.added, booksUpdated: books.updated, sessionsAdded: sessions.added, sessionsUpdated: sessions.updated },
  };
}
