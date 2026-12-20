"""Archive: move finished items out of Home and Start, bring them back, edge cases."""
import asyncio, json, tempfile
from pathlib import Path
from playwright.async_api import async_playwright
from helpers import Suite, serve, launch_options, text, SEED


async def main(s: Suite):
    tmp = Path(tempfile.mkdtemp())
    with serve() as U:
        async with async_playwright() as p:
            browser = await p.chromium.launch(**launch_options())
            ctx, pg = await s.new_page(browser, accept_downloads=True)
            T = pg.inner_text
            options = lambda: pg.evaluate("[...document.querySelectorAll('select[name=book] option')].map(o => o.textContent)")

            await pg.goto(U); await pg.wait_for_selector("text=Start with a book")
            await pg.evaluate(SEED); await pg.reload(); await pg.wait_for_selector(".card")
            s.check(await pg.locator(".cards .card").count() == 2 and await pg.locator("a:has-text('Archive (')").count() == 0, "home shows both items, no archive link yet")

            # A finished item suggests archiving
            await pg.click(".card:has-text('Short book')"); await pg.wait_for_selector(".archive-note")
            s.check("You finished this book" in await T(".archive-note"), "finished item suggests the archive")
            await pg.click("#archive"); await pg.wait_for_selector(".flash")
            s.check("moved to the archive" in await T(".flash") and await pg.locator(".cards .card").count() == 1, "archived item leaves Home")
            s.check(await pg.locator("a:has-text('Archive (1)')").count() == 1, "home links to Archive (1)")

            # Not offered when starting or logging
            await pg.click("a:has-text('Start a session')"); await pg.wait_for_selector("#go")
            s.check(await options() == ["Compendio"], "start lists only active items")
            await pg.goto(U + "#/log"); await pg.wait_for_selector("select[name=book]")
            s.check(await options() == ["Compendio"], "log a past session lists only active items")

            # Archive screen and archived item page
            await pg.goto(U); await pg.click("a:has-text('Archive (1)')"); await pg.wait_for_selector(".archive-card")
            s.check("Archived" in await T(".archive-card") and "p. 50 of 50 · 100%" in await T(".archive-card"), "archive lists the item with date and progress", text(await T(".archive-card")))
            await pg.click(".archive-card a"); await pg.wait_for_selector("#unarchive")
            s.check(await pg.get_attribute("a.back", "href") == "#/archive" and await pg.locator("a:has-text('Start reading')").count() == 0, "archived page: back to archive, no Start")
            s.check(await pg.locator(".entry").count() == 1, "archived item keeps its journal")
            await pg.click("text=Log a past session"); await pg.wait_for_selector("select[name=book]")
            s.check("Short book" in await options(), "can still log a past session from its page")
            await pg.click("a.back"); await pg.wait_for_selector("#unarchive")
            await pg.click("#unarchive"); await pg.wait_for_selector(".flash")
            s.check("back in your library" in await T(".flash") and await pg.locator("#unarchive").count() == 0, "brought back from its page")

            # Archive again, then bring back from the archive list
            await pg.click("#archive"); await pg.wait_for_selector("text=moved to the archive")
            await pg.goto(U + "#/archive"); await pg.click("[data-restore]"); await pg.wait_for_selector(".flash")
            s.check("Nothing archived yet" in await T("main"), "brought back from the archive list")
            await pg.goto(U); await pg.wait_for_selector(".card")
            s.check(await pg.locator(".cards .card").count() == 2, "item back on Home")

            # An unfinished item can be archived too, but not while a session runs
            await pg.click(".card:has-text('Compendio')"); await pg.wait_for_selector("a:has-text('Start reading')")
            await pg.click("a:has-text('Start reading')"); await pg.click("#go"); await pg.wait_for_selector(".clock")
            await pg.goto(U + "#/book/b1"); await pg.wait_for_selector("#archive")
            await pg.click("#archive")
            s.check("session with this is running" in await T("#archiveErr"), "can't archive during a running session")
            await pg.goto(U + "#/reading"); await pg.click("text=Cancel session"); await pg.wait_for_selector(".flash")
            await pg.click("#archive"); await pg.wait_for_selector("text=moved to the archive")
            await pg.goto(U + "#/book/b2"); await pg.click("#archive"); await pg.wait_for_selector("text=Short book\" moved to the archive")

            # Everything archived
            s.check("Nothing active right now" in await T("main") and await pg.locator("a:has-text('Start a session')").count() == 0, "home when everything is archived")
            await pg.goto(U + "#/start"); await pg.wait_for_selector("text=Open the archive")
            s.check(True, "start explains everything is archived")

            # Still citable, still in habit and backups
            await pg.goto(U + "#/write"); await pg.fill("#newTopic input[name=title]", "Notas"); await pg.click("button:has-text('Create topic')"); await pg.wait_for_selector(".topic-stats")
            await pg.click("a.btn:has-text('Write')"); await pg.click("#addSource"); await pg.wait_for_selector("[data-sp=book]")
            groups = await pg.evaluate("[...document.querySelectorAll('[data-sp=book] optgroup')].map(g => g.label + ':' + g.children.length)")
            s.check(groups == ["Active:0", "Archive:2"], "archived items can still be cited", str(groups))
            await pg.goto(U + "#/habit"); await pg.wait_for_selector(".streak-hero")
            s.check("3" in await T(".big-num"), "habit still counts archived items' sessions")
            await pg.goto(U + "#/settings"); await pg.wait_for_selector("#download")
            async with pg.expect_download() as dl:
                await pg.click("#download")
            d = await dl.value; path = tmp / "b.json"; await d.save_as(path)
            books = json.loads(path.read_text())["data"]["books"]
            s.check(all(isinstance(b.get("archivedAt"), int) for b in books), "backup keeps the archive")
            await browser.close()


if __name__ == "__main__":
    suite = Suite("archive")
    asyncio.run(main(suite))
    raise SystemExit(0 if suite.finish() else 1)
