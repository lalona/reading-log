"""Service worker, manifest and offline use, served under /reading-log/ like GitHub Pages."""
import asyncio
from playwright.async_api import async_playwright
from helpers import Suite, serve, launch_options


async def main(s: Suite):
    with serve(prefix="reading-log") as U:
        async with async_playwright() as p:
            browser = await p.chromium.launch(**launch_options())
            ctx, pg = await s.new_page(browser)
            await pg.goto(U); await pg.wait_for_selector("text=Start with a book")
            await pg.evaluate("navigator.serviceWorker.ready")
            cdp = await ctx.new_cdp_session(pg)
            manifest = await cdp.send("Page.getAppManifest")
            s.check(not manifest.get("errors"), "manifest has no errors", str(manifest.get("errors")))
            install = [e["errorId"] for e in (await cdp.send("Page.getInstallabilityErrors")).get("installabilityErrors", [])]
            s.check(not [e for e in install if e != "in-incognito"], "installable (ignoring test incognito)", str(install))
            await cdp.detach()  # an open DevTools session interferes with offline emulation
            await pg.reload(); await pg.wait_for_selector("text=Start with a book")
            s.check(await pg.evaluate("!!navigator.serviceWorker.controller"), "page controlled by service worker")

            await ctx.set_offline(True)
            await pg.reload(); await pg.wait_for_selector("text=Start with a book")
            s.check(True, "app loads offline")
            state = await pg.evaluate("[navigator.onLine, document.getElementById('offline').hidden]")
            s.check(state == [False, False], "offline notice shown", str(state))
            await pg.click("a:has-text('Add to library')"); await pg.fill("input[name=title]", "Offline book"); await pg.fill("input[name=total]", "100")
            await pg.click("button:has-text('Add to library')"); await pg.wait_for_selector("text=Journal")
            await pg.click("a:has-text('Start reading')"); await pg.click("#go"); await pg.wait_for_selector(".clock")
            await pg.click("text=Finish session"); await pg.fill("input[name=end]", "12"); await pg.click("#save"); await pg.wait_for_selector(".flash")
            s.check("p. 12" in await pg.inner_text(".flash"), "full session saved offline")
            p2 = await ctx.new_page(); await p2.goto(U + "#/habit"); await p2.wait_for_selector(".streak-hero")
            s.check(True, "deep link opens offline")
            await ctx.set_offline(False)
            await browser.close()


if __name__ == "__main__":
    suite = Suite("offline / PWA")
    asyncio.run(main(suite))
    raise SystemExit(0 if suite.finish() else 1)
