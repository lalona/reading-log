// The session in progress ("active session"). It is kept in localStorage so it
// survives closing the app or the phone locking:
// { bookId, startPage, startedAt, notes: [{ id, text, page, at }] }

const KEY = "reading-log:active";
const OLD_KEY = "reading-log:timer"; // timer saved by an earlier version: { bookId, startedAt }

export function getActive() {
  try {
    const active = JSON.parse(localStorage.getItem(KEY) || "null");
    if (active && active.startedAt) return { ...active, notes: Array.isArray(active.notes) ? active.notes : [] };
    const old = JSON.parse(localStorage.getItem(OLD_KEY) || "null");
    if (old && old.startedAt) return { bookId: old.bookId || null, startPage: null, startedAt: old.startedAt, notes: [] };
  } catch {}
  return null;
}

// Changes the running session, but only if it is still the same one (same startedAt).
// Returns the updated session, or null if it was finished or canceled meanwhile.
export function updateActive(startedAt, change) {
  const current = getActive();
  if (!current || current.startedAt !== startedAt) return null;
  const next = change({ ...current, notes: [...current.notes] });
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    localStorage.removeItem(OLD_KEY);
  } catch {
    return null;
  }
  return next;
}

export function startActive({ bookId, startPage }) {
  const active = { bookId, startPage, startedAt: Date.now(), notes: [] };
  try {
    localStorage.setItem(KEY, JSON.stringify(active));
    localStorage.removeItem(OLD_KEY);
  } catch {}
  return active;
}

export function clearActive() {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(OLD_KEY);
  } catch {}
}

export const elapsedMs = (active) => (active ? Math.max(0, Date.now() - active.startedAt) : 0);

export const elapsedMinutes = (active) => Math.max(1, Math.round(elapsedMs(active) / 60000));

export function formatElapsed(ms) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const mm = String(m).padStart(2, "0"), ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}
