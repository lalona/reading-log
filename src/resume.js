// "Where I stopped": turns the last sentence you read into a link that opens the
// page scrolled to that sentence and highlighted, using text fragments
// (https://example.com/article#:~:text=...). Supported by Chrome, Edge, Safari and Firefox.
//
// A session can store either:
//   stopText  the words you typed or pasted, or
//   stopLink  a full link you pasted, e.g. from Chrome's "Copy link to highlight".

const QUOTES = /^["'“”‘’«»\s]+|["'“”‘’«»\s]+$/g;

// Tidy pasted text: one line, single spaces, no wrapping quotes.
export const cleanSnippet = (text) =>
  String(text || "").replace(/\s+/g, " ").replace(QUOTES, "").trim();

// Text fragments need "-", "," and "&" escaped as well.
const enc = (s) => encodeURIComponent(s).replace(/-/g, "%2D");

// Short snippets match exactly. Long ones match as a range (first words … last words),
// which still works if line breaks or formatting differ in the middle.
export function fragmentFor(text) {
  const words = cleanSnippet(text).split(" ").filter(Boolean);
  if (!words.length) return "";
  if (words.length <= 8) return "text=" + enc(words.join(" "));
  return "text=" + enc(words.slice(0, 4).join(" ")) + "," + enc(words.slice(-4).join(" "));
}

// Adds the fragment to a page address, keeping any #section and replacing an older fragment.
export function linkWithText(url, text) {
  const fragment = fragmentFor(text);
  if (!url || !fragment) return null;
  const base = url.replace(/:~:.*$/, "");
  return base + (base.includes("#") ? ":~:" : "#:~:") + fragment;
}

export const isLink = (value) => /^https?:\/\/\S+$/i.test(String(value || "").trim());

// Reads the highlighted words back out of a text-fragment link, for display.
export function textFromLink(url) {
  const i = String(url).indexOf(":~:");
  if (i < 0) return "";
  const directive = url.slice(i + 3).split("&").find((d) => d.startsWith("text="));
  if (!directive) return "";
  const raw = directive.slice(5).split(",");
  // A "prefix-" before the text and a "-suffix" after it only help locate it.
  const parts = raw.filter((p, idx) =>
    !(raw.length > 1 && ((idx === 0 && p.endsWith("-")) || (idx === raw.length - 1 && p.startsWith("-")))));
  const decode = (p) => { try { return decodeURIComponent(p); } catch { return p; } };
  return parts.map(decode).join(" … ");
}

// What to show for where a session stopped, and the link to go back there (if any).
export function stopOf(session, book) {
  if (!session) return null;
  if (session.stopLink) {
    return { text: textFromLink(session.stopLink), link: session.stopLink };
  }
  if (session.stopText) {
    return { text: session.stopText, link: book?.link ? linkWithText(book.link, session.stopText) : null };
  }
  return null;
}

// Turns what was typed in the "Where I stopped" field into session fields.
export function stopFields(value) {
  const v = String(value || "").trim();
  if (!v) return { stopText: "", stopLink: "" };
  if (isLink(v)) return { stopText: "", stopLink: v };
  return { stopText: cleanSnippet(v), stopLink: "" };
}

// The value to put back in the field when editing.
export const stopFieldValue = (session) => session?.stopLink || session?.stopText || "";
