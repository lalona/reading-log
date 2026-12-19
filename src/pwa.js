// Installing the app, working offline, and keeping data safe from cleanup.

// Offline support.
export function registerServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch((err) => console.warn("Service worker:", err));
  });
}

// Ask the browser not to clear this app's data when the phone is low on space.
// Chrome decides on its own (it usually agrees for installed apps); nothing is shown.
export async function keepDataSafe() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
      await navigator.storage.persist();
    }
  } catch {}
}

export const isInstalled = () =>
  matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const DISMISS_KEY = "reading-log:install-dismissed";
let deferredPrompt = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

// Chrome on Android (and desktop) offers its own install prompt; keep it for our button.
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredPrompt = e;
  notify();
});
addEventListener("appinstalled", () => {
  deferredPrompt = null;
  notify();
});

export const onInstallChange = (fn) => listeners.add(fn);

// What to show on the home screen: "button" (Chrome can install), "ios" (show steps), or null.
export function installOffer() {
  if (isInstalled()) return null;
  try { if (localStorage.getItem(DISMISS_KEY)) return null; } catch {}
  if (deferredPrompt) return "button";
  if (isIOS()) return "ios";
  return null;
}

export async function promptInstall() {
  if (!deferredPrompt) return false;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  notify();
  return outcome === "accepted";
}

export function dismissInstall() {
  try { localStorage.setItem(DISMISS_KEY, "1"); } catch {}
  notify();
}
