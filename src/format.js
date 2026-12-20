// Small helpers for text, dates and reading positions.

export const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );

const pad = (n) => String(n).padStart(2, "0");

// Local date as "YYYY-MM-DD" (not UTC, so late-night sessions land on the right day).
export const todayISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const nowTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const parseDate = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const formatDate = (iso) =>
  parseDate(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

export const formatTime = (hhmm) => {
  if (!hhmm) return "";
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};

export const formatMinutes = (min) => {
  if (!min) return "";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
};

const counted = (one, many) => (n) => `${n} ${n === 1 ? one : many}`;

// ---------- Time positions (videos, podcasts) ----------
// Stored as whole seconds. Shown as 12:34 or 1:02:03.

export function formatClock(seconds) {
  const t = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

// What people type: "25" (minute 25), "25:30", "1:02:03". Dots, commas or spaces also
// work as separators, because phone number keypads often have no colon.
// Returns null if empty, NaN if it can't be read, otherwise seconds.
export function parseClock(value) {
  const v = String(value ?? "").trim();
  if (v === "") return null;
  const parts = v.split(/[:.,\s]+/);
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return NaN;
  const n = parts.map(Number);
  if (n.length === 1) return n[0] * 60;
  if (n.length === 2) return n[1] < 60 ? n[0] * 60 + n[1] : NaN;
  return n[1] < 60 && n[2] < 60 ? n[0] * 3600 + n[1] * 60 + n[2] : NaN;
}

// "45 s", "12 min", "1 h 5 min"
export function durationWords(seconds) {
  const t = Math.max(0, Math.round(seconds));
  if (t < 60) return `${t} s`;
  const min = Math.round(t / 60), h = Math.floor(min / 60), m = min % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

// ---------- Item types ----------
// Every item in the library has a type. Older items have none: typeOf() works it out.

export const TYPES = {
  book: { label: "Book", noun: "book", units: ["page", "paragraph"], ing: "Reading", done: "read", start: "Start reading", cont: "Continue reading", open: "Open book" },
  article: { label: "Article / web page", noun: "article", units: ["percent", "page", "paragraph"], ing: "Reading", done: "read", start: "Start reading", cont: "Continue reading", open: "Open article" },
  video: { label: "Video", noun: "video", units: ["time"], ing: "Watching", done: "watched", start: "Start watching", cont: "Continue watching", open: "Open video" },
  podcast: { label: "Podcast / audio", noun: "episode", units: ["time"], ing: "Listening", done: "listened", start: "Start listening", cont: "Continue listening", open: "Open episode" },
};

export const typeOf = (book) =>
  TYPES[book?.type] ? book.type : book?.unit === "percent" ? "article" : book?.unit === "time" ? "video" : "book";
export const typeInfo = (book) => TYPES[typeOf(book)];

// label: used in field names ("Start page"); amount(n): "12 pages", "12%".
export const UNITS = {
  page: { prefix: "p. ", suffix: "", one: "page", many: "pages", label: "page", Label: "Page", amount: counted("page", "pages") },
  paragraph: { prefix: "§", suffix: "", one: "paragraph", many: "paragraphs", label: "paragraph", Label: "Paragraph", amount: counted("paragraph", "paragraphs") },
  percent: { prefix: "", suffix: "%", one: "position", many: "percent", label: "position (%)", Label: "Position (%)", amount: (n) => `${n}%` },
  time: { time: true, prefix: "", suffix: "", one: "time", many: "minutes", label: "time", Label: "Time", amount: durationWords, show: formatClock },
};

export const unitOf = (book) => UNITS[book?.unit] || UNITS.page;
export const pos = (book, n) => {
  const u = unitOf(book);
  return u.show ? u.show(n) : u.prefix + n + u.suffix;
};
export const isPercent = (book) => book?.unit === "percent";
export const isTime = (book) => book?.unit === "time";

// Message for a number past the end of the book.
export const tooFar = (book) =>
  isPercent(book) ? "The position can't be above 100%."
    : isTime(book) ? `This ${typeInfo(book).noun} is ${formatClock(book.total)} long.`
    : `This ${typeInfo(book).noun} has ${book.total} ${unitOf(book).many}.`;

// Sessions in reading order: by date, then start time, then when they were logged.
// A session without a start time is placed at the time it was logged, so one logged
// by hand later in the day comes after a session timed earlier that day.
const orderTime = (s) => s.startTime || (s.createdAt ? nowTime(new Date(s.createdAt)) : "");
export const byReadingOrder = (a, b) =>
  a.date.localeCompare(b.date) ||
  orderTime(a).localeCompare(orderTime(b)) ||
  (a.createdAt || 0) - (b.createdAt || 0);

// Where the reader is now: the "to" of the latest session.
export const currentPosition = (sessions) => {
  if (!sessions.length) return 0;
  return [...sessions].sort(byReadingOrder).at(-1).to;
};

export const percent = (n, total) => (total ? Math.min(100, Math.round((n / total) * 100)) : null);

// Only allow web links.
export const safeLink = (value) => {
  let v = String(value || "").trim();
  if (!v) return "";
  if (!/^https?:\/\//i.test(v) && v.includes(".")) v = "https://" + v;
  return /^https?:\/\/\S+$/i.test(v) ? v : null;
};
