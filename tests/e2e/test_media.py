"""Item types: videos and podcasts tracked by time, links that open at the second, wording per type."""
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
            await pg.goto(U); await pg.wait_for_selector("text=Start with a book")

            # Add a video
            await pg.click("a:has-text('Add to library')"); await pg.wait_for_selector("text=What is it?")
            await pg.click(".type-opt:has-text('Video')")
            s.check(await pg.is_hidden("#unitField"), "video has no 'count by' choice")
            s.check(await T("#totalLabel") == "Length" and await T("#authorLabel") == "Channel or creator", "video labels")
            await pg.fill("input[name=title]", "Charla sobre doctrina social")
            await pg.fill("input[name=total]", "45:99"); await pg.fill("input[name=link]", "https://www.youtube.com/watch?v=abc123")
            await pg.click("button:has-text('Add to library')")
            s.check("length doesn't look right" in await T("#err"), "invalid length rejected")
            await pg.fill("input[name=total]", "45:10"); await pg.click("button:has-text('Add to library')"); await pg.wait_for_selector("text=Journal")
            s.check(text(await T(".where")) == "0:00 | of 45:10 · 0%", "progress shown as time", text(await T(".where")))
            s.check(await pg.locator("a:has-text('Start watching')").count() == 1, "button says Start watching")

            # Start
            await pg.click("a:has-text('Start watching')"); await pg.wait_for_selector("#go")
            s.check(await pg.input_value("input[name=start]") == "0:00" and await T("#go") == "Start watching", "start prefilled 0:00")
            await pg.fill("input[name=start]", "abc"); await pg.click("#go")
            s.check("minutes:seconds" in await T("#err"), "bad start time rejected")
            await pg.fill("input[name=start]", "50"); await pg.click("#go")
            s.check("This video is 45:10 long." in await T("#err"), "start past the end rejected")
            await pg.fill("input[name=start]", "0"); await pg.click("#go"); await pg.wait_for_selector(".clock")
            s.check("Watching for" in await T(".clock"), "clock says Watching for")

            # Quick note at a time
            await pg.fill("#qnText", "Buen punto sobre el bien común"); await pg.fill("#qnPage", "12:75"); await pg.click("text=Add note")
            s.check("minutes:seconds" in await T("#qnErr"), "bad note time rejected")
            await pg.fill("#qnPage", "12.30"); await pg.click("text=Add note"); await pg.wait_for_selector("#noteList li")
            s.check("12:30" in await T("#noteList"), "note tagged 12:30 (typed 12.30)")

            # Finish
            await pg.click("text=Finish session"); await pg.wait_for_selector("input[name=end]")
            s.check(await pg.input_value("input[name=start]") == "0:00" and await pg.locator("textarea[name=stop]").count() == 0, "finish: time fields, no sentence box")
            await pg.fill("input[name=start]", "10:00"); await pg.fill("input[name=end]", "5"); await pg.click("#save")
            s.check("can't be less than" in await T("#err") and "5:00" in await T("#err"), "end before start rejected (shown as times)")
            await pg.fill("input[name=start]", "0"); await pg.fill("input[name=end]", "50:00"); await pg.click("#save")
            s.check("45:10 long" in await T("#err"), "end past length rejected")
            await pg.fill("input[name=end]", "25:30"); s.check("26 min" in await T("#count"), "live duration shown", await T("#count"))
            await pg.click("#save"); await pg.wait_for_selector(".flash")
            s.check("now at 25:30" in await T(".flash"), "saved at 25:30")
            href = await pg.get_attribute(".stop a.btn", "href")
            s.check(href == "https://www.youtube.com/watch?v=abc123&t=1530s" and "Continue watching" in await T(".stop"), "Continue watching opens at 25:30", href)
            s.check("+26 min" in await T(".entry .range") and "12:30" in await T(".entry .notes"), "journal shows duration and note time")

            # Next session continues; past session form uses time
            await pg.click("a:has-text('Start watching')"); await pg.wait_for_selector("#go")
            s.check(await pg.input_value("input[name=start]") == "25:30", "next start at 25:30")
            await pg.click("a.btn:has-text('Cancel')"); await pg.wait_for_selector("text=Journal")
            await pg.click("text=Log a past session"); await pg.wait_for_selector("input[name=from]")
            s.check(await pg.input_value("input[name=from]") == "25:30" and await pg.get_attribute("input[name=to]", "type") == "text", "past session form uses time")
            await pg.fill("input[name=to]", "30"); await pg.click("button:has-text('Save session')"); await pg.wait_for_selector(".flash")
            s.check((await T(".where")).startswith("30:00"), "past session saved at 30:00")

            # Podcast on a site that can't start at a time
            await pg.goto(U + "#/book/new"); await pg.wait_for_selector("text=What is it?")
            await pg.click(".type-opt:has-text('Podcast')")
            s.check(await T("#authorLabel") == "Show", "podcast labels")
            await pg.fill("input[name=title]", "Episodio 12"); await pg.fill("input[name=link]", "https://open.spotify.com/episode/xyz")
            await pg.click("button:has-text('Add to library')"); await pg.wait_for_selector("a:has-text('Start listening')")
            await pg.click("text=Log a past session"); await pg.fill("input[name=to]", "18:20"); await pg.click("button:has-text('Save session')"); await pg.wait_for_selector(".stop")
            stop = await T(".stop")
            s.check("Open episode" in stop and "jump to 18:20" in stop, "no exact time link: says where to jump", text(stop))

            # A book: switching the session form between book and video swaps the fields
            await pg.goto(U + "#/book/new"); await pg.wait_for_selector("text=What is it?")
            await pg.fill("input[name=title]", "Libro"); await pg.fill("input[name=total]", "200")
            await pg.click("button:has-text('Add to library')"); await pg.wait_for_selector("text=Journal")
            await pg.click("text=Log a past session"); await pg.wait_for_selector("input[name=from]")
            s.check(await pg.get_attribute("input[name=from]", "type") == "number" and await pg.locator("textarea[name=stop]").count() == 1, "book: page numbers and sentence box")
            vid = await pg.evaluate("[...document.querySelectorAll('select[name=book] option')].find(o=>o.textContent.startsWith('Charla')).value")
            await pg.select_option("select[name=book]", vid)
            s.check(await pg.get_attribute("input[name=from]", "type") == "text" and await pg.input_value("input[name=from]") == "30:00", "switching to the video swaps to time")

            # Changing the unit of an item with sessions asks first
            await pg.goto(U); await pg.wait_for_selector(".card")
            s.check(await pg.locator(".type-tag:has-text('Video')").count() == 1 and await pg.locator(".type-tag:has-text('Podcast')").count() == 1, "library cards show type")
            await pg.click(".card:has-text('Charla')"); await pg.click("text=Edit details"); await pg.wait_for_selector("text=What is it?")
            s.check(await pg.is_checked("input[name=type][value=video]") and await pg.input_value("input[name=total]") == "45:10", "edit shows type and length")
            await pg.click(".type-opt:has-text('Book')"); dialogs["accept"] = False
            await pg.click("button:has-text('Save changes')"); await pg.wait_for_timeout(300)
            s.check("changes how progress is counted" in dialogs["log"][-1] and "Edit details" in await T("h1"), "unit change asks; No keeps the form")
            dialogs["accept"] = True
            await browser.close()


if __name__ == "__main__":
    suite = Suite("videos and podcasts")
    asyncio.run(main(suite))
    raise SystemExit(0 if suite.finish() else 1)
