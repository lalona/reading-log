"""Habit screen numbers against seeded sessions, goal setting and calendar."""
import asyncio
from playwright.async_api import async_playwright
from helpers import Suite, serve, launch_options, text, SEED


async def main(s: Suite):
    with serve() as U:
        async with async_playwright() as p:
            browser = await p.chromium.launch(**launch_options())
            ctx, pg = await s.new_page(browser)
            T = pg.inner_text
            await pg.goto(U); await pg.wait_for_selector("text=Start with a book")
            await pg.evaluate(SEED); await pg.reload(); await pg.wait_for_selector(".habit-card")

            # Seed: today, -1, -2 read; -3 not; -4..-6 read -> current 3, longest 3.
            s.check(text(await T(".habit-card")).startswith("3 | days in a row"), "home card streak")
            await pg.click(".habit-card"); await pg.wait_for_selector(".streak-hero")
            s.check("Longest streak: 3 days" in await T(".streak-hero"), "longest streak")
            await pg.fill("input[name=goal]", "0"); await pg.click("text=Save goal")
            s.check("between 1 and 600" in await T("#goalErr"), "invalid goal rejected")
            await pg.fill("input[name=goal]", "20"); await pg.click("text=Save goal"); await pg.wait_for_selector(".flash")
            s.check("Goal met 2 days in a row" in await T(".streak-hero"), "goal streak (yesterday 40, day before 20)")
            s.check("8 min to go" in await T(".today-box"), "today vs goal (12 of 20)")
            levels = await pg.evaluate("[...document.querySelectorAll('.cal-day.l3')].length")
            s.check(levels >= 3, "calendar shades goal days", str(levels))
            yday = await pg.evaluate("(()=>{const d=new Date();d.setDate(d.getDate()-1);const p=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`})()")
            on_page = await pg.locator(f".cal-day[data-day='{yday}']").count()
            if not on_page:
                await pg.click("#prevM")
            await pg.click(f".cal-day[data-day='{yday}']"); await pg.wait_for_selector(".day-detail h3")
            detail = await T("#dayDetail")
            s.check("40 min" in detail and "Short book" in detail and "Compendio" in detail, "day detail lists sessions", text(detail))
            await pg.goto(U); await pg.wait_for_selector(".habit-card")
            s.check("12 / 20 min" in await T(".habit-card"), "home card shows goal")
            await pg.goto(U + "#/habit"); await pg.click("#clearGoal"); await pg.wait_for_selector(".flash")
            s.check(await pg.input_value("input[name=goal]") == "", "goal removed")
            await browser.close()


if __name__ == "__main__":
    suite = Suite("habit")
    asyncio.run(main(suite))
    raise SystemExit(0 if suite.finish() else 1)
