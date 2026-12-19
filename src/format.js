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

// label: used in field names ("Start page"); amount(n): "12 pages", "12%".
export const UNITS = {
  page: { prefix: "p. ", suffix: "", one: "page", many: "pages", label: "page", Label: "Page", amount: counted("page", "pages") },
  paragraph: { prefix: "§", suffix: "", one: "paragraph", many: "paragraphs", label: "paragraph", Label: "Paragraph", amount: counted("paragraph", "paragraphs") },
  percent: { prefix: "", suffix: "%", one: "position", many: "percent", label: "position (%)", Label: "Position (%)", amount: (n) => `${n}%` },
};

export const unitOf = (book) => UNITS[book?.unit] || UNITS.page;
export const pos = (book, n) => unitOf(book).prefix + n + unitOf(book).suffix;
export const isPercent = (book) => book?.unit === "percent";

// Message for a number past the end of the book.
export const tooFar = (book) =>
  isPercent(book) ? "The position can't be above 100%." : `This book has ${book.total} ${unitOf(book).many}.`;

// Sessions in reading order: by date, then start time, then when they were logged.
export const byReadingOrder = (a, b) =>
  a.date.localeCompare(b.date) ||
  (a.startTime || "").localeCompare(b.startTime || "") ||
  a.createdAt - b.createdAt;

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
