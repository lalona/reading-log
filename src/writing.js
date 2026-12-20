// Writing helpers: word counts, source labels and Markdown export.
// Pure functions (no browser APIs), tested with Node.

import { pos } from "./format.js";

export const KINDS = {
  thought: { label: "Thought" },
  note: { label: "Note" },
  draft: { label: "Draft" },
};

// Words in a text: anything between spaces that has a letter or digit
// (so "—" or "..." don't count, but "bien-común" and "2026" do).
export function countWords(text) {
  return String(text || "").split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

// Words to add to today's count when a text changes from `before` to `after`.
// Deleting or rewriting never subtracts; only growth counts.
export const wordsAdded = (before, after) => Math.max(0, countWords(after) - countWords(before));

// "Compendio · §164", "Charla · 25:30", or just the title without a position.
export function sourceLabel(source) {
  const at = source.pos === null || source.pos === undefined ? "" : ` · ${pos({ unit: source.unit }, source.pos)}`;
  return `${source.title}${at}`;
}

// A source from a library item at a position, with an optional quote.
export const makeSource = (book, position, quote = "") => ({
  bookId: book.id,
  title: book.title,
  unit: book.unit,
  pos: Number.isInteger(position) ? position : null,
  quote: String(quote || "").trim(),
});

// First line or title, for lists.
export function entryHeading(entry) {
  if (entry.title?.trim()) return entry.title.trim();
  const first = String(entry.text || "").trim().split("\n")[0];
  return first.length > 80 ? first.slice(0, 77).trimEnd() + "…" : first;
}

const mdDate = (ms) => {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// A whole topic as Markdown, oldest entry first (reads like a notebook).
export function topicToMarkdown(topic, entries) {
  const lines = [`# ${topic.title}`, ""];
  if (topic.description?.trim()) lines.push(topic.description.trim(), "");
  const list = [...entries].sort((a, b) => a.createdAt - b.createdAt);
  for (const e of list) {
    const kind = KINDS[e.kind]?.label || "Note";
    lines.push(`## ${e.title?.trim() || `${kind} · ${mdDate(e.createdAt)}`}`, "");
    if (e.title?.trim()) lines.push(`*${kind} · ${mdDate(e.createdAt)}*`, "");
    if (e.text?.trim()) lines.push(e.text.trim(), "");
    for (const s of e.sources || []) {
      if (s.quote) lines.push(`> ${s.quote.replace(/\n/g, "\n> ")}`, ">", `> — ${sourceLabel(s)}`, "");
      else lines.push(`Source: ${sourceLabel(s)}`, "");
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}

export const markdownFileName = (title) =>
  (String(title).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "topic") + ".md";
