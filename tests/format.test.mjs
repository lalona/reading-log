import { byReadingOrder, currentPosition, parseClock, formatClock, durationWords, typeOf, typeInfo, pos, tooFar, TYPES } from "../src/format.js";
let fails = 0;
const eq = (a, b, m) => { a = JSON.stringify(a); b = JSON.stringify(b); if (a !== b) { fails++; console.log("FAIL", m, "\n got ", a, "\n want", b); } else console.log("ok  ", m); };

eq(["25", "25:30", "25.30", "25,30", "25 30", "1:02:03", "0", "0:00"].map(parseClock), [1500, 1530, 1530, 1530, 1530, 3723, 0, 0], "time input formats");
eq(parseClock(""), null, "empty time is null");
eq(["1:60", "1:02:60", "abc", "-5", ":30", "1:2:3:4", "12:3a"].map((v) => Number.isNaN(parseClock(v))), Array(7).fill(true), "invalid times");
eq([formatClock(0), formatClock(754), formatClock(3723), formatClock(36000)], ["0:00", "12:34", "1:02:03", "10:00:00"], "format clock");
eq([durationWords(45), durationWords(746), durationWords(3600), durationWords(3900)], ["45 s", "12 min", "1 h", "1 h 5 min"], "duration words");
eq([typeOf({}), typeOf({ unit: "percent" }), typeOf({ unit: "time" }), typeOf({ type: "podcast", unit: "time" }), typeOf({ type: "weird", unit: "page" })], ["book", "article", "video", "podcast", "book"], "type inferred for old items");
eq(Object.keys(TYPES), ["book", "article", "video", "podcast"], "types");
eq([typeInfo({ type: "video" }).start, typeInfo({ type: "podcast" }).start, typeInfo({}).start], ["Start watching", "Start listening", "Start reading"], "start wording per type");
eq([pos({ unit: "time" }, 1500), pos({ unit: "page" }, 12), pos({ unit: "paragraph" }, 12), pos({ unit: "percent" }, 40)], ["25:00", "p. 12", "§12", "40%"], "positions");
eq([tooFar({ type: "video", unit: "time", total: 2710 }), tooFar({ unit: "page", total: 300 })], ["This video is 45:10 long.", "This book has 300 pages."], "past the end messages");
const at = (h, m) => new Date(2026, 11, 19, h, m).getTime();
const sessions = [
  { date: "2026-12-19", startTime: "14:00", createdAt: at(14, 30), to: 25 },
  { date: "2026-12-19", startTime: "", createdAt: at(18, 0), to: 30 },   // logged by hand in the evening
  { date: "2026-12-19", startTime: "", createdAt: at(9, 0), to: 10 },    // logged by hand in the morning
  { date: "2026-12-18", startTime: "21:00", createdAt: at(21, 0), to: 5 },
];
eq([...sessions].sort(byReadingOrder).map((s) => s.to), [5, 10, 25, 30], "sessions without a start time use when they were logged");
eq(currentPosition(sessions), 30, "current position follows that order");
process.exit(fails ? 1 : 0);
