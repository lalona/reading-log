import { makeBackup, readBackup, mergeData, backupFileName } from "../src/backup.js";
let fails = 0;
const eq = (a, b, m) => { a = JSON.stringify(a); b = JSON.stringify(b); if (a !== b) { fails++; console.log("FAIL", m, "\n got ", a, "\n want", b); } else console.log("ok  ", m); };

const book = { id: "b1", title: "Compendio", author: "", unit: "paragraph", total: 583, link: "", createdAt: 1, updatedAt: 10 };
const sess = { id: "s1", bookId: "b1", date: "2026-12-19", startTime: "20:00", minutes: 15, from: 0, to: 19, note: "ok", notes: [{ id: "n1", text: "hola", page: 3, at: 5 }], stopText: "fin", stopLink: "", createdAt: 2, updatedAt: 20 };
const file = makeBackup({ books: [book], sessions: [sess], settings: [{ key: "dailyGoal", value: 20 }] }, 123);

eq(backupFileName(new Date(2026, 11, 9)), "reading-log-backup-2026-12-09.json", "file name");
const r = readBackup(JSON.parse(JSON.stringify(file)));
eq([r.ok, r.backup.books.length, r.backup.sessions.length, r.backup.settings, r.skipped], [true, 1, 1, [{ key: "dailyGoal", value: 20 }], { books: 0, sessions: 0, topics: 0, entries: 0 }], "round trip");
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
eq(m.skipped, { books: 1, sessions: 3, topics: 0, entries: 0 }, "skips invalid records");
eq([m.backup.books[1].total, m.backup.books[1].link], [100, ""], "percent total fixed, unsafe link dropped");
eq([m.backup.sessions[1].notes.length, m.backup.sessions[1].stopLink], [1, ""], "empty notes and unsafe stop link dropped");
eq(m.backup.settings, [], "bad settings ignored");

// merge
const local = { books: [{ ...book, title: "Local newer", updatedAt: 50 }], sessions: [{ ...sess, note: "local", updatedAt: 5 }], settings: [{ key: "dailyGoal", value: 30 }] };
const incoming = { books: [book, { ...book, id: "b9", title: "New" }], sessions: [{ ...sess, note: "backup" }], settings: [{ key: "dailyGoal", value: 20 }] };
const mg = mergeData(local, incoming);
eq(mg.counts, { booksAdded: 1, booksUpdated: 0, sessionsAdded: 0, sessionsUpdated: 1, topicsAdded: 0, topicsUpdated: 0, entriesAdded: 0, entriesUpdated: 0 }, "merge counts");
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

// Writing (format 2)
const topic = { id: "t1", title: "El bien común", description: "", createdAt: 1, updatedAt: 30 };
const entry = { id: "e1", topicId: "t1", kind: "draft", title: "", text: "Una idea larga", words: 3,
  sources: [{ bookId: "b1", title: "Compendio", unit: "paragraph", pos: 164, quote: "El bien común…" }], createdAt: 5, updatedAt: 40 };
const w = readBackup(JSON.parse(JSON.stringify(makeBackup({ books: [book], sessions: [], settings: [], topics: [topic], entries: [entry], writingDays: [{ date: "2026-12-19", words: 120 }] }))));
eq([w.ok, w.backup.format, w.backup.topics, w.backup.entries, w.backup.writingDays], [true, 2, [topic], [entry], [{ date: "2026-12-19", words: 120 }]], "writing round trip");
const old = readBackup({ app: "reading-log", format: 1, exportedAt: 1, data: { books: [book], sessions: [sess], settings: [] } });
eq([old.ok, old.backup.topics, old.backup.entries, old.backup.writingDays], [true, [], [], []], "format 1 backups still restore");
const bad = readBackup(makeBackup({ books: [], sessions: [], settings: [], topics: [topic, { id: "t2" }],
  entries: [entry, { ...entry, id: "e2", topicId: "nope" }, { ...entry, id: "e3", text: "", title: "", sources: [] }, { ...entry, id: "e4", kind: "poem", sources: [{ title: "" }, { title: "X", unit: "weird", pos: -1 }] }],
  writingDays: [{ date: "x", words: 5 }, { date: "2026-12-18", words: -3 }, { date: "2026-12-17", words: 0 }] }));
eq(bad.skipped, { books: 0, sessions: 0, topics: 1, entries: 2 }, "bad topics and entries skipped");
eq([bad.backup.entries[1].kind, bad.backup.entries[1].sources], ["note", [{ bookId: "", title: "X", unit: "page", pos: null, quote: "" }]], "entry cleaned");
eq(bad.backup.writingDays, [], "bad writing days dropped");
const wm = mergeData(
  { books: [], sessions: [], settings: [], topics: [{ ...topic, title: "Local" , updatedAt: 99 }], entries: [], writingDays: [{ date: "2026-12-19", words: 50 }, { date: "2026-12-18", words: 300 }] },
  { books: [], sessions: [], settings: [], topics: [topic], entries: [entry], writingDays: [{ date: "2026-12-19", words: 120 }, { date: "2026-12-18", words: 10 }] });
eq([wm.data.topics[0].title, wm.data.entries.length, wm.counts.entriesAdded], ["Local", 1, 1], "merge topics and entries");
eq(wm.data.writingDays.sort((a, b) => a.date.localeCompare(b.date)), [{ date: "2026-12-18", words: 300 }, { date: "2026-12-19", words: 120 }], "merge keeps larger word count per day");
const quoteEntry = readBackup(makeBackup({ books: [], sessions: [], settings: [], topics: [topic], entries: [{ ...entry, id: "q", text: "", sources: [{ title: "Compendio", unit: "paragraph", pos: 1, quote: "Solo una cita" }] }] }));
eq(quoteEntry.backup.entries.length, 1, "entry with only a quoted source is kept");
eq(mergeData({ books: [], sessions: [], settings: [] }, { books: [], sessions: [], settings: [] }).data.topics, [], "merge works with old-shaped local data");

// Archive
const arch = readBackup(makeBackup({ books: [{ ...book, archivedAt: 1766200000000 }, { ...book, id: "b5", archivedAt: "yesterday" }], sessions: [], settings: [] }));
eq([arch.backup.books[0].archivedAt, "archivedAt" in arch.backup.books[1]], [1766200000000, false], "archive date kept, invalid one dropped");
process.exit(fails ? 1 : 0);
