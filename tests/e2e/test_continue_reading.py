"""Percent unit for articles and "Where I stopped" links that open the page at the sentence."""
import asyncio, tempfile
from pathlib import Path
from playwright.async_api import async_playwright
from helpers import Suite, serve, launch_options, text

SENTENCE = "Aquí está la frase exacta donde me detuve, con una coma, y un guion: bien-común final."


def make_article(directory):
    body = "".join(f"<p>Paragraph {i}. " + "Lorem ipsum dolor sit amet, consectetur adipiscing elit. " * 12 + "</p>" for i in range(1, 80))
    half = len(body) // 2
    cut = body.index("<p>", half)
    html = f'<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><h1>Long article</h1>{body[:cut]}<p id="mark">{SENTENCE}</p>{body[cut:]}</body></html>'
    Path(directory, "article.html").write_text(html, encoding="utf-8")


async def main(s: Suite):
    site = tempfile.mkdtemp()
    make_article(site)
    with serve() as U, serve(site) as SITE:
        ART = SITE + "article.html"
        async with async_playwright() as p:
            browser = await p.chromium.launch(**launch_options())
            ctx, pg = await s.new_page(browser)
            T = pg.inner_text
            await pg.goto(U); await pg.wait_for_selector("text=Start with a book")

            await pg.click("a:has-text('Add to library')"); await pg.fill("input[name=title]", "Long article")
            await pg.click(".type-opt:has-text('Article')")
            s.check(await pg.input_value("select[name=unit]") == "percent", "article counts in percent by default")
            s.check(await pg.is_hidden("#totalField") and "0% to 100%" in await T("#unitHint"), "percent hides total")
            await pg.fill("input[name=link]", ART); await pg.click("button:has-text('Add to library')"); await pg.wait_for_selector("text=Journal")
            s.check((await T(".where")).strip() == "0%", "percent position shown")

            await pg.click("a:has-text('Start reading')"); await pg.fill("input[name=start]", "100"); await pg.click("#go")
            s.check("already at 100%" in await T("#err"), "can't start at 100%")
            await pg.fill("input[name=start]", "0"); await pg.click("#go"); await pg.wait_for_selector(".clock")
            s.check(await pg.locator("text=Open article ›").count() == 1, "reading screen links the article")
            await pg.click("text=Finish session"); await pg.fill("input[name=end]", "120"); await pg.click("#save")
            s.check("above 100%" in await T("#err"), "over 100% rejected")
            await pg.fill("input[name=end]", "45"); s.check("45%" in await T("#count"), "percent count")
            await pg.fill("textarea[name=stop]", f"“{SENTENCE}”")
            await pg.click("#save"); await pg.wait_for_selector(".stop")
            s.check(SENTENCE in await T(".stop"), "stop sentence shown without quotes")
            s.check("+45%" in await T(".entry .range"), "journal shows +45%")

            async with ctx.expect_page() as newp:
                await pg.click(".stop a.btn")
            art = await newp.value
            await art.wait_for_load_state("load"); await art.wait_for_timeout(1200)
            top = await art.evaluate("document.getElementById('mark').getBoundingClientRect().top")
            s.check(await art.evaluate("scrollY") > 1000 and 0 <= top < 844, "Continue reading scrolls to the sentence", f"scrollY/top={top}")
            await art.close()

            await pg.click("a:has-text('Start reading')"); await pg.wait_for_selector("#stopBox .stop")
            s.check(await pg.input_value("input[name=start]") == "45", "next start at 45%")
            await pg.click("#go"); await pg.wait_for_selector(".clock")
            s.check("Pick up from" in await T(".stop"), "reading screen shows where to pick up")
            await pg.click("text=Finish session"); await pg.fill("input[name=end]", "60")
            await pg.fill("textarea[name=stop]", ART + "#:~:text=Paragraph%2060.-,Lorem%20ipsum,-dolor")
            await pg.click("#save"); await pg.wait_for_selector(".stop")
            s.check("Lorem ipsum" in await T(".stop") and "Paragraph%2060" in await pg.get_attribute(".stop a.btn", "href"), "pasted highlight link kept")

            await pg.goto(U + "#/book/new"); await pg.fill("input[name=title]", "Physical"); await pg.click("button:has-text('Add to library')"); await pg.wait_for_selector("text=Journal")
            await pg.click("text=Log a past session"); await pg.fill("input[name=to]", "12"); await pg.fill("textarea[name=stop]", "al final del capítulo dos")
            await pg.click("button:has-text('Save session')"); await pg.wait_for_selector(".stop")
            s.check(await pg.locator(".stop a.btn").count() == 0, "physical book: stop text without a link")
            await browser.close()


if __name__ == "__main__":
    suite = Suite("continue reading")
    asyncio.run(main(suite))
    raise SystemExit(0 if suite.finish() else 1)
