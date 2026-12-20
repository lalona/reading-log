"""Backup download, delete all, restore (replace and merge) and bad files."""
import asyncio, json, tempfile
from pathlib import Path
from playwright.async_api import async_playwright
from helpers import Suite, serve, launch_options, SEED


async def main(s: Suite):
    tmp = Path(tempfile.mkdtemp())
    with serve() as U:
        async with async_playwright() as p:
            browser = await p.chromium.launch(**launch_options())
            dialogs = {"accept": True}
            ctx, pg = await s.new_page(browser, dialogs, accept_downloads=True)
            T = pg.inner_text
            count_books = lambda: pg.evaluate("import('./src/db.js').then(m=>m.getBooks()).then(b=>b.length)")

            await pg.goto(U); await pg.wait_for_selector("text=Start with a book")
            await pg.evaluate(SEED); await pg.reload(); await pg.wait_for_selector(".habit-card")
            s.check("No backup yet" in await T(".backup-due"), "home reminds to back up")
            await pg.goto(U + "#/start/b1"); await pg.click("#go"); await pg.fill("#qnText", "nota de respaldo"); await pg.click("text=Add note")
            await pg.click("text=Finish session"); await pg.fill("input[name=end]", "100"); await pg.fill("textarea[name=stop]", "la última frase")
            await pg.click("#save"); await pg.wait_for_selector(".flash")
            await pg.goto(U + "#/habit"); await pg.fill("input[name=goal]", "25"); await pg.click("text=Save goal"); await pg.wait_for_selector(".flash")

            await pg.goto(U + "#/settings"); await pg.wait_for_selector("#download")
            async with pg.expect_download() as dl:
                await pg.click("#download")
            d = await dl.value
            path = tmp / d.suggested_filename
            await d.save_as(path)
            data = json.loads(path.read_text())
            s.check(data["app"] == "reading-log" and data["format"] == 1, "backup file header")
            s.check(len(data["data"]["books"]) == 2 and len(data["data"]["sessions"]) == 11, "backup has all books and sessions")
            s.check({"key": "dailyGoal", "value": 25} in data["data"]["settings"], "backup has the goal")
            s.check(any(x.get("notes") and x.get("stopText") == "la última frase" for x in data["data"]["sessions"]), "backup has notes and stop text")
            await pg.wait_for_selector(".flash")
            await pg.goto(U); await pg.wait_for_selector(".habit-card")
            s.check(await pg.locator(".backup-due").count() == 0, "reminder gone after backup")

            await pg.goto(U + "#/settings"); await pg.click("#wipe"); await pg.wait_for_selector("text=Start with a book")
            s.check(len(dialogs["log"]) >= 2 and await count_books() == 0, "delete all asks twice and deletes")

            await pg.goto(U + "#/settings"); await pg.wait_for_selector("#file")
            (tmp / "bad.json").write_text("{not json")
            await pg.set_input_files("#file", str(tmp / "bad.json")); await pg.wait_for_timeout(300)
            s.check("can't be read" in await T("#importErr"), "invalid JSON refused")
            (tmp / "other.json").write_text('{"hello": 1}')
            await pg.set_input_files("#file", str(tmp / "other.json")); await pg.wait_for_timeout(300)
            s.check("isn't a Reading Log backup" in await T("#importErr"), "unrelated JSON refused")

            await pg.set_input_files("#file", str(path)); await pg.wait_for_selector(".preview")
            s.check("2 items, 11 sessions" in await T(".preview"), "preview before restoring")
            await pg.click("#replace"); await pg.wait_for_selector(".flash")
            s.check(await count_books() == 2, "restore into empty phone")
            await pg.goto(U + "#/habit"); await pg.wait_for_selector("input[name=goal]")
            s.check(await pg.input_value("input[name=goal]") == "25", "goal restored")

            await pg.goto(U + "#/book/new"); await pg.fill("input[name=title]", "Solo en el teléfono"); await pg.click("button:has-text('Add to library')"); await pg.wait_for_selector("text=Journal")
            await pg.goto(U + "#/settings"); await pg.set_input_files("#file", str(path)); await pg.wait_for_selector(".preview")
            await pg.click("#merge"); await pg.wait_for_selector(".flash")
            s.check("Nothing new" in await T(".flash") and await count_books() == 3, "merge adds nothing twice, keeps phone-only book")
            await pg.set_input_files("#file", str(path)); await pg.wait_for_selector(".preview")
            dialogs["accept"] = False; await pg.click("#replace"); await pg.wait_for_timeout(300)
            s.check(await count_books() == 3, "declined replace changes nothing")
            dialogs["accept"] = True; await pg.click("#replace"); await pg.wait_for_selector(".flash")
            s.check(await count_books() == 2, "replace makes phone match backup")
            await browser.close()


if __name__ == "__main__":
    suite = Suite("backup")
    asyncio.run(main(suite))
    raise SystemExit(0 if suite.finish() else 1)
