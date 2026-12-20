// "Where I stopped": turns the last sentence you read into a link that opens the
// page scrolled to that sentence and highlighted, using text fragments
// (https://example.com/article#:~:text=...). Supported by Chrome, Edge, Safari and Firefox.
//
// A session can store either:
//   stopText  the words you typed or pasted, or
//   stopLink  a full link you pasted, e.g. from Chrome's "Copy link to highlight".

import { formatClock } from "./format.js";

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

// A link that opens a video or audio at a time (in seconds).
// YouTube: ?t=1500s (embeds: ?start=1500). Vimeo: #t=1500s. Video or audio files: #t=1500.
// Other sites: the link as it is (people jump to the time themselves).
export function linkAtTime(url, seconds) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  if (/^(youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(host)) {
    const embed = u.pathname.startsWith("/embed/");
    u.searchParams.delete(embed ? "t" : "start");
    u.searchParams.set(embed ? "start" : "t", embed ? String(s) : `${s}s`);
    return u.toString();
  }
  if (/^(vimeo\.com|player\.vimeo\.com)$/.test(host)) {
    u.hash = `t=${s}s`;
    return u.toString();
  }
  if (/\.(mp4|webm|ogv|mov|m4v|mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i.test(u.pathname)) {
    u.hash = `t=${s}`;
    return u.toString();
  }
  return u.toString();
}

// True when linkAtTime can make the link start at the time.
export const opensAtTime = (url) => {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^(www|m|music)\./, "");
    return /^(youtube\.com|youtube-nocookie\.com|youtu\.be|vimeo\.com|player\.vimeo\.com)$/.test(host) ||
      /\.(mp4|webm|ogv|mov|m4v|mp3|m4a|aac|ogg|oga|opus|wav|flac)$/i.test(u.pathname);
  } catch { return false; }
};

// What to show for where a session stopped, and the link to go back there (if any).
// Videos and podcasts stop at the session's ending time; other items at "Where I stopped".
export function stopOf(session, book) {
  if (!session) return null;
  if (book?.unit === "time") {
    const link = book.link ? linkAtTime(book.link, session.to) : null;
    return { text: formatClock(session.to), link, time: true, exact: Boolean(link && opensAtTime(book.link)) };
  }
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
