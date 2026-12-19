// Data layer: everything is stored on this device with IndexedDB.
//
// books:    { id, title, author, unit: "page" | "paragraph", total, link, createdAt, updatedAt }
// sessions: { id, bookId, date: "YYYY-MM-DD", startTime: "HH:MM", minutes,
//             from, to, note, notes, stopText, stopLink, startedAt, createdAt, updatedAt }
// settings: { key, value }   e.g. { key: "dailyGoal", value: 20 }

const DB_NAME = "reading-log";
const DB_VERSION = 2; // 2: added "settings"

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

// ---------- Backup ----------

export const getAllSettings = () =>
  run("settings", "readonly", (tx) => req(tx.objectStore("settings").getAll()));

export async function exportAll() {
  const [books, sessions, settings] = await Promise.all([getBooks(), getSessions(), getAllSettings()]);
  return { books, sessions, settings: settings.filter((s) => s.key !== "lastBackupAt") };
}

// Writes records exactly as given (keeps their updatedAt). With replace, everything
// on the device is cleared first. One transaction: all of it is saved, or none.
export const importAll = ({ books, sessions, settings }, { replace = false } = {}) =>
  run(["books", "sessions", "settings"], "readwrite", (tx) => {
    const b = tx.objectStore("books"), s = tx.objectStore("sessions"), st = tx.objectStore("settings");
    if (replace) {
      b.clear();
      s.clear();
      st.delete("dailyGoal"); // the record of the last backup is kept
    }
    books.forEach((x) => b.put(x));
    sessions.forEach((x) => s.put(x));
    settings.forEach((x) => st.put(x));
  });

export const deleteEverything = () =>
  run(["books", "sessions", "settings"], "readwrite", (tx) => {
    tx.objectStore("books").clear();
    tx.objectStore("sessions").clear();
    tx.objectStore("settings").clear();
  });
