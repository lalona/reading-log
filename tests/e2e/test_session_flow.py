"""Start → reading → finish flow, validation, cancel paths and in-session notes."""
import asyncio
from playwright.async_api import async_playwright
from helpers import Suite, serve, launch_options, text


async def main(s: Suite):
    with serve() as U:
        async with async_playwright() as p:
            browser = await p.chromium.launch(**launch_options())
            dialogs = {"accept": True}
            ctx, pg = await s.new_page(browser, dialogs)
            T = pg.inner_text
            active = lambda: pg.evaluate("JSON.parse(localStorage.getItem('reading-log:active'))")

            await pg.goto(U); await pg.wait_for_selector("text=Start with a book")
            await pg.click("text=Add a book")
            await pg.fill("input[name=title]", "Compendio"); await pg.select_option("select[name=unit]", "paragraph"); await pg.fill("input[name=total]", "583")
            await pg.click("text=Add book"); await pg.wait_for_selector("text=Journal")

            # Start screen
            await pg.click("a:has-text('Start reading')"); await pg.wait_for_selector("text=Start session")
            s.check(await pg.input_value("input[name=start]") == "0", "unread book starts at 0")
            await pg.fill("input[name=start]", "-3"); await pg.click("text=Start session")
            s.check("whole number" in await T("#err"), "negative start rejected")
            await pg.fill("input[name=start]", "600"); await pg.click("text=Start session")
            s.check("583 paragraphs" in await T("#err"), "start past total rejected")
            await pg.click("a.btn:has-text('Cancel')"); await pg.wait_for_selector("text=Journal")
            s.check(await active() is None, "cancel on start screen saves nothing")

            # Reading screen + notes
            await pg.click("a:has-text('Start reading')"); await pg.click("text=Start session"); await pg.wait_for_selector(".clock")
            await pg.goto(U + "#/start"); await pg.wait_for_selector("text=A session is already running")
            s.check(True, "second session blocked while one runs")
            await pg.click("text=Go to that session"); await pg.wait_for_selector("#qn")
            await pg.click("text=Add note"); s.check("Write something" in await T("#qnErr"), "empty note rejected")
            await pg.fill("#qnText", "Dios es amor"); await pg.fill("#qnPage", "900"); await pg.click("text=Add note")
            s.check("583 paragraphs" in await T("#qnErr"), "note page past total rejected")
            await pg.fill("#qnPage", "5"); await pg.click("text=Add note"); await pg.wait_for_selector("#noteList li")
            await pg.fill("#qnText", "Una pregunta"); await pg.click("text=Add note")
            s.check([n["page"] for n in (await active())["notes"]] == [5, None], "notes stored with optional page")
            await pg.click("#noteList li:nth-child(2) [data-edit]"); await pg.fill("[data-edit-text]", "Una pregunta (editada)"); await pg.fill("[data-edit-page]", "8"); await pg.click("[data-save]")
            s.check((await active())["notes"][1] == {**(await active())["notes"][1], "text": "Una pregunta (editada)", "page": 8}, "note edited")
            dialogs["accept"] = False; await pg.click("#noteList li:nth-child(1) [data-del]"); await pg.wait_for_timeout(200)
            s.check(len((await active())["notes"]) == 2, "declined delete keeps note")
            dialogs["accept"] = True
            await pg.reload(); await pg.wait_for_selector("#noteList li")
            s.check(await pg.locator("#noteList li").count() == 2, "session and notes survive reload")
            dialogs["accept"] = False; await pg.click("text=Cancel session"); await pg.wait_for_timeout(200); dialogs["accept"] = True
            s.check("2 notes will be lost" in dialogs["log"][-1], "cancel warns about notes", dialogs["log"][-1])

            # Finish screen
            await pg.click("text=Finish session"); await pg.wait_for_selector("input[name=end]")
            s.check("last note was at §8" in await T("#count"), "finish hints last noted page")
            await pg.click("#save"); s.check("stopped at" in await T("#err"), "ending page required")
            await pg.fill("input[name=start]", "10"); await pg.fill("input[name=end]", "5"); await pg.click("#save")
            s.check("can't be less than" in await T("#err"), "ending before start rejected")
            await pg.click("text=Back to reading"); await pg.wait_for_selector(".clock")
            s.check(await active() is not None, "back to reading keeps session")
            await pg.click("text=Finish session"); await pg.fill("input[name=end]", "19")
            s.check("19 paragraphs" in await T("#count"), "live count shown")
            await pg.fill("textarea[name=note]", "Buen comienzo.")
            await pg.click("#save"); await pg.wait_for_selector(".flash")
            s.check("now at §19" in await T(".flash") and await active() is None, "session saved and cleared")
            s.check(await pg.locator(".entry .notes li").count() == 2, "notes shown in journal")

            # Next start continues from last page; discard from finish
            await pg.click("a:has-text('Start reading')"); await pg.wait_for_selector("text=Start session")
            s.check(await pg.input_value("input[name=start]") == "19", "next session starts where you left off")
            await pg.click("text=Start session"); await pg.click("text=Finish session"); await pg.fill("input[name=end]", "30")
            await pg.click("text=Discard session"); await pg.wait_for_selector(".flash")
            s.check(await pg.locator(".entry").count() == 1, "discard saves nothing")

            # Edit a past session's notes; cancel keeps them
            await pg.click(".entry .edit"); await pg.wait_for_selector("#noteList li")
            await pg.click("#noteList li:nth-child(1) [data-del]"); await pg.click("button:has-text('Save changes')"); await pg.wait_for_selector(".flash")
            s.check(await pg.locator(".entry .notes li").count() == 1, "note deleted from past session")

            # Session for a deleted book is discarded
            await pg.click("a:has-text('Start reading')"); await pg.click("text=Start session"); await pg.wait_for_selector(".clock")
            await pg.goto(U + "#/book/new"); await pg.wait_for_selector("input[name=title]")
            bid = await pg.evaluate("JSON.parse(localStorage.getItem('reading-log:active')).bookId")
            await pg.goto(U + f"#/book/{bid}/edit"); await pg.click("text=Delete book"); await pg.wait_for_selector(".flash")
            s.check(await active() is None, "deleting the book clears its running session")

            # Old timer format from step 2 still loads
            await pg.click("text=Add a book"); await pg.fill("input[name=title]", "Physical"); await pg.click("text=Add book"); await pg.wait_for_selector("text=Journal")
            bid = (await pg.evaluate("location.hash")).split("/")[-1]
            await pg.evaluate(f"localStorage.setItem('reading-log:timer', JSON.stringify({{startedAt: Date.now()-5*60000, bookId:'{bid}'}}))")
            await pg.goto(U + "#/finish"); await pg.wait_for_selector("input[name=end]")
            s.check(await pg.input_value("input[name=minutes]") == "5", "old timer migrated (5 minutes)")
            await browser.close()


if __name__ == "__main__":
    suite = Suite("session flow")
    asyncio.run(main(suite))
    raise SystemExit(0 if suite.finish() else 1)
