// Service worker: lets Reading Log open and work without a connection.
//
// Strategy: network first, cache as fallback. When you're online you always get
// the newest version of the app; when you're offline (or the network is very
// slow) the last saved copy is used. Your reading data is not here: it lives in
// IndexedDB on the device and never goes through this file.

const CACHE = "reading-log-v6";
const TIMEOUT_MS = 3500;

// The app shell, saved when the app is installed or first opened.
const SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./manifest.webmanifest",
  "./src/app.js",
  "./src/db.js",
  "./src/format.js",
  "./src/timer.js",
  "./src/resume.js",
  "./src/habit.js",
  "./src/pwa.js",
  "./src/backup.js",
  "./src/fields.js",
  "./src/writing.js",
  "./src/write.js",
  "./icons/icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("reading-log-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fromNetwork(request) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS);
    fetch(request).then(
      (response) => { clearTimeout(timer); resolve(response); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Only this app's own files. Links to books and articles go straight to the web.
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fromNetwork(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    } catch {
      const cached = await cache.match(request, { ignoreSearch: true });
      if (cached) return cached;
      // Opening the app offline at any address: show the app.
      if (request.mode === "navigate") {
        const shell = await cache.match("./index.html") || await cache.match("./");
        if (shell) return shell;
      }
      return new Response("Offline", { status: 503, statusText: "Offline" });
    }
  })());
});
