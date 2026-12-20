import { makeBackup, readBackup, mergeData, backupFileName } from "../src/backup.js";
let fails = 0;
const eq = (a, b, m) => { a = JSON.stringify(a); b = JSON.stringify(b); if (a !== b) { fails++; console.log("FAIL", m, "\n got ", a, "\n want", b); } else console.log("ok  ", m); };

const book = { id: "b1", title: "Compendio", author: "", unit: "paragraph", total: 583, link: "", createdAt: 1, updatedAt: 10 };
const sess = { id: "s1", bookId: "b1", date: "2026-12-19", startTime: "20:00", minutes: 15, from: 0, to: 19, note: "ok", notes: [{ id: "n1", text: "hola", page: 3, at: 5 }], stopText: "fin", stopLink: "", createdAt: 2, updatedAt: 20 };
const file = makeBackup({ books: [book], sessions: [sess], settings: [{ key: "dailyGoal", value: 20 }] }, 123);

eq(backupFileName(new Date(2026, 11, 9)), "reading-log-backup-2026-12-09.json", "file name");
const r = readBackup(JSON.parse(JSON.stringify(file)));
eq([r.ok, r.backup.books.length, r.backup.sessions.length, r.backup.settings, r.skipped], [true, 1, 1, [{ key: "dailyGoal", value: 20 }], { books: 0, sessions: 0 }], "round trip");
eq(r.backup.sessions[0], sess, "session kept exactly");
eq(readBackup({ hello: 1 }).error, "This isn't a Reading Log backup file.", "wrong file");
eq(readBackup(null).ok, false, "null");
eq(readBackup({ ...file, format: 99 }).ok, false, "newer format refused");
eq(readBackup({ ...file, data: { books: "x" } }).error, "The backup file is incomplete or damaged.", "damaged");

const messy = makeBackup({
  books: [book, { id: "b2" }, { id: "b3", title: "Art", unit: "percent", total: 5, link: "javascript:alert(1)" }],
  sessions: [sess, { ...sess, id: "s2", to: -1 }, { ...sess, id: "s3", bookId: "missing" }, { ...sess, id: "s4", date: "19/12/2026" }, { ...sess, id: "s5", bookId: "b3", notes: [{ text: "" }, { text: "x", at: 9 }], stopLink: "data:text/html,hi" }],
  settings: [{ key: "dailyGoal", value: 9999 }, { key: "evil", value: 1 }],
});
const m = readBackup(messy);
eq(m.skipped, { books: 1, sessions: 3 }, "skips invalid records");
eq([m.backup.books[1].total, m.backup.books[1].link], [100, ""], "percent total fixed, unsafe link dropped");
eq([m.backup.sessions[1].notes.length, m.backup.sessions[1].stopLink], [1, ""], "empty notes and unsafe stop link dropped");
eq(m.backup.settings, [], "bad settings ignored");

// merge
const local = { books: [{ ...book, title: "Local newer", updatedAt: 50 }], sessions: [{ ...sess, note: "local", updatedAt: 5 }], settings: [{ key: "dailyGoal", value: 30 }] };
const incoming = { books: [book, { ...book, id: "b9", title: "New" }], sessions: [{ ...sess, note: "backup" }], settings: [{ key: "dailyGoal", value: 20 }] };
const mg = mergeData(local, incoming);
eq(mg.counts, { booksAdded: 1, booksUpdated: 0, sessionsAdded: 0, sessionsUpdated: 1 }, "merge counts");
eq(mg.data.books.find((b) => b.id === "b1").title, "Local newer", "newer local kept");
eq(mg.data.sessions[0].note, "backup", "newer backup wins");
eq(mg.data.settings, [{ key: "dailyGoal", value: 30 }], "local goal kept");
eq(mergeData({ books: [], sessions: [], settings: [] }, incoming).data.settings, [{ key: "dailyGoal", value: 20 }], "goal taken when none local");

// Types and time units
const typed = readBackup(makeBackup({ books: [
  { ...book, id: "v1", type: "video", unit: "time", total: 2710, link: "https://youtu.be/a" },
  { ...book, id: "x1", type: "comic" },
], sessions: [{ ...sess, id: "sv", bookId: "v1", from: 0, to: 1530, notes: [{ id: "n", text: "at 12:00", page: 720, at: 5 }] }], settings: [] }));
eq([typed.backup.books[0].type, typed.backup.books[0].unit, typed.backup.books[0].total], ["video", "time", 2710], "video type and time unit kept");
eq("type" in typed.backup.books[1], false, "unknown type dropped (falls back to inferred)");
eq([typed.backup.sessions[0].to, typed.backup.sessions[0].notes[0].page], [1530, 720], "time positions and note times kept");
process.exit(fails ? 1 : 0);
