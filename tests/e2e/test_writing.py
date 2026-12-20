"""Write tab: topics, the editor with autosave, sources, Send to a topic, habit words, export, backup."""
import asyncio, json, tempfile
from pathlib import Path
from playwright.async_api import async_playwright
from helpers import Suite, serve, launch_options, text, SEED

# A session with a quick note, final thoughts and a "where I stopped" sentence.
SEED_NOTES = """async () => {
  const db = await import('./src/db.js');
  const s = (await db.getSessionsForBook('b1')).find(x => x.id === 's0');
  await db.saveSession({ ...s, note: 'Me quedo con la idea de solidaridad.', stopText: 'El principio del bien común',
    notes: [{ id: 'n1', text: 'La dignidad de la persona es el centro', page: 5, at: Date.now() }] });
}"""


async def main(s: Suite):
    tmp = Path(tempfile.mkdtemp())
    with serve() as U:
        async with async_playwright() as p:
            browser = await p.chromium.launch(**launch_options())
            dialogs = {"accept": True}
            ctx, pg = await s.new_page(browser, dialogs, accept_downloads=True)
            T = pg.inner_text
            words_today = lambda: pg.evaluate("import('./src/db.js').then(m=>m.getWritingDays()).then(d=>{const t=new Date();const p=n=>String(n).padStart(2,'0');const k=`${t.getFullYear()}-${p(t.getMonth()+1)}-${p(t.getDate())}`;return (d.find(x=>x.date===k)||{words:0}).words})")
            entries = lambda: pg.evaluate("import('./src/db.js').then(m=>m.getEntries())")

            await pg.goto(U); await pg.wait_for_selector("text=Start with a book")
            await pg.evaluate(SEED); await pg.evaluate(SEED_NOTES)
            await pg.reload(); await pg.wait_for_selector(".tabs")
            s.check(await pg.locator(".tabs a").all_inner_texts() == ["Read", "Write", "Habit"], "tab bar on home")

            # Topics
            await pg.click(".tabs >> text=Write"); await pg.wait_for_selector("text=Start with a topic")
            await pg.click("button:has-text('Create topic')")
            s.check("Give the topic a name" in await T("#err"), "empty topic name rejected")
            await pg.fill("#newTopic input[name=title]", "El bien común"); await pg.fill("#newTopic input[name=description]", "Notas para un ensayo")
            await pg.click("button:has-text('Create topic')"); await pg.wait_for_selector(".topic-stats")
            s.check("Notas para un ensayo" in await T("header"), "topic page with description")
            await pg.goto(U + "#/write"); await pg.fill("#newTopic input[name=title]", "el bien común"); await pg.click("button:has-text('Create topic')")
            s.check("already have a topic" in await T("#err"), "duplicate topic name rejected")
            await pg.fill("#newTopic input[name=title]", "Trabajo"); await pg.click("button:has-text('Create topic')"); await pg.wait_for_selector(".topic-stats")

            # Editor: autosave, words, kinds
            await pg.goto(U + "#/write"); await pg.click(".topic-card:has-text('El bien común')"); await pg.click("a.btn:has-text('Write')")
            await pg.wait_for_selector("#etext")
            await pg.click("#done"); await pg.wait_for_selector(".topic-stats")
            s.check(len(await entries()) == 0, "empty new entry is not saved")
            await pg.click("a.btn:has-text('Write')"); await pg.wait_for_selector("#etext")
            await pg.type("#etext", "Una idea sobre el bien común", delay=5)
            s.check(await T("#wc") == "6 words", "live word count")
            await pg.wait_for_function("document.getElementById('saved').textContent === 'Saved'", timeout=5000)
            s.check(len(await entries()) == 1 and await words_today() == 6, "autosaved with 6 words counted")
            await pg.reload(); await pg.wait_for_selector("#etext")
            e = (await entries())[0]
            await pg.goto(U + f"#/entry/{e['id']}"); await pg.wait_for_selector("#etext")
            s.check(await pg.input_value("#etext") == "Una idea sobre el bien común", "text survives reload")
            await pg.fill("#etext", "Una idea"); await pg.dispatch_event("#etext", "input")
            await pg.click("button[data-kind=draft]"); await pg.fill("#etitle", "Ensayo")
            await pg.click("#done"); await pg.wait_for_selector(".entry-card")
            s.check(await words_today() == 6, "deleting words doesn't reduce today's count")
            s.check("Draft" in await T(".entry-card .kind-tag") and "Ensayo" in await T(".entry-card h3"), "kind and title saved")
            await pg.click(".entry-card .edit"); await pg.wait_for_selector("#etext")
            await pg.fill("#etext", "Una idea " + "palabra " * 300); await pg.dispatch_event("#etext", "input")
            await pg.click("a.back")  # leave right away: autosave must still flush
            await pg.wait_for_selector(".entry-card")
            s.check(await words_today() == 6 + 300, "flush on leaving counts the new words", str(await words_today()))
            s.check(await pg.is_visible(".entry-card .more"), "long entry shows Read more")
            await pg.click(".entry-card .more"); s.check(await T(".entry-card .more") == "Show less", "Read more expands")

            # Sources
            await pg.click("a.btn:has-text('Write')"); await pg.wait_for_selector("#etext")
            await pg.fill("#etext", "Comentario"); await pg.dispatch_event("#etext", "input")
            await pg.click("#addSource"); await pg.wait_for_selector("[data-sp=book]")
            await pg.select_option("[data-sp=book]", "b1")
            s.check(await pg.input_value("[data-sp=pos]") == "10" and await T("[data-sp=unit]") == "Paragraph", "source prefilled with where you are")
            await pg.fill("[data-sp=pos]", "164"); await pg.fill("[data-sp=quote]", "El principio del bien común")
            await pg.click("[data-sp=add]")
            s.check("Compendio · §164" in await T("#sourceList"), "source added")
            await pg.click("#done"); await pg.wait_for_selector(".entry-card")
            href = await pg.get_attribute(".entry-card .source-label a", "href")
            s.check(href == "#/book/b1", "source links to the book")

            # Move an entry to another topic
            await pg.click(".entry-card:has-text('Comentario') .edit"); await pg.wait_for_selector("#etext")
            await pg.select_option("select[name=topic]", label="Trabajo"); await pg.click("#done"); await pg.wait_for_selector(".topic-stats")
            s.check("Trabajo" in await T("header") and await pg.locator(".entry-card").count() == 1, "entry moved to another topic")

            # Clearing an entry asks to delete it
            await pg.click(".entry-card .edit"); await pg.wait_for_selector("#etext")
            await pg.fill("#etext", ""); await pg.dispatch_event("#etext", "input")
            await pg.click("[data-remove-source='0']")
            dialogs["accept"] = False; await pg.click("#done"); await pg.wait_for_timeout(300)
            s.check("empty. Delete it?" in dialogs["log"][-1] and await pg.locator("#etext").count() == 1, "empty entry: No keeps editing")
            dialogs["accept"] = True; await pg.click("#done"); await pg.wait_for_selector(".flash")
            s.check("deleted" in await T(".flash") and await pg.locator(".entry-card").count() == 0, "empty entry deleted on Yes")

            # Send to a topic from the journal
            await pg.goto(U + "#/book/b1"); await pg.wait_for_selector(".entry")
            await pg.click(".notes [data-send=note]"); await pg.wait_for_selector("#sf")
            s.check("Compendio · §5" in await T("#sf") and await pg.input_value("textarea[name=text]") == "La dignidad de la persona es el centro", "send prefilled with note and source")
            before = await words_today()
            await pg.click(".topic-opt:has-text('El bien común')"); await pg.click("button:has-text('Save to topic')"); await pg.wait_for_selector(".flash")
            s.check('Sent to "El bien común"' in await T(".flash") and "#/book/b1" in pg.url, "sent and back to the book")
            s.check(await words_today() == before, "sending your reading note doesn't count as new writing")
            await pg.click("[data-send=stop]"); await pg.wait_for_selector("#sf")
            s.check("El principio del bien común" in await T("#sf"), "stop sentence sent as a quote")
            await pg.click(".topic-opt:has-text('New topic')"); await pg.fill("input[name=newTopic]", "Citas")
            await pg.click("button:has-text('Save to topic')"); await pg.wait_for_selector(".flash")
            s.check('Sent to "Citas"' in await T(".flash"), "quote sent to a new topic")
            await pg.click("[data-send=final]"); await pg.wait_for_selector("#sf")
            await pg.click("a.btn:has-text('Cancel')"); await pg.wait_for_selector(".entry")
            s.check(len([x for x in await entries() if "solidaridad" in x["text"]]) == 0, "cancel sends nothing")

            # Send from a running session
            await pg.click("a:has-text('Start reading')"); await pg.click("#go"); await pg.wait_for_selector("#qn")
            await pg.fill("#qnText", "Pensamiento en vivo"); await pg.fill("#qnPage", "95"); await pg.click("text=Add note")
            await pg.click("#noteList [data-send-note]"); await pg.wait_for_selector("#sf")
            await pg.click(".topic-opt:has-text('Trabajo')"); await pg.click("button:has-text('Save to topic')"); await pg.wait_for_selector(".clock")
            s.check(await pg.evaluate("!!localStorage.getItem('reading-log:active')"), "back to the running session")
            await pg.click("text=Cancel session"); await pg.wait_for_selector(".flash")

            # Topic page shows sent entries; export
            await pg.goto(U + "#/write"); await pg.click(".topic-card:has-text('El bien común')"); await pg.wait_for_selector(".entry-card")
            async with pg.expect_download() as dl:
                await pg.click("#export")
            d = await dl.value; path = tmp / d.suggested_filename; await d.save_as(path); md = path.read_text()
            s.check(d.suggested_filename == "el-bien-comun.md" and md.startswith("# El bien común") and "Compendio · §5" in md and "## Ensayo" in md, "Markdown export", md[:200])

            # Habit
            await pg.goto(U + "#/habit"); await pg.wait_for_selector(".writing-habit")
            s.check(text(await T(".writing-habit .totals")).startswith("1 | day in a row | 307 | words today"), "writing streak and words today", text(await T(".writing-habit .totals")))
            today_cell = ".cal-day.today"
            s.check("w" in (await pg.get_attribute(today_cell, "class")).split(), "calendar marks today as a writing day")
            await pg.click(today_cell); await pg.wait_for_selector(".day-writing")
            s.check("307 words written" in await T("#dayDetail") and "Ensayo" in await T("#dayDetail"), "day detail lists writing")
            await pg.click(".tabs >> text=Read"); await pg.wait_for_selector(".habit-card")
            s.check("Writing: 1-day streak · 307 words today" in await T(".habit-card"), "home card writing line")

            # Backup includes writing; deleting a topic removes its entries
            await pg.goto(U + "#/settings"); await pg.wait_for_selector("#download")
            s.check("3 topics" in await T(".status-box"), "settings counts topics")
            async with pg.expect_download() as dl:
                await pg.click("#download")
            d = await dl.value; bpath = tmp / "b.json"; await d.save_as(bpath); data = json.loads(bpath.read_text())["data"]
            s.check(len(data["topics"]) == 3 and len(data["entries"]) >= 4 and data["writingDays"][0]["words"] == 307, "backup includes writing")
            await pg.goto(U + "#/write"); await pg.click(".topic-card:has-text('Citas')"); await pg.wait_for_selector("details.topic-edit")
            await pg.click("details.topic-edit summary"); await pg.click("#delTopic"); await pg.wait_for_selector(".flash")
            s.check("1 entry" in dialogs["log"][-1] and not [x for x in await entries() if x["sources"] and x["sources"][0]["quote"] == "El principio del bien común"], "delete topic removes its entries")
            await pg.goto(U + "#/settings"); await pg.set_input_files("#file", str(bpath)); await pg.wait_for_selector(".preview")
            await pg.click("#merge"); await pg.wait_for_selector(".flash")
            s.check("1 new topic" in await T(".flash"), "merge brings the deleted topic back", await T(".flash"))
            await browser.close()


if __name__ == "__main__":
    suite = Suite("writing")
    asyncio.run(main(suite))
    raise SystemExit(0 if suite.finish() else 1)
