// Form fields shared by every screen: positions (pages, paragraphs, percent, time) and whole numbers.

import { isTime, formatClock, parseClock } from "./format.js";

// Position fields: numbers for pages, paragraphs and percent; "12:34" text for videos and podcasts.
export const POS_TIME_ATTRS = `type="text" inputmode="decimal" autocomplete="off" placeholder="e.g. 12:34"`;
export const POS_NUM_ATTRS = `type="number" inputmode="numeric" min="0"`;
export const posAttrs = (book) => (isTime(book) ? POS_TIME_ATTRS : POS_NUM_ATTRS);
export const posValue = (book, n) => (n === null || n === undefined || n === "" ? "" : isTime(book) ? formatClock(n) : String(n));
export const readPos = (book, value) => (isTime(book) ? parseClock(value) : wholeNumber(value));
export const TIME_HELP = "Type minutes (25) or minutes:seconds (25:30).";
export const totalText = (book) => (isTime(book) ? formatClock(book.total) : String(book.total));

// Switches an existing input between number and time entry.
export function setPosInput(input, book) {
  if (isTime(book)) {
    input.type = "text"; input.inputMode = "decimal"; input.autocomplete = "off"; input.placeholder = "e.g. 12:34";
    input.removeAttribute("min"); input.removeAttribute("max");
  } else {
    input.type = "number"; input.inputMode = "numeric"; input.placeholder = ""; input.min = "0";
  }
}

// Reads a whole, non-negative number from a field: null if empty, NaN if invalid.
export function wholeNumber(value) {
  const v = String(value ?? "").trim();
  if (v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : NaN;
}
