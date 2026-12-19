"""Shared helpers for the browser tests (Playwright + Chrome/Chromium).

Each suite starts its own static server on a free port, opens a phone-sized
browser in the America/Denver time zone, and records checks. A suite fails if
any check fails or the page throws a JavaScript error.
"""
import asyncio, os, shutil, socket, subprocess, sys, tempfile, time
from contextlib import contextmanager
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@contextmanager
def serve(directory=REPO, prefix=""):
    """Serve `directory` over HTTP. With prefix="reading-log" the app is at /reading-log/, like GitHub Pages."""
    tmp = None
    root = Path(directory)
    if prefix:
        tmp = Path(tempfile.mkdtemp())
        os.symlink(root, tmp / prefix)
        root = tmp
    port = free_port()
    proc = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1", "-d", str(root)],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                socket.create_connection(("127.0.0.1", port), 0.1).close()
                break
            except OSError:
                time.sleep(0.1)
        yield f"http://localhost:{port}/" + (prefix + "/" if prefix else "")
    finally:
        proc.terminate()
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)


def launch_options():
    """Uses CHROME_PATH if set (e.g. /usr/bin/google-chrome), else Playwright's own Chromium."""
    path = os.environ.get("CHROME_PATH") or next((p for p in ("/usr/bin/google-chrome", "/usr/bin/chromium") if Path(p).exists()), None)
    return {"executable_path": path} if path else {}


class Suite:
    """Collects checks and page errors for one test file."""

    def __init__(self, name):
        self.name, self.failures, self.count, self.errors = name, [], 0, []

    def check(self, cond, label, detail=""):
        self.count += 1
        status = "ok  " if cond else "FAIL"
        print(f"  {status} {label}" + (f"  [{detail}]" if detail and not cond else ""))
        if not cond:
            self.failures.append(label)

    async def new_page(self, browser, dialogs=None, **ctx_options):
        """Phone-sized page. dialogs: dict with key "accept" (bool) controlling confirm() answers; messages are logged in dialogs["log"]."""
        ctx = await browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                        timezone_id="America/Denver", locale="en-US", **ctx_options)
        page = await ctx.new_page()
        page.on("pageerror", lambda e: self.errors.append(str(e)))
        state = dialogs if dialogs is not None else {"accept": True}
        state.setdefault("log", [])

        async def on_dialog(d):
            state["log"].append(d.message)
            await (d.accept() if state["accept"] else d.dismiss())

        page.on("dialog", lambda d: asyncio.ensure_future(on_dialog(d)))
        return ctx, page

    def finish(self):
        self.check(not self.errors, "no JavaScript errors", "; ".join(self.errors))
        ok = not self.failures
        print(f"{'PASS' if ok else 'FAIL'} {self.name}: {self.count - len(self.failures)}/{self.count} checks")
        return ok


def text(s):
    return " | ".join(x.strip() for x in s.split("\n") if x.strip())


# Seeds two books and 10 sessions spread over the last five weeks (relative to "today" in the browser).
SEED = """async () => {
  const db = await import('./src/db.js');
  const pad = n => String(n).padStart(2,'0');
  const iso = off => { const d = new Date(); d.setDate(d.getDate()+off); return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`; };
  await db.saveBook({id:'b1', title:'Compendio', author:'', unit:'paragraph', total:583, link:'', createdAt:1});
  await db.saveBook({id:'b2', title:'Short book', author:'', unit:'page', total:50, link:'', createdAt:2});
  const plan = [[0,12],[-1,25],[-2,20],[-4,30],[-5,30],[-6,null],[-20,15],[-21,40],[-35,10]];
  let at = 0, n = 0;
  for (const [off, min] of plan) {
    await db.saveSession({id:'s'+(n++), bookId:'b1', date:iso(off), startTime:'06:00', minutes:min, from:at, to:at+10, note:'', notes:[], createdAt:n});
    at += 10;
  }
  await db.saveSession({id:'s99', bookId:'b2', date:iso(-1), startTime:'08:00', minutes:15, from:0, to:50, note:'', notes:[], createdAt:99});
  return iso(0);
}"""
