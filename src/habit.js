// Habit calculations. Pure functions on local dates written as "YYYY-MM-DD",
// so they work the same in the browser and in tests.

const pad = (n) => String(n).padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromISO = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};

// Adds days using calendar dates (safe across daylight-saving changes).
export function addDays(iso, n) {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

// Minutes and number of sessions per day: { "2026-12-19": { minutes, sessions } }
export function dayTotals(sessions) {
  const days = {};
  for (const s of sessions) {
    const day = (days[s.date] ||= { minutes: 0, sessions: 0 });
    day.minutes += s.minutes || 0;
    day.sessions += 1;
  }
  return days;
}

// A day counts as a reading day if it has at least one session.
// current: consecutive reading days up to today, or up to yesterday if today has
// no reading yet (the streak is still alive until the day ends).
export function streaks(days, today) {
  const has = (iso) => Boolean(days[iso]);
  const readToday = has(today);
  let current = 0;
  let cursor = readToday ? today : addDays(today, -1);
  while (has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }

  let longest = 0;
  let run = 0;
  let prev = null;
  for (const iso of Object.keys(days).sort()) {
    run = prev && addDays(prev, 1) === iso ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = iso;
  }
  return { current, longest: Math.max(longest, current), readToday };
}

// Days with the goal met in a row, counted the same way as the reading streak.
export function goalStreak(days, today, goal) {
  if (!goal) return 0;
  const met = (iso) => (days[iso]?.minutes || 0) >= goal;
  let n = 0;
  let cursor = met(today) ? today : addDays(today, -1);
  while (met(cursor)) {
    n++;
    cursor = addDays(cursor, -1);
  }
  return n;
}

// First day of the week for the user's locale: 0 = Sunday, 1 = Monday, ...
export function weekStartDay(locale) {
  try {
    const loc = new Intl.Locale(locale || "en-US");
    const info = loc.getWeekInfo?.() || loc.weekInfo;
    if (info?.firstDay) return info.firstDay % 7; // Intl uses 1 = Monday ... 7 = Sunday
  } catch {}
  return 0;
}

// The 7 dates of the week that contains `iso`.
export function weekOf(iso, startDay = 0) {
  const back = (fromISO(iso).getDay() - startDay + 7) % 7;
  const first = addDays(iso, -back);
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

// Weeks of a month for a calendar: arrays of 7, with null for days outside the month.
export function monthGrid(year, month, startDay = 0) {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const lead = (first.getDay() - startDay + 7) % 7;
  const cells = [
    ...Array(lead).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => toISO(new Date(year, month, i + 1))),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

// Shade for a calendar day: 0 none, 1 some reading, 2 half the goal, 3 goal met.
// Without a goal: 1 under 15 min, 2 under 30, 3 for 30 min or more.
export function level(day, goal) {
  if (!day) return 0;
  const m = day.minutes || 0;
  if (goal) return m >= goal ? 3 : m >= goal / 2 ? 2 : 1;
  return m >= 30 ? 3 : m >= 15 ? 2 : 1;
}

export function sumMinutes(days, dates) {
  return dates.reduce((sum, iso) => sum + (days[iso]?.minutes || 0), 0);
}
