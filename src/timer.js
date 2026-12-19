// A reading timer that survives closing the app: the start time is kept in localStorage.

const KEY = "reading-log:timer";

export function getTimer() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    return null;
  }
}

export function startTimer(bookId) {
  const timer = { startedAt: Date.now(), bookId: bookId || null };
  try { localStorage.setItem(KEY, JSON.stringify(timer)); } catch {}
  return timer;
}

export function clearTimer() {
  try { localStorage.removeItem(KEY); } catch {}
}

export const elapsedMs = (timer) => (timer ? Date.now() - timer.startedAt : 0);

export const elapsedMinutes = (timer) => Math.max(1, Math.round(elapsedMs(timer) / 60000));

export function formatElapsed(ms) {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const mm = String(m).padStart(2, "0"), ss = String(s).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}
