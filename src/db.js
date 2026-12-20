// Data layer: everything is stored on this device with IndexedDB.
//
// books:    { id, type, title, author, unit, total, link, archivedAt, createdAt, updatedAt }
//           archivedAt: when it was moved to the archive (missing or null = active)
// sessions: { id, bookId, date: "YYYY-MM-DD", startTime: "HH:MM", minutes,
//             from, to, note, notes, stopText, stopLink, startedAt, createdAt, updatedAt }
// settings: { key, value }   e.g. { key: "dailyGoal", value: 20 }
// topics:   { id, title, description, createdAt, updatedAt }
// entries:  { id, topicId, kind: "thought" | "note" | "draft", title, text, words,
//             sources: [{ bookId, title, unit, pos, quote }], createdAt, updatedAt }
// writingDays: { date: "YYYY-MM-DD", words }   words added that day (for the habit)

const DB_NAME = "reading-log";
const DB_VERSION = 3; // 2: added "settings"; 3: added "topics", "entries", "writingDays"

let opening = null;

function open() {
  if (opening) return opening;
  opening = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("books")) {
        db.createObjectStore("books", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("sessions")) {
        const sessions = db.createObjectStore("sessions", { keyPath: "id" });
        sessions.createIndex("bookId", "bookId");
      }
      if (!db.objectStoreNames.contains("settings")) {
        db.createObjectStore("settings", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("topics")) {
        db.createObjectStore("topics", { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("entries")) {
        const entries = db.createObjectStore("entries", { keyPath: "id" });
        entries.createIndex("topicId", "topicId");
      }
      if (!db.objectStoreNames.contains("writingDays")) {
        db.createObjectStore("writingDays", { keyPath: "date" });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // If a newer version of the app opens in another tab, let it upgrade.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error("Please close other tabs with Reading Log open, then reload this page."));
  });
  opening.catch(() => (opening = null));
  return opening;
}

function req(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// Runs fn inside a transaction and resolves once the transaction has committed.
async function run(stores, mode, fn) {
  const db = await open();
  const tx = db.transaction(stores, mode);
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  const [result] = await Promise.all([fn(tx), done]);
  return result;
}

export const newId = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const getBooks = () =>
  run("books", "readonly", (tx) => req(tx.objectStore("books").getAll()));

export const getBook = (id) =>
  run("books", "readonly", (tx) => req(tx.objectStore("books").get(id)));

export const saveBook = (book) =>
  run("books", "readwrite", (tx) => req(tx.objectStore("books").put({ ...book, updatedAt: Date.now() })));

// Moves an item to the archive, or brings it back (archived = false).
export const setArchived = (id, archived) =>
  run("books", "readwrite", async (tx) => {
    const store = tx.objectStore("books");
    const book = await req(store.get(id));
    if (book) store.put({ ...book, archivedAt: archived ? Date.now() : null, updatedAt: Date.now() });
  });

// Deletes a book and every session logged for it.
export const deleteBook = (id) =>
  run(["books", "sessions"], "readwrite", async (tx) => {
    tx.objectStore("books").delete(id);
    const sessions = tx.objectStore("sessions");
    const keys = await req(sessions.index("bookId").getAllKeys(id));
    keys.forEach((key) => sessions.delete(key));
  });

export const getSessions = () =>
  run("sessions", "readonly", (tx) => req(tx.objectStore("sessions").getAll()));

export const getSessionsForBook = (bookId) =>
  run("sessions", "readonly", (tx) => req(tx.objectStore("sessions").index("bookId").getAll(bookId)));

export const getSession = (id) =>
  run("sessions", "readonly", (tx) => req(tx.objectStore("sessions").get(id)));

export const saveSession = (session) =>
  run("sessions", "readwrite", (tx) => req(tx.objectStore("sessions").put({ ...session, updatedAt: Date.now() })));

export const deleteSession = (id) =>
  run("sessions", "readwrite", (tx) => req(tx.objectStore("sessions").delete(id)));

export const getSetting = async (key, fallback = null) => {
  const row = await run("settings", "readonly", (tx) => req(tx.objectStore("settings").get(key)));
  return row ? row.value : fallback;
};

export const setSetting = (key, value) =>
  run("settings", "readwrite", (tx) => req(tx.objectStore("settings").put({ key, value })));

// ---------- Writing ----------

export const getTopics = () =>
  run("topics", "readonly", (tx) => req(tx.objectStore("topics").getAll()));

export const getTopic = (id) =>
  run("topics", "readonly", (tx) => req(tx.objectStore("topics").get(id)));

export const saveTopic = (topic) =>
  run("topics", "readwrite", (tx) => req(tx.objectStore("topics").put({ ...topic, updatedAt: Date.now() })));

// Deletes a topic and every entry in it.
export const deleteTopic = (id) =>
  run(["topics", "entries"], "readwrite", async (tx) => {
    tx.objectStore("topics").delete(id);
    const entries = tx.objectStore("entries");
    const keys = await req(entries.index("topicId").getAllKeys(id));
    keys.forEach((key) => entries.delete(key));
  });

export const getEntries = () =>
  run("entries", "readonly", (tx) => req(tx.objectStore("entries").getAll()));

export const getEntriesForTopic = (topicId) =>
  run("entries", "readonly", (tx) => req(tx.objectStore("entries").index("topicId").getAll(topicId)));

export const getEntry = (id) =>
  run("entries", "readonly", (tx) => req(tx.objectStore("entries").get(id)));

// Saves an entry and, in the same transaction, adds `wordsAdded` to that day's
// writing count and marks the topic as recently active.
export const saveEntry = (entry, { wordsAdded = 0, date } = {}) =>
  run(["entries", "writingDays", "topics"], "readwrite", async (tx) => {
    const now = Date.now();
    tx.objectStore("entries").put({ ...entry, updatedAt: now });
    if (wordsAdded > 0 && date) {
      const days = tx.objectStore("writingDays");
      const day = await req(days.get(date));
      days.put({ date, words: (day?.words || 0) + wordsAdded });
    }
    const topics = tx.objectStore("topics");
    const topic = await req(topics.get(entry.topicId));
    if (topic) topics.put({ ...topic, updatedAt: now });
  });

export const deleteEntry = (id) =>
  run("entries", "readwrite", (tx) => req(tx.objectStore("entries").delete(id)));

export const getWritingDays = () =>
  run("writingDays", "readonly", (tx) => req(tx.objectStore("writingDays").getAll()));

// ---------- Backup ----------

export const getAllSettings = () =>
  run("settings", "readonly", (tx) => req(tx.objectStore("settings").getAll()));

const ALL_STORES = ["books", "sessions", "settings", "topics", "entries", "writingDays"];

export async function exportAll() {
  const [books, sessions, settings, topics, entries, writingDays] = await Promise.all([
    getBooks(), getSessions(), getAllSettings(), getTopics(), getEntries(), getWritingDays(),
  ]);
  return { books, sessions, settings: settings.filter((s) => s.key !== "lastBackupAt"), topics, entries, writingDays };
}

// Writes records exactly as given (keeps their updatedAt). With replace, everything
// on the device is cleared first. One transaction: all of it is saved, or none.
export const importAll = ({ books, sessions, settings, topics = [], entries = [], writingDays = [] }, { replace = false } = {}) =>
  run(ALL_STORES, "readwrite", (tx) => {
    const store = (name) => tx.objectStore(name);
    if (replace) {
      ["books", "sessions", "topics", "entries", "writingDays"].forEach((name) => store(name).clear());
      store("settings").delete("dailyGoal"); // the record of the last backup is kept
    }
    books.forEach((x) => store("books").put(x));
    sessions.forEach((x) => store("sessions").put(x));
    settings.forEach((x) => store("settings").put(x));
    topics.forEach((x) => store("topics").put(x));
    entries.forEach((x) => store("entries").put(x));
    writingDays.forEach((x) => store("writingDays").put(x));
  });

export const deleteEverything = () =>
  run(ALL_STORES, "readwrite", (tx) => {
    ALL_STORES.forEach((name) => tx.objectStore(name).clear());
  });
