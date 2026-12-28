"""UI smoke test: drives the app in headless Chromium through a full season.
Run from the repo root:  python3 tests/ui_test.py   (needs: pip install playwright; playwright install chromium)
Screenshots go to $SHOTS (default ./shots)."""
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("SHOTS", os.path.join(ROOT, "shots"))
os.makedirs(OUT, exist_ok=True)
PORT = 8766
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(env={**os.environ, "TZ": "America/Los_Angeles"})
        pg = b.new_page(viewport={"width": int(os.environ.get("VW", "1400")), "height": 1000})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
        pg.route("**/gist.githubusercontent.com/**", lambda r: r.fulfill(status=404, body=""))
        url = f"http://localhost:{PORT}/"
        pg.goto(url + "#/home"); pg.wait_for_selector(".kpis")
        pg.screenshot(path=f"{OUT}/01-home.png", full_page=True)
        # Big Ten: 8-team double elimination; Horizon: double elimination
        pg.goto(url + "#/standings"); pg.wait_for_selector("[data-format]", state="attached")
        open_all = "document.querySelectorAll('details').forEach(d => d.open = true)"
        for sel, val in [("select[data-format='Big Ten']", "double"), ("select[data-size='Big Ten']", "8"), ("select[data-format='Horizon']", "double"), ("select[data-weekend='Big Ten']", "dh-sun")]:
            pg.evaluate(open_all); pg.select_option(sel, val); pg.wait_for_timeout(200)
        # Standings: every conference at once, or one with the full table and the race
        assert pg.locator(".st-panel").count() >= 6 and pg.locator(".st-pills a.on", has_text="All conferences").count() == 1
        pg.click(".st-pills a:has-text('Big Ten')"); pg.wait_for_selector(".st-full")
        assert pg.locator(".st-race .st-rr").count() >= 5 and pg.locator(".st-leaders a.on").count() == 1, "single conference: race and leaders"
        head = pg.locator(".st-full thead").inner_text()
        assert "Neutral" in head and "RS" not in head
        pg.screenshot(path=f"{OUT}/01b-standings-solo.png", full_page=True)
        pg.goto(url + "#/schedule"); pg.wait_for_selector(".game")
        pg.click("#w-sim"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/02-schedule.png", full_page=False)
        # Last 5: the scores and opponents only show while it's hovered
        pg.goto(url + "#/standings/Big%20Ten"); pg.wait_for_selector("[data-l5]")
        assert not pg.locator(".wk-pop").is_visible()
        l5 = pg.locator("[data-l5]").first; l5.hover(); assert pg.locator(".wk-pop .l5-row > div").count() == min(5, l5.locator("path:not(.run)").count())
        pg.screenshot(path=f"{OUT}/01c-last5.png")
        pg.mouse.move(5, 5); assert not pg.locator(".wk-pop").is_visible(), "closes when the mouse leaves"
        pg.goto(url + "#/schedule"); pg.wait_for_selector(".bp")
        # open a game and simulate in the editor, then save
        assert pg.locator(".bp-stop.on").get_attribute("data-day") == "" and pg.locator(".day-group").count() == pg.locator(".bp-stop").count() - 1 >= 4, "a week opens with every day"; pg.locator("[data-next]").first.click()
        assert "Week 2" in pg.inner_text(".sch-hero h1"), "a finished week's base leads to the next week"
        pg.locator(".bp-stop").nth(1).click(); pg.click("#w-day"); pg.wait_for_timeout(300); d1 = pg.locator(".bp-stop.on").get_attribute("data-day"); assert d1 and pg.locator(".bp-stop.run").count() == 1; pg.locator("[data-next]").first.click()
        assert pg.locator(".bp-stop.on").get_attribute("data-day") not in ("", d1), "and a finished day's to the next day"
        # Conference games hang a tab with the conference's logo, clear of the diamond;
        # the rank is by the name and both records are on their own line.
        pg.click("[data-week='10']"); pg.wait_for_selector(".bp")
        # A base for every game day in order, however many, and home plate last.
        SPOTS = "[...document.querySelectorAll('.bp-stop')].slice(1).map(b => [b.dataset.day, b.querySelector('svg').classList[0].slice(3), +b.querySelector('small').textContent.match(/\\d+/)[0]])"
        def check_spots(where):
            got = pg.evaluate(SPOTS); order = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
            assert [k for _, k, _ in got] == ["base"] * (len(got) - 1) + ["home"] and [d for d, _, _ in got] == [d for d in order if d in [x[0] for x in got]], (where, got)
            assert sum(n for _, _, n in got) == pg.locator(".games .game").count() and pg.locator(".day-group").count() == len(got), (where, "every game is on the page")
            return len(got)
        sizes = set()
        for w in range(1, 13): pg.click(f"[data-week='{w}']"); sizes.add(check_spots(w))
        assert 4 in sizes and max(sizes) > 4, f"weeks with four days and with more: {sizes}"
        pg.click("[data-week='10']"); pg.wait_for_selector(".bp")
        big = {}
        for day in ("Fri", "Sat", "Sun"):
            pg.click(f"[data-day='{day}']"); pg.wait_for_selector(".game.gd")
            assert pg.locator(".bp-stop.on").get_attribute("data-day") == day
            big[day] = pg.evaluate("[...document.querySelectorAll('.game.conf-game')].filter(g => g.querySelector('.gd-tab').title.startsWith('Big Ten')).map(g => g.querySelector('.ga-tag').textContent.includes('DH'))")
        assert not big["Fri"] and big["Sat"] and all(big["Sat"]) and big["Sun"] and not any(big["Sun"]), f"Big Ten: Saturday doubleheader, then Sunday: {big}"
        # The diamond's line is split by win chance, and is all one color after.
        odds = pg.evaluate("""() => [...document.querySelectorAll('.gd .gd-dia')].map(d => { const g = d.closest('.game'), p = [...d.querySelectorAll('path')].slice(1), t = (d.title.match(/(\\d+)%, .* (\\d+)%/) || []).slice(1).map(Number), away = p[1] ? +p[1].getAttribute('stroke-dasharray').split(' ')[2] : null; return { fin: !!g?.classList.contains('final'), n: p.length, away, t, same: p[1] && p[0].getAttribute('stroke') === p[1].getAttribute('stroke') }; })""")
        assert odds and all((o["n"] == 1) if o["fin"] else (o["n"] == 2 and abs(o["away"] - o["t"][0]) <= 0.6 and sum(o["t"]) == 100 and not o["same"]) for o in odds), odds
        gap = pg.evaluate("(g => g.querySelector('.gd-dia svg').getBoundingClientRect().top - g.querySelector('.gd-tab').getBoundingClientRect().bottom)(document.querySelector('.game.conf-game'))")
        assert gap >= 0, f"the tab doesn't cover the diamond: {gap}"
        assert "(" in pg.locator(".conf-game .gd-rec").first.inner_text() and "." not in pg.locator(".gd-rec").first.inner_text()
        pg.goto(url + "#/schedule"); pg.click("[data-week='2']"); pg.wait_for_timeout(200)
        assert pg.locator(".game", has_text="Desert Invitational").count() >= 8; pg.screenshot(path=f"{OUT}/18-showcase-week.png")
        # Cards or the list: the same games in the same order, and the choice is kept.
        cards = pg.eval_on_selector_all(".games .game", "l => l.map(e => e.dataset.game)"); pg.click("[data-view=list]"); pg.wait_for_selector(".lb-row")
        assert pg.eval_on_selector_all(".lb-row", "l => l.map(e => e.dataset.game)") == cards and pg.locator(".games .game").count() == 0 and pg.locator("[data-view=list][aria-pressed=true]").count() == 1
        first = pg.locator(".lb-row.lb-up").first; gid = first.get_attribute("data-game"); first.locator("[data-simgame]").click(); pg.wait_for_timeout(500); row = pg.locator(f".lb-row[data-game='{gid}']")
        assert "Final" in row.inner_text() and int(row.locator(".lb-r").nth(0).inner_text()) == sum(int(x) for x in row.locator(".lb-i.lb-a").all_inner_texts() if x.strip().isdigit()), "innings add up to the runs"
        for w in (1400, 1120, 820, 390):
            pg.set_viewport_size({"width": w, "height": 900}); pg.wait_for_timeout(120); assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"list fits at {w}"
            assert w == 390 or pg.evaluate("[...document.querySelectorAll('.lb-name')].every(e => e.scrollWidth <= e.clientWidth + 1)"), f"names and records in full at {w}"
        pg.set_viewport_size({"width": int(os.environ.get("VW", "1400")), "height": 1000}); row.locator(".lb-tag").click(); pg.wait_for_selector("dialog[open] .bx"); pg.click("#bx-clear"); pg.wait_for_timeout(500)
        if pg.locator("dialog[open]").count(): pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
        pg.wait_for_timeout(600); pg.reload(); pg.wait_for_selector(".lb-row"); assert pg.locator(".lb-row").count() == len(cards), "still the list after a reload"; assert pg.locator(".lb-day").count() == pg.locator(".bp-stop").count() - 1
        pg.click("[data-view=cards]"); pg.wait_for_selector(".games .game")
        pg.locator(".bp-stop:not(.done)").nth(1).click(); pg.wait_for_timeout(150)
        # First pitch: on every card, earliest first, and it can be changed without a score.
        assert pg.locator(".game .ga-time").count() == pg.locator(".game.upcoming").count() > 0 and "times in your time zone" in pg.inner_text(".day-head")
        mins = pg.evaluate("[...document.querySelectorAll('.ga-time')].map(e => { const [, h, m, x] = e.textContent.match(/(\\d+):(\\d+) ([AP])M/); return (h % 12 + (x === 'P' ? 12 : 0)) * 60 + +m; })"); assert mins == sorted(mins), mins
        pg.locator(".game .ga-where").first.click(); pg.click("dialog[open] .ed-info summary"); pg.fill("#m-time", "23:45"); pg.press("#m-time", "Tab"); pg.wait_for_timeout(400); pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
        assert pg.locator(".ga-time").last.inner_text().startswith("11:45"), "a new time moves the game down the list"
        pg.click(".tstand summary"); pg.wait_for_timeout(100); assert "Neutral site: Desert Sun Softball Park, Palm Springs, Calif. · 16 teams, 5 games each" in pg.inner_text(".tstand"); pg.locator(".tstand").screenshot(path=f"{OUT}/18-showcase-table.png"); pg.click(".tstand summary")
        order_js = "[...document.querySelectorAll('.game[data-game]')].map(e => e.dataset.game).join(',')"
        before = pg.evaluate(order_js)
        pg.locator(".game:not(.placeholder)").nth(2).click(); pg.wait_for_selector("dialog[open]")
        pg.click("#m-sim"); pg.wait_for_timeout(100)
        pg.screenshot(path=f"{OUT}/03-editor.png")
        pg.click("#m-save"); pg.wait_for_timeout(200)
        assert pg.evaluate(order_js) == before, "saving a score keeps every game in its place"
        # Cards don't say "Non-conference"; the base for the next day waits for the last final.
        assert "Non-conference" not in pg.inner_text(".games")
        assert not pg.locator("[data-next]").count(), "no next-day base while games are left"
        # Typing: the next half inning is lit, and a tie after seven adds an eighth.
        pg.locator(".game.upcoming").first.click(); pg.wait_for_selector(".ed-modal #m-grid")
        title = pg.inner_text("#m-title"); assert " at " in title or " vs. " in title
        assert pg.locator(".ed-cell.next").count() == 1 and pg.locator("#m-save.waiting").count() == 1
        pg.focus("input[data-side='away'][data-inn='0']")
        for _ in range(14): pg.keyboard.type("1"); pg.keyboard.press("Tab")
        assert pg.evaluate("document.activeElement.dataset.inn") == "7" and pg.inner_text("#m-title") == title, "an eighth inning, same title"
        for v in ("0", "1"): pg.keyboard.type(v); pg.keyboard.press("Tab")
        assert not pg.locator("#m-save.waiting").count()
        pg.click(".ed-modal [data-x]"); pg.wait_for_timeout(100)
        # A finished card names the winning and losing pitchers where the ballpark was.
        done = pg.locator(".game.final").first
        assert done.locator(".gd-decs .dec").all_inner_texts() == ["W", "L"] and not done.locator(".ga-where").count()
        assert pg.locator(".game.upcoming .ga-where").count() and not pg.locator(".game.upcoming .gd-decs").count()
        # manual entry with extra inning
        pg.locator(".game:not(.placeholder)").nth(3).click(); pg.wait_for_selector("dialog[open]")
        pg.click("#m-addinn")
        vals = {"away": [0,1,0,0,2,0,0,1], "home": [0,0,2,0,0,1,0,0]}
        for side, arr in vals.items():
            for i, v in enumerate(arr):
                pg.fill(f"input[data-side={side}][data-inn='{i}']", str(v))
        pg.fill("#m-awayH", "7"); pg.fill("#m-homeH", "6"); pg.fill("#m-awayE", "1"); pg.fill("#m-homeE", "0")
        pg.click("#m-save"); pg.wait_for_timeout(200)
        assert not pg.locator("dialog[open]").count(), "manual save closed the editor"
        # manual entry with hits and errors left blank: estimated on save
        pg.locator(".game:not(.placeholder)").nth(4).click(); pg.wait_for_selector("dialog[open]")
        vals = {"away": [1,0,0,3,0,0,0], "home": [0,2,0,0,0,0,1]}
        for side, arr in vals.items():
            for i, v in enumerate(arr):
                pg.fill(f"input[data-side={side}][data-inn='{i}']", str(v))
        pg.click("#m-est"); pg.wait_for_timeout(100)
        est = [pg.input_value(f"#m-{k}") for k in ("awayH", "homeH")]
        assert all(v.isdigit() and int(v) > 0 for v in est), f"estimate button fills hits {est}"
        pg.fill("input[data-side=home][data-inn='6']", "3")  # changing runs clears the estimate
        assert pg.input_value("#m-awayH") == "", "changing runs clears estimated hits"
        pg.click("#m-save"); pg.wait_for_timeout(200)
        pg.locator(".game:not(.placeholder)").nth(4).click(); pg.wait_for_selector("dialog[open] .bx")
        # a played game opens as a box score; Edit score opens the editor
        box = pg.locator("dialog[open]").inner_text().lower()
        assert "edit score" in box and "scoring" in box and pg.locator("dialog[open] .bx-ls").count() == 1 and pg.locator("dialog[open] .bx-scoring li").count() >= 1 and pg.locator("dialog[open] .pteam").count() == 2, "box score view"
        pg.click("#bx-edit"); pg.wait_for_selector("#m-grid input")
        saved = [pg.input_value(f"#m-{k}") for k in ("awayH", "homeH", "awayE", "homeE")]
        print("estimated H/E on save:", saved)
        assert int(saved[0]) > 0 and int(saved[1]) > 0, "blank hits estimated on save"
        pg.click("dialog[open] [data-x]"); pg.wait_for_timeout(100)
        pg.click("#w-rest") if pg.locator("#w-rest").count() else None
        pg.on("dialog", lambda d: d.accept())
        pg.goto(url + "#/schedule"); pg.wait_for_selector(".bp")
        if pg.locator("#w-rest").count(): pg.click("#w-rest"); pg.wait_for_timeout(1500)
        pg.goto(url + "#/standings"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/04-standings.png", full_page=True)
        pg.goto(url + "#/rankings"); pg.wait_for_timeout(300)
        assert pg.locator(".wks-poll .wk").count() >= 13 and pg.locator(".wks-poll .wk.active").count() == 1, "poll weeks are diamonds"
        last = pg.locator(".wks-poll .wk.active").get_attribute("data-pw"); pg.click("[data-pw='3']"); assert "Week 3 poll" in pg.locator(".pb-top").inner_text(); pg.screenshot(path=f"{OUT}/05a-poll-weeks.png")
        pg.set_viewport_size({"width": 390, "height": 800}); pg.wait_for_timeout(200); assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), "poll weeks fit a phone"; pg.screenshot(path=f"{OUT}/05b-poll-weeks-phone.png")
        pg.set_viewport_size({"width": 1400, "height": 900}); pg.click(f"[data-pw='{last}']"); pg.wait_for_timeout(200)
        pg.click("tr[data-voter='v2']"); pg.wait_for_timeout(200)
        assert "Priya Raman's ballot" in pg.content()
        pg.screenshot(path=f"{OUT}/05-poll.png", full_page=True)
        assert pg.locator(".dropped").count() + pg.get_by_text("No teams dropped out").count() >= 1, "dropped-out list shown"
        assert pg.locator(".pb-row").count() >= 15 and pg.locator(".pb-row .pb-bar").count() >= 15, "the poll as a board with points bars"
        pg.click("#p-edit"); pg.wait_for_selector(".poll-table"); pg.click("#p-cancel"); pg.wait_for_selector(".pb-row")
        pg.click("[data-tab=rpi]"); pg.wait_for_timeout(200)
        pg.screenshot(path=f"{OUT}/06-rpi.png")
        pg.click("[data-tab=sos]"); pg.wait_for_timeout(200)
        assert "Strength of schedule is the NPI" in pg.content(), "new dynasties use the NPI"
        pg.screenshot(path=f"{OUT}/06b-sos.png")
        pg.click("[data-tab=bracket]"); pg.wait_for_timeout(300)
        assert pg.locator(".bo-reg").count() == 4 and "Last four in" in pg.content(), "bracketology shows four projected regionals"
        pg.screenshot(path=f"{OUT}/06c-bracketology.png", full_page=True)
        pg.click("[data-tab=poll]"); pg.wait_for_timeout(200)
        pg.goto(url + "#/postseason"); pg.wait_for_timeout(300)
        assert pg.locator(".ps-stage.now", has_text="Conference tournaments").count() == 1, "overview tracker marks conference tournaments as under way"
        pg.click("[data-pt=conf]"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/07-conf-tourneys.png", full_page=True)
        # change a tournament host
        sel = pg.locator("select[data-host='MAC']")
        opts = sel.locator("option").all_inner_texts(); cur = sel.input_value()
        new_host = next(o for o in opts if o != cur)
        sel.select_option(new_host); pg.wait_for_timeout(300)
        assert pg.locator(".card", has_text="MAC Tournament").first.locator(".ev-host b").inner_text() == new_host, "host changed"
        pg.click("#ct-sim"); pg.wait_for_timeout(800)
        pg.goto(url + "#/postseason"); pg.click("[data-pt=conf]"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/07b-conf-brackets.png", full_page=True)
        pg.goto(url + "#/postseason"); pg.click("[data-pt=field]"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/08a-field-pick.png", full_page=True)
        names = lambda sel: pg.evaluate("q => [...document.querySelectorAll(q)].map(x => x.dataset.t)", sel)
        heads = pg.locator(".seed-table thead").inner_text().split()
        assert heads[:9] == ["Seed", "Team", "Rec", "NPI", "Q1", "Q2", "Q3", "Q4", "SOS"], f"seed table columns {heads}"
        # The comparison is on the page: last team in against first team out.
        assert pg.locator(".cp-panel .cp-card").count() == 2 and pg.locator("dialog[open]").count() == 0
        def drag(src, dst, frac, check=True):
            pg.locator(f'tr[data-t="{src}"]').scroll_into_view_if_needed(); pg.wait_for_timeout(80)
            pg.evaluate("t => { const a = document.querySelector('.seed-list').getBoundingClientRect(); scrollBy(0, a.top + a.height / 2 - innerHeight / 2) }", src); pg.wait_for_timeout(80)
            a = pg.locator(f'tr[data-t="{src}"] .seed-n').bounding_box(); b = pg.locator(dst).bounding_box()
            pg.mouse.move(a["x"] + 8, a["y"] + a["height"] / 2); pg.mouse.down(); pg.mouse.move(a["x"] + 12, b["y"] + b["height"] * frac, steps=8); pg.wait_for_timeout(60)
            if check: assert pg.locator("tr.dragging").count() == 1 and pg.locator(".drop-before, .drop-after").count() == 1, "drag shows where the team lands"
            ghost = pg.locator(".drag-ghost").inner_text(); pg.mouse.up(); pg.wait_for_timeout(300); return ghost
        pg.set_viewport_size({"width": 1400, "height": 1400})
        order0, bub0 = names(".seed-row"), names(".bub-row")
        assert len(order0) == 16 and len(bub0) >= 3
        # A bubble team dragged to a seed takes it, and someone drops out
        ghost = drag(bub0[1], ".seed-row >> nth=5", 0.2); order1 = names(".seed-row")
        assert "No. 6 seed" in ghost and order1[5] == bub0[1] and len(order1) == 16, f"dragged in {ghost} {order1}"
        assert len(set(order0) - set(order1)) == 1, "one team drops out"
        # Dragged below the line, he's out again
        assert "out" in drag(bub0[1], ".bub-row >> nth=2", 0.8); order2 = names(".seed-row")
        assert bub0[1] not in order2 and len(order2) == 16, "dragged out"
        # An automatic bid can't leave
        auto = pg.evaluate("[...document.querySelectorAll('.seed-row')].find(r => r.querySelector('.badge.auto')).dataset.t")
        assert "automatic bid" in drag(auto, ".bub-row >> nth=2", 0.8) and names(".seed-row") == order2, "automatic bids stay"
        pg.click("#f-undo"); pg.wait_for_timeout(200); pg.click("#f-undo"); pg.wait_for_timeout(200)
        assert names(".seed-row") == order0 and pg.locator("#f-undo").is_disabled(), "undo"
        drag(order0[0], ".seed-row >> nth=2", 0.8); order1 = names(".seed-row")
        assert order1[:3] == [order0[1], order0[2], order0[0]] and order1[3:] == order0[3:], f"drag moved seed 1 to seed 3 {order1[:4]}"
        assert pg.locator(".cp-held").count() == 0, "a drag is not a click"
        # Keyboard: arrow up on the handle moves it back up one spot and keeps focus
        pg.locator("[data-drag='2']").focus(); pg.keyboard.press("ArrowUp"); pg.wait_for_timeout(300); order2 = names(".seed-row")
        assert order2[1] == order0[0] and order2[2] == order0[2], "arrow key moves a seed"
        assert pg.evaluate("document.activeElement.dataset.drag") == "1", "focus follows the moved team"
        pg.locator(".bub-row [data-move]").first.click(); pg.wait_for_timeout(200); assert bub0[0] in names(".seed-row"), "Put in"
        # Comparing: point, click to hold, add up to four, remove
        cards = lambda: pg.evaluate("[...document.querySelectorAll('.cp-panel .cp-card header a')].map(a => a.textContent)")
        now = names(".seed-row"); pg.locator(".seed-row .sel-name").nth(6).hover(); pg.wait_for_timeout(100); assert cards() == [now[6], now[7]], f"hover {cards()}"
        pg.locator(".seed-row .seed-n").nth(6).click(); pg.locator(".seed-row .sel-name").nth(9).hover(); pg.wait_for_timeout(100); assert cards() == [now[6], now[9]], "held against the one he points at"
        pg.locator("[data-cadd]").click(); pg.locator("[data-cadd]").click(); assert len(cards()) == 4 and pg.locator("[data-cadd]").count() == 0, "up to four"
        pg.locator(".seed-row .sel-name").nth(1).hover(); assert len(cards()) == 4, "held teams stay put"
        pg.screenshot(path=f"{OUT}/08c-compare4.png")
        pg.locator("[data-cdrop]").first.click(); assert len(cards()) == 3
        pg.locator(".cp-panel .cp-game").first.click(); pg.wait_for_selector("dialog.bx-modal[open]"); pg.click("dialog [data-x]"); pg.wait_for_timeout(200)
        pg.click("[data-cclear]"); assert len(cards()) == 2
        rows = names(".seed-row"); assert cards()[1] == names(".bub-row")[0], "back to last in against first out"
        pg.set_viewport_size({"width": 1400, "height": 1000}); pg.evaluate("scrollTo(0,0)")
        pg.screenshot(path=f"{OUT}/08a-field-top.png")
        pg.screenshot(path=f"{OUT}/08-field.png", full_page=True)
        assert pg.locator(".reg-preview .reg-prev").count() == 4, "regional preview shows every regional"
        for w in (1400, 1280, 1120):
            pg.set_viewport_size({"width": w, "height": 900}); pg.wait_for_timeout(150)
            assert pg.evaluate("(() => { const e = document.querySelector('.sel-list .table-wrap'); return e.scrollWidth <= e.clientWidth + 1 })()"), f"the whole list shows at {w}"
        pg.evaluate("scrollTo(0, 0)"); pg.screenshot(path=f"{OUT}/08-field-1120.png")
        for w in (1024, 390):
            pg.set_viewport_size({"width": w, "height": 900}); pg.wait_for_timeout(150)
            assert pg.evaluate("(() => { const e = document.querySelector('.sel-list .table-wrap'); return e.scrollWidth <= e.clientWidth + 1 })()"), f"the whole list shows at {w}"
            pg.screenshot(path=f"{OUT}/08-field-{w}.png", full_page=True)
            assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"no sideways page scroll at {w}"
            pg.locator(".seed-row [data-cmp]").nth(4).click(); pg.wait_for_selector("dialog.cp-modal[open]"); assert pg.locator("dialog .cp-card").count() == 2, "opens in a pop-up on a small screen"
            pg.locator("dialog [data-cadd]").click(); pg.screenshot(path=f"{OUT}/08-compare-{w}.png"); pg.locator("dialog [data-x]").click(); pg.wait_for_timeout(100)
        pg.set_viewport_size({"width": 1400, "height": 1000})
        pg.click("#f-lock"); pg.wait_for_timeout(500)
        pg.screenshot(path=f"{OUT}/09-regionals.png", full_page=True)
        pg.click("#ps-all"); pg.wait_for_timeout(1500)
        pg.goto(url + "#/postseason"); pg.click("[data-pt=mcws]"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/10-mcws.png", full_page=True)
        assert "Firestone Stadium" in pg.content() and "Akron, Ohio" in pg.content(), "MCSWS venue"
        assert pg.locator(".venue-bar .ws-logo").count() == 1, "the World Series logo"
        champ = pg.locator(".banner .big").first.text_content()
        print("champion:", champ)
        pg.click("[data-pt=overview]"); pg.wait_for_timeout(300)
        assert pg.locator(".banner").count() == 0 and champ in pg.locator(".ps-champ h2").inner_text(), "overview champion banner"
        assert pg.locator(".ps-tile").count() >= 4 + 1, "overview tiles for regionals and the MCSWS"
        pg.screenshot(path=f"{OUT}/10b-overview.png", full_page=True)
        pg.click("[data-pt=bracket]"); pg.wait_for_timeout(300)
        assert pg.locator(".nb.nb-4").count() == 1 and pg.locator(".nb-pod").count() == 5, "4-team bracket: four regionals and the MCSWS"
        seeds = pg.evaluate("[...document.querySelectorAll('.nb-seed')].map(e => e.textContent.trim()).filter(Boolean).map(Number)")
        assert set(seeds) == {1, 2, 3, 4}, f"only the four hosts show a seed {seeds}"
        pg.locator("[data-pod]").first.click(); pg.wait_for_timeout(200)
        assert pg.locator("dialog.bk-modal[open] .bk-node .bgame").count() >= 4, "a regional opens its bracket in a pop-up"
        assert pg.locator("dialog .ev-host .logo, dialog .ev-host .tbadge").count() >= 1, "the host's logo is by his name"
        pg.screenshot(path=f"{OUT}/10d-popup.png")
        # A game opened from the pop-up comes back to it when it closes.
        pg.locator("dialog.bk-modal .bgame.final").first.click(); pg.wait_for_selector("dialog.bx-modal"); pg.click("dialog [data-x]"); pg.wait_for_selector("dialog.bk-modal[open]")
        pg.locator("dialog [data-x]").first.click(); pg.wait_for_timeout(200); assert not pg.locator("dialog[open]").count(), "the pop-up closes"
        assert pg.locator(".nb-run").count() >= 16 and pg.locator(".nb-r.win").count() == 5 and pg.locator(".nb-lines .lit").count() == 4, "winners in color, with a line to the MCSWS"
        pg.screenshot(path=f"{OUT}/10c-bracket.png", full_page=True)
        # The commissioner gives Player of the Year to someone else, and it survives a reload.
        pg.goto(url + "#/awards"); pg.wait_for_selector("[data-awc]"); assert pg.locator("[data-awc]").count() == 5
        name0 = pg.locator(".aw-name").first.inner_text(); pg.click("[data-awc=player]"); pg.wait_for_selector("dialog[open] .awp-row")
        assert name0 in pg.locator(".awp-row.on").inner_text() and pg.locator("#awp-back").count() == 0; pg.wait_for_timeout(150); pg.screenshot(path=f"{OUT}/12-pick.png")
        name1 = pg.locator(".awp-row b").nth(3).inner_text(); pg.fill("#awp-q", name1.split()[-1].lower()); pg.locator(".awp-row", has_text=name1).first.click(); pg.wait_for_timeout(700)
        assert pg.locator("dialog[open]").count() == 0 and pg.locator(".aw-name").first.inner_text() == name1 and "Commissioner's pick" in pg.locator(".aw-title").first.inner_text()
        pg.screenshot(path=f"{OUT}/12-awards.png", full_page=True)
        pg.reload(); pg.wait_for_selector("[data-awc]"); assert pg.locator(".aw-name").first.inner_text() == name1, "saved"
        pg.set_viewport_size({"width": 390, "height": 850}); pg.click("[data-awc=player]"); pg.wait_for_timeout(200); pg.screenshot(path=f"{OUT}/12-pick-390.png")
        assert pg.evaluate("(d => d.scrollWidth <= d.clientWidth + 1)(document.querySelector('dialog'))") and pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
        pg.click("#awp-back"); pg.wait_for_timeout(300); assert pg.locator(".aw-name").first.inner_text() == name0, "back to the original pick"
        pg.set_viewport_size({"width": 1400, "height": 1000})
        # Coach of the Year: on the page, changeable, and on the coach's own page.
        assert "National Coach of the Year" in pg.inner_text(".aw-grid"); coy0 = pg.locator(".aw-grid .aw-name").nth(3).inner_text()
        pg.click("[data-awc=coach]"); pg.wait_for_selector("dialog[open] .awp-row"); pg.screenshot(path=f"{OUT}/19-coy-pick.png"); coy1 = pg.locator(".awp-row b").nth(2).inner_text(); pg.locator(".awp-row").nth(2).click(); pg.wait_for_timeout(300)
        assert pg.locator(".aw-grid .aw-name").nth(3).inner_text() == coy1 != coy0; pg.locator(".aw-grid .aw-card").nth(3).click(); pg.wait_for_selector(".team-hero"); assert coy1 in pg.inner_text(".team-hero") and pg.locator(".hero-trophies svg").count() >= 1; pg.screenshot(path=f"{OUT}/19-coach.png")
        pg.goto(url + "#/awards"); pg.click("[data-awc=coach]"); pg.click("#awp-back"); pg.wait_for_timeout(200); assert pg.locator(".aw-grid .aw-name").nth(3).inner_text() == coy0
        # Search, from anywhere: keyboard, mixed words, and each kind of result.
        def look(q):
            if pg.locator("#search[open]").count() == 0: pg.keyboard.press("/"); pg.wait_for_selector("#search[open]")
            pg.fill("#sr-q", q); return pg.locator(".sr-row b").all_inner_texts()
        assert look("okla")[0] == "Oklahoma" and look("big ten")[0] == "Big Ten"; look("oklahoma"); pg.screenshot(path=f"{OUT}/20-search.png")
        assert coy0 in look(coy0.split()[-1].lower())
        who = pg.evaluate("(async () => { const m = await import('./js/store.js'); const s = (await m.loadLeague()).seasons[2016]; const p = s.rosters.Texas.players[3]; return [p.name, p.id]; })()")
        assert look(who[0].split()[-1] + " texas")[0] == who[0]; pg.keyboard.press("Enter"); pg.wait_for_selector(".team-hero"); assert pg.url.endswith("#/player/" + who[1]) and who[0] in pg.inner_text(".team-hero") and pg.locator("#search[open]").count() == 0
        look("zzqx"); assert "Nothing found" in pg.inner_text("#sr-list"); pg.keyboard.press("Escape"); pg.wait_for_timeout(50); assert pg.locator("#search[open]").count() == 0, "one Esc closes it"
        # Left/right splits: on his page and on Stats.
        pa = lambda: int(pg.locator(".stat-table").first.evaluate("t => t.querySelector('tr.tot').cells[3 + [...t.querySelectorAll('thead th')].slice(3).findIndex(x => x.textContent === 'AB')].textContent"))
        ab = pa(); pg.click("[data-plsplit=bat][data-h=R]"); assert "Against right-handed pitchers" in pg.inner_text("#app"); rt = pa(); pg.screenshot(path=f"{OUT}/21-splits.png"); pg.click("[data-plsplit=bat][data-h=L]"); assert rt + pa() == ab > 0, "both sides add up"
        assert pg.evaluate("document.activeElement.dataset.h") == "L"; pg.click("[data-plsplit=bat][data-h='']"); assert pa() == ab
        pg.goto(url + "#/team/Texas"); pg.wait_for_selector(".team-hero"); pg.click("[data-ttab=stats]"); pg.click("[data-tmsplit=pit][data-h=L]"); pg.wait_for_timeout(100); assert pg.locator("#ros-pit tbody tr").count() > 2; pg.screenshot(path=f"{OUT}/21-team-splits.png"); pg.click("[data-tmsplit=pit][data-h='']")
        pg.goto(url + "#/stats"); pg.click("[data-stab=batting]"); pg.click("[data-stsplit][data-h=L]"); pg.wait_for_timeout(150); n = pg.locator("#st-table tbody tr").count(); assert n > 20; pg.screenshot(path=f"{OUT}/21-split-stats.png")
        pg.click("[data-stab=teampit]"); assert pg.locator("#st-table tbody tr").count() == 46; pg.click("[data-stab=pitching]"); assert pg.locator("#st-table th.sorted").inner_text().startswith("OPS") and pg.locator("#st-table tbody tr").count() > 10; pg.click("[data-stsplit][data-h='']"); pg.click("[data-stab=leaders]")
        # Standings: three conferences to a row on a laptop, and nothing cut off.
        pg.goto(url + "#/standings"); pg.wait_for_selector(".st-grid")
        for w, k in ((1400, 3), (1280, 3), (1000, 2), (390, 1)):
            pg.set_viewport_size({"width": w, "height": 1000}); pg.wait_for_timeout(120)
            assert pg.evaluate("getComputedStyle(document.querySelector('.st-grid')).gridTemplateColumns.split(' ').length") == k, f"{k} to a row at {w}"
            assert pg.evaluate("Math.max(...[...document.querySelectorAll('.st-grid .table-wrap')].map(e => e.scrollWidth - e.clientWidth))") <= 1, f"standings fit at {w}"
            assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), w
            pg.screenshot(path=f"{OUT}/22-standings-{w}.png")
        pg.set_viewport_size({"width": 390, "height": 800}); pg.click("#search-btn"); pg.fill("#sr-q", "michigan"); pg.wait_for_timeout(100); pg.screenshot(path=f"{OUT}/20-search-390.png"); pg.keyboard.press("Escape")
        pg.set_viewport_size({"width": 1400, "height": 1000})
        pg.goto(url + "#/team/" + champ); pg.wait_for_timeout(400)
        pg.screenshot(path=f"{OUT}/11-team.png", full_page=True)
        pg.click("[data-ttab=history]"); pg.wait_for_timeout(250)
        assert "Ranking history" in pg.content() and "Dynasty record" in pg.content() and "Polls at #1" in pg.content(), "team history tab"
        pg.screenshot(path=f"{OUT}/11b-team-history.png", full_page=True)
        pg.click("[data-ttab=h2h]"); pg.wait_for_timeout(250)
        assert pg.locator(".h2h-table tbody tr").count() > 3, "head-to-head rows"
        pg.click(".h2h-table th[data-sort='w']"); pg.wait_for_timeout(200)
        ws = pg.evaluate("[...document.querySelectorAll('.h2h-table tbody tr')].map(r => +r.children[3].textContent)")
        assert ws == sorted(ws, reverse=True), "H2H sorted by wins"
        pg.click("[data-h2hf=post]"); pg.wait_for_timeout(200)
        pg.screenshot(path=f"{OUT}/11c-team-h2h.png", full_page=True)
        pg.click("[data-h2hf=all]"); pg.click("[data-ttab=season]"); pg.wait_for_timeout(200)
        pg.goto(url + "#/teams"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/12-teams.png")
        pg.click("th[data-sort='pit']"); pg.wait_for_timeout(200)
        pits = pg.evaluate("[...document.querySelectorAll('input[data-rate=pit]')].map(i => +i.value)")
        assert pits == sorted(pits, reverse=True), "teams sorted by PIT"
        pg.click("th[data-sort='pit']"); pg.wait_for_timeout(200)
        pits = pg.evaluate("[...document.querySelectorAll('input[data-rate=pit]')].map(i => +i.value)")
        assert pits == sorted(pits), "second click flips the order"
        pg.click("#t-add"); pg.fill("#f-school", "Oregon State"); pg.fill("#f-mascot", "Beavers"); pg.click("#f-save"); pg.wait_for_timeout(300)
        assert "Oregon State" in pg.content()
        pg.goto(url + "#/conferences"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/13-conferences.png")
        pg.goto(url + "#/conference/Horizon"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/14-conference.png", full_page=True)
        # NCAA tournament editor: 16 two-team regionals, super regionals, 8-team MCSWS for next season
        pg.goto(url + "#/settings"); pg.wait_for_selector("#n-ws")
        # Neutral-site tournaments can be changed, added and removed.
        assert pg.locator("[data-mid]:checked").count() == 5; pg.uncheck("[data-mid=split]"); pg.wait_for_timeout(150); pg.uncheck("[data-mid=dh-tue]"); pg.wait_for_timeout(500); pg.locator(".mid-kinds").scroll_into_view_if_needed(); pg.screenshot(path=f"{OUT}/18-midweek.png")
        pg.reload(); pg.wait_for_selector(".mid-kinds"); assert pg.locator("[data-mid]:checked").evaluate_all("l => l.map(x => x.dataset.mid)") == ["dh-wed", "one-tue", "one-wed"], "midweek choices are saved"
        for k in ("split", "dh-tue"): pg.check(f"[data-mid={k}]"); pg.wait_for_timeout(150)
        assert pg.locator(".show-set").count() == 3; pg.locator("#showcases").scroll_into_view_if_needed(); pg.screenshot(path=f"{OUT}/18-showcases.png")
        pg.fill("[data-sc='0'][data-k='name']", "Sunshine Cup"); pg.press("[data-sc='0'][data-k='name']", "Tab"); pg.wait_for_timeout(200); pg.select_option("[data-sc='0'][data-k='games']", "6"); pg.wait_for_timeout(200)
        pg.click("#sc-add"); pg.wait_for_timeout(200); assert pg.locator(".show-set").count() == 4; pg.locator("[data-scdel]").nth(1).click(); pg.wait_for_timeout(500)
        pg.reload(); pg.wait_for_selector(".show-set"); assert pg.locator("[data-k='name']").evaluate_all("l => l.map(x => x.value)") == ["Sunshine Cup", "Alamo City Showdown", "Neutral Site Classic 4"] and pg.input_value("[data-sc='0'][data-k='games']") == "6"
        pg.click("#sc-reset"); pg.wait_for_timeout(300); assert pg.input_value("[data-sc='0'][data-k='name']") == "Gulf Coast Classic" and pg.locator("#sc-reset").count() == 0
        pg.select_option("#n-ws", "8"); pg.wait_for_timeout(150)
        pg.select_option("#n-reg", "16"); pg.wait_for_timeout(150)
        pg.select_option("#n-per", "2"); pg.wait_for_timeout(150)
        pg.select_option("#n-pi", "4"); pg.wait_for_timeout(150)
        assert "36 qualifiers" in pg.content() and "4 play-in games" in pg.content()
        pg.screenshot(path=f"{OUT}/14b-ncaa-editor.png", full_page=True)
        pg.click("#n-save"); pg.wait_for_timeout(300)
        # Offseason: new conference, move teams, add a team, start the season
        pg.goto(url + "#/offseason"); pg.wait_for_selector(".off-path")
        assert pg.locator(".off-path li").count() == 5 and pg.locator(".off-path button:disabled").count() == 4 and pg.locator("#o-start").count() == 0, "five steps, only the first open"
        pg.screenshot(path=f"{OUT}/15t-offseason-teams.png", full_page=True)
        pg.click("#o-conf"); pg.fill("#cf-name", "Summit")
        # Colors are hex codes: typed with or without the #, or picked.
        hexes = lambda i: pg.evaluate("i => { const t = document.getElementById(i); return [t.value, t.closest('.hexf').querySelector('[type=color]').value] }", i)
        pg.fill("#cf-color", "banana"); pg.click("#cf-save"); pg.wait_for_timeout(150)
        assert pg.locator("dialog[open]").count() == 1 and pg.locator("#cf-color[aria-invalid]").count() == 1 and "hex code" in pg.locator("#toast").inner_text(), "a bad code isn't saved"
        pg.fill("#cf-color", " c8102e "); pg.press("#cf-color", "Tab"); assert hexes("cf-color") == ["#C8102E", "#c8102e"], hexes("cf-color")
        pg.screenshot(path=f"{OUT}/17-hex-conf.png")
        pg.click("#cf-save"); pg.wait_for_timeout(300)
        for t in ["Saint Louis", "UMKC", "North Dakota State"]:
            pg.select_option(f"select[data-dconf='{t}']", "Summit"); pg.wait_for_timeout(150)
        pg.click("button[data-addto='Summit']"); pg.fill("#f-school", "Omaha"); pg.fill("#f-coach", "Pat Casey"); pg.fill("#f-color", "#d40")
        pg.locator(".hexf input[type=color]").nth(1).fill("#123abc"); assert hexes("f-color")[1] == "#dd4400" and hexes("f-alt")[0] == "#123ABC", "the box and the swatch follow each other"
        pg.screenshot(path=f"{OUT}/17-hex-team.png"); pg.click("#f-save"); pg.wait_for_timeout(300)
        # Step 2, the coaching carousel
        pg.locator("[data-onext]").first.click(); pg.wait_for_selector(".hotseat")
        assert pg.locator(".hotseat h2", has_text="Hot seat").count() == 1, "hot seat panel"
        assert pg.locator(".hotseat [data-fire]").count() == pg.locator(".hotseat [data-keep]").count(), "every suggestion has Fire and Keep"
        pg.screenshot(path=f"{OUT}/15-offseason.png", full_page=True)
        pg.click("[data-otab='coaches']")
        # Oklahoma hires Green Bay's coach, Green Bay hires someone new
        # Staffs: rename one assistant, replace the other, promote a third to head coach.
        assert pg.locator(".off-table .sk-line").count() >= 40; pg.click("[data-staff='Michigan']"); pg.wait_for_selector("dialog[open] .aide-edit")
        pg.fill("[data-an=p]", "Casey Typed"); pg.click("[data-as=p]"); pg.wait_for_timeout(300); assert "Casey Typed" in pg.locator(".off-table tr", has_text="Michigan").first.inner_text()
        pg.locator("dialog[open] .aide-edit").nth(1).locator("summary").click(); fresh = pg.locator("dialog[open] .aide-edit").nth(1).locator(".cand b").first.inner_text(); pg.locator("dialog[open] .aide-edit").nth(1).locator("[data-ah]").first.click(); pg.wait_for_timeout(300)
        assert fresh in pg.locator(".off-table tr", has_text="Michigan").first.inner_text(); pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
        pg.click("button[data-hire='Kent State']"); pg.click("dialog[open] summary:has-text('Every assistant')"); pg.locator("dialog[open] details .cand", has_text="Casey Typed").locator("[data-aide]").click(); pg.wait_for_timeout(400)
        assert "Casey Typed" in pg.locator(".off-table tr", has_text="Kent State").first.locator(".coach-cell").inner_text() and "Casey Typed" not in pg.locator(".off-table tr", has_text="Michigan").first.inner_text(), "his old school replaced him"
        pg.click("button[data-hire='Oklahoma']"); pg.wait_for_selector("dialog[open] .short-list .cand")
        assert pg.locator("dialog[open] .short-list .cand").count() >= 4, "a shortlist of candidates"
        assert pg.locator("dialog[open] .short-list .badge", has_text="Unnamed").count() >= 1, "unnamed candidates on the shortlist"
        pg.screenshot(path=f"{OUT}/15a-shortlist.png")
        assert pg.locator("dialog[open] .short-list [data-short]", has_text="Promote").count() <= 1; pg.click("dialog[open] summary:has-text('Every head coach')")
        pg.locator("dialog[open] .cand", has_text="Roman Foore").locator("[data-pick]").click(); pg.wait_for_timeout(300)
        pg.click("[data-otab='jobs']"); pg.wait_for_selector(".carousel")
        assert pg.locator(".job", has_text="Green Bay").count() == 1, "Green Bay job is open"
        assert "leaves Green Bay for" in pg.locator(".moves").inner_text(), "move logged"
        pg.locator(".job", has_text="Green Bay").locator("[data-hire]").click(); pg.wait_for_selector("#hm-new")
        pg.click("#hm-new"); pg.wait_for_selector("#cn-name")
        pg.fill("#cn-name", "Sam Newman"); pg.click("#cn-save"); pg.wait_for_timeout(300)
        # An unnamed shortlist candidate: fire Iowa's coach, hire "<school> assistant", name him on hire
        pg.click("[data-otab='coaches']"); pg.locator(".off-table tr", has_text="Iowa").first.locator("[data-fire]").click(); pg.wait_for_timeout(300)
        pg.click("[data-otab='jobs']")
        pg.locator(".job", has_text="Iowa").locator("[data-hire]").click(); pg.wait_for_selector("dialog[open] .short-list")
        unnamed = pg.locator("dialog[open] .short-list .cand", has=pg.locator(".badge", has_text="Unnamed")).first
        label = unnamed.locator("b").first.inner_text()
        unnamed.locator("[data-short]").click(); pg.wait_for_selector("#cn-name")
        pg.fill("#cn-name", "Alex Pedigree"); pg.click("#cn-save"); pg.wait_for_timeout(400)
        pg.click("[data-otab='coaches']")
        assert pg.locator(".off-table tr", has_text="Iowa").first.locator(".coach-cell", has_text="Alex Pedigree").count() == 1, f"hired {label} as Alex Pedigree"
        assert pg.locator(".chg").count() == 0, "no new ratings before anyone signs"
        FIT = "Math.max(...[...document.querySelectorAll('.off-conf .table-wrap')].map(w => w.scrollWidth - w.clientWidth))"
        assert pg.evaluate(FIT) <= 1, "offseason tables fit without sideways scrolling"
        # Signing Day: named recruits, class rankings, sending a recruit elsewhere
        pg.locator("[data-onext]").first.click(); pg.wait_for_selector("select[data-sign]"); pg.screenshot(path=f"{OUT}/15c-recruiting.png")
        assert "still looking" in pg.inner_text(".recruit-cols") and pg.locator(".rec-table", has_text="Class").locator("[data-cls='Omaha']").count() == 1, "the new team has a class"
        # Redshirts, with the limit held for the commissioner too
        pg.click(".rs-card summary"); assert pg.locator("[data-rs]").count() > 8; pg.screenshot(path=f"{OUT}/23-redshirts.png")
        sch = pg.locator("[data-rs]").first.get_attribute("data-school"); pg.select_option("#ot-team", sch); pg.wait_for_timeout(200); ids = [x.get_attribute("data-rs") for x in pg.locator("[data-rs]").all()]
        for i in ids[:2]: pg.select_option(f"[data-rs='{i}']", "1"); pg.wait_for_timeout(400)
        assert pg.locator(".rs-card tr", has_text="Redshirts").count() == min(2, len(ids)) and pg.locator(".rs-card[open]").count() == 1
        if len(ids) > 2: pg.select_option(f"[data-rs='{ids[2]}']", "1"); pg.wait_for_timeout(200); assert "the most a school can have" in pg.inner_text("#toast") and pg.input_value(f"[data-rs='{ids[2]}']") == ""
        for i in ids[:2]: pg.select_option(f"[data-rs='{i}']", ""); pg.wait_for_timeout(300)
        pg.select_option("#ot-team", ""); pg.wait_for_timeout(200); pg.click(".rs-card summary")
        rid = pg.locator("select[data-sign]").first.get_attribute("data-sign")
        pg.select_option(f"select[data-sign='{rid}']", "Omaha"); pg.wait_for_timeout(700)
        assert "Omaha" in pg.locator("tr", has=pg.locator(f"select[data-sign='{rid}']")).locator("td").nth(5).inner_text(), "sent a recruit to Omaha"
        pg.locator(f"[data-pcard='{rid}']").click(); pg.wait_for_selector("dialog[open] .sc-rate"); pg.screenshot(path=f"{OUT}/15g-recruit.png"); pg.click("dialog [data-x]")
        # The portal: real players, and the commissioner's overrides
        pg.locator("[data-onext]").last.click(); assert pg.locator(".late-list").count() == 1; pg.wait_for_selector("select[data-portal]"); pg.screenshot(path=f"{OUT}/15e-portal.png", full_page=True)
        pid = pg.locator("select[data-portal]").first.get_attribute("data-portal")
        pg.select_option(f"select[data-portal='{pid}']", index=1); pg.wait_for_timeout(700)
        assert "Stays (your call)" in pg.locator("tr", has=pg.locator(f"select[data-portal='{pid}']")).inner_text(), "keep a player home"
        pg.select_option("#mv-from", "Texas"); who = pg.locator("#mv-player option").first.inner_text().split(" (")[0]
        pg.select_option("#mv-to", "Iowa"); pg.click("#mv-go"); pg.wait_for_timeout(700)
        pg.select_option("#ot-team", "Iowa"); pg.wait_for_timeout(300)
        assert "Iowa" in pg.locator(".rec-table tr", has_text=who).inner_text() and "Your call" in pg.locator(".rec-table tr", has_text=who).inner_text(), "moved a player"
        # The last step: the schedule, then teams with ratings from their rosters
        pg.locator("[data-onext]").first.click(); pg.wait_for_selector(".sp-week"); assert pg.locator("#o-start").count() == 1
        pg.select_option("#sp-team", "Omaha"); pg.wait_for_timeout(200); was = pg.inner_text(".sp-list"); pg.screenshot(path=f"{OUT}/15h-schedule.png", full_page=True)
        pg.click("#sp-shuffle"); pg.wait_for_timeout(400); assert pg.inner_text(".sp-list") != was, "shuffled"; preview = pg.inner_text(".sp-week:first-child")
        pg.click("[data-otab='teams']"); assert pg.locator(".off-table input").count() == 0 and pg.locator(".chg").count() >= 40, "ratings come from the roster"
        assert pg.evaluate(FIT) <= 1, "tables fit"; pg.click("[data-roster='Texas Tech']"); pg.wait_for_selector(".roster-modal")
        assert pg.locator(".roster-modal tbody tr").count() >= 25; pg.screenshot(path=f"{OUT}/15d-roster.png"); pg.click("dialog [data-x]")
        pg.click("[data-otab='develop']"); pg.wait_for_selector(".recruit-grid"); pg.screenshot(path=f"{OUT}/15f-develop.png")
        for w in (390, 768, 1400):
            pg.set_viewport_size({"width": w, "height": 900})
            for st, tab in ((1, ""), (2, "jobs"), (2, "coaches"), (3, ""), (4, ""), (5, "schedule"), (5, "teams"), (5, "develop")):
                pg.click(f".off-path [data-ostep='{st}']")
                if tab: pg.click(f"[data-otab='{tab}']")
                pg.wait_for_timeout(60); pg.screenshot(path=f"{OUT}/15s-{w}-{st}{tab}.png")
                assert pg.evaluate("document.documentElement.scrollWidth - innerWidth") <= 1, f"{st} {tab} at {w}: no sideways page scroll"
        pg.set_viewport_size({"width": int(os.environ.get("VW", "1400")), "height": 1000}); pg.click(".off-path [data-ostep='5']"); pg.click("[data-otab='teams']")
        pg.screenshot(path=f"{OUT}/15b-offseason-realigned.png", full_page=True)
        pg.click("#o-start"); pg.wait_for_timeout(800)
        pg.goto(url + "#/standings"); pg.wait_for_timeout(300)
        assert "Summit" in pg.content() and "Omaha" in pg.content()
        pg.goto(url + "#/team/Oklahoma"); pg.wait_for_timeout(300)
        assert "Roman Foore" in pg.content()
        assert pg.locator(".team-pipeline").count() == 0; pg.click("[data-ttab='roster']")
        assert pg.locator("th", has_text="Prev. school").count() == 2, "previous school column"
        assert pg.locator("th", has_text="vs. L").count() == 2 and pg.locator("th", has_text="vs. R").count() == 2, "ratings against each hand"
        assert pg.locator(".team-pipeline h2", has_text="Offseason moves").count() == 1, "offseason moves card"
        assert "Signing class" in pg.locator(".team-pipeline").inner_text()
        pg.screenshot(path=f"{OUT}/16c-team-2017.png", full_page=True)
        # A transfer's old school is on his new team's roster.
        mv = pg.evaluate("(async () => { const m = await import('./js/store.js'); const s = (await m.loadLeague()).seasons[2017]; const n = {}; for (const [k, r] of Object.entries(s.rosters)) n[k] = r.players.filter(p => p.from); const k = Object.keys(n).sort((a, b) => n[b].length - n[a].length)[0]; return [k, n[k].length, n[k][0].name, n[k][0].from]; })()")
        pg.goto(url + "#/team/" + mv[0]); pg.wait_for_selector(".team-hero"); pg.click("[data-ttab='roster']"); pg.wait_for_selector(".ros-prev")
        assert pg.locator(".ros-prev a").count() == mv[1] and mv[3] in pg.locator("tr", has_text=mv[2]).first.locator(".ros-prev").inner_text(), mv
        assert pg.evaluate("Math.max(...[...document.querySelectorAll('.roster-grid .table-wrap')].map(w => w.scrollWidth - w.clientWidth))") <= 1, "the roster fits"
        pg.screenshot(path=f"{OUT}/16g-prev-school.png", full_page=True)
        # Trophy case: the 2016 champion has a national-title badge in its header and on Program history
        champ = pg.evaluate("(async () => { const m = await import('./js/store.js'); const L = await m.loadLeague(); return L.seasons[2016].post.champion; })()")
        pg.goto(url + "#/team/" + champ); pg.wait_for_selector(".team-hero")
        assert pg.locator(".team-hero .hero-trophies .ws-logo").count() >= 1, "national-title badge in the team header"
        # Bars in a team's schedule: the conference's color and logo, the World Series logo, and the NCAA logo once one is loaded.
        pg.select_option("#season-picker select", "2016"); pg.locator("[data-ttab]").first.click(); pg.wait_for_selector(".ts-head .ws-logo"); bars = lambda: pg.evaluate("[...document.querySelectorAll('.ts-head')].filter(b => b.style.background).map(b => [b.innerText, !!b.querySelector('.conf-logo, .conf-badge')])")
        assert len(bars()) == 1 and "TOURNAMENT" in bars()[0][0].upper() and bars()[0][1], bars()
        here = pg.url; own = url + "test-ncaa.svg"; pg.route("**/test-ncaa.svg", lambda r: r.fulfill(status=200, content_type="image/svg+xml", body='<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80"><rect width="300" height="80" fill="#456"/></svg>'))
        pg.goto(url + "#/settings"); pg.fill("#s-ncaa", "not a link"); pg.press("#s-ncaa", "Tab"); pg.wait_for_timeout(200); assert pg.input_value("#s-ncaa") == ""
        pg.fill("#s-ncaa", own); pg.press("#s-ncaa", "Tab"); pg.wait_for_timeout(300); assert pg.input_value("#s-ncaa") == own; pg.goto(here); pg.wait_for_selector(".ts-head .wide img"); assert pg.get_attribute(".ts-head .wide img >> nth=0", "src") == own
        pg.goto(url + "#/schedule"); pg.locator("[data-week]", has_text="Regionals").first.click(); pg.wait_for_selector(".ncaa-tab img"); assert pg.locator(".ncaa-tab").count() == pg.locator(".game.gd").count(), "the NCAA logo on every regional game"
        assert pg.evaluate("[...document.querySelectorAll('.ncaa-tab')].every(t => t.getBoundingClientRect().bottom < t.parentNode.querySelector('.gd-dia svg').getBoundingClientRect().top + 4)"), "clear of the diamond"
        pg.goto(url + "#/settings"); pg.fill("#s-ncaa", ""); pg.press("#s-ncaa", "Tab"); pg.wait_for_timeout(300); pg.goto(here); pg.wait_for_selector(".team-hero"); pg.select_option("#season-picker select", "2017"); pg.wait_for_selector(".team-hero")
        pg.click("[data-ttab='history']"); pg.wait_for_selector(".trophy-case")
        pg.click("[data-ttab='book']"); pg.wait_for_selector(".rec-grid"); pg.screenshot(path=f"{OUT}/18-book.png", full_page=True); assert pg.locator("h2", has_text="Award winners").count() == 1 and pg.locator(".aw-year").count() >= 1, "award winners in the record book"
        pg.click("[data-ttab='history']"); pg.wait_for_selector(".trophy-case")
        assert "2016" in pg.locator(".trophy-case .trophy-row").first.inner_text() or pg.locator(".trophy-case .trophy-row").first.locator(".ws-logo title", has_text="2016").count() == 1, "2016 national title in the trophy case"
        assert pg.locator(".trophy-case .trophy-row").first.locator(".ws-logo").count() >= 1
        pg.screenshot(path=f"{OUT}/16d-trophy-case.png", full_page=True)
        pg.goto(url + "#/awards"); pg.wait_for_selector("#aw-scope"); assert "National winners" in pg.content(); pg.select_option("#aw-scope", "Big Ten"); pg.wait_for_timeout(200); assert "Big Ten winners" in pg.content(); pg.goto(url + "#/awards")
        pg.select_option("#season-picker select", "2016"); pg.wait_for_selector(".aw-card"); assert pg.locator(".ws-aw .aw-team li").count() == 12 and "Most Outstanding Player" in pg.inner_text(".ws-aw") and "frontrunner" not in pg.content() and "Final" in pg.inner_text(".section-head"); pg.screenshot(path=f"{OUT}/17-awards.png", full_page=True)
        pg.goto(url + "#/conference/Big Ten"); pg.wait_for_selector(".aw-mini"); pg.click("[data-ctab='records']"); pg.wait_for_selector(".ch-year")
        assert pg.locator(".ch-year .aw-cell svg").count() == 4 and pg.locator(".ch-cols .card").count() == 2 and pg.locator(".rec-card").count() == 33, "conference records"
        pg.click(".ch-year summary"); pg.screenshot(path=f"{OUT}/18-conf-records.png", full_page=True); pg.click("[data-span='career']"); assert "seasons in the Big Ten" in pg.content()
        pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(150); assert pg.evaluate("document.documentElement.scrollWidth") <= 390; pg.screenshot(path=f"{OUT}/18-conf-records-phone.png", full_page=True); pg.set_viewport_size({"width": 1400, "height": 900}); pg.click("[data-ctab='overview']"); pg.select_option("#season-picker select", "2017")
        pg.goto(url + "#/team/" + champ); pg.wait_for_selector(".team-hero")
        pg.click("[data-ttab=history]"); pg.wait_for_timeout(250)
        pg.screenshot(path=f"{OUT}/16c2-team-history.png", full_page=True)
        # Head-to-head: a click on a team drops down every result, and a past season's box score opens from it.
        pg.click("[data-ttab=h2h]"); pg.click(".h2h-table th[data-sort='g']"); pg.wait_for_timeout(150)
        if pg.evaluate("+document.querySelectorAll('.h2h-row')[0].children[2].textContent < +[...document.querySelectorAll('.h2h-row')].pop().children[2].textContent"): pg.click(".h2h-table th[data-sort='g']")
        assert pg.locator(".h2h-more").count() == 0; n = int(pg.locator(".h2h-row td").nth(2).inner_text()); opp = pg.locator(".h2h-row").first.get_attribute("data-opp")
        w0, l0 = [int(pg.locator(".h2h-row td").nth(i).inner_text()) for i in (3, 4)]
        pg.locator(".h2h-opp").first.click(); pg.wait_for_timeout(200)
        assert pg.locator(".h2h-g").count() == n and pg.locator(".h2h-sc", has_text="W ").count() == w0 and pg.locator(".h2h-sc", has_text="L ").count() == l0, "every result against them"
        assert "#/team/" + champ.split()[0] in pg.url, "stays on the page"; pg.locator(".h2h-opp").nth(1).click(); assert pg.locator(".h2h-more").count() == 2, "more than one can be open"
        pg.screenshot(path=f"{OUT}/16f-h2h.png")
        old = pg.locator(".h2h-g[data-y='2016']").first; score = old.locator(".h2h-sc").inner_text().split()[1].split("-"); old.click(); pg.wait_for_selector("dialog.bx-modal[open]")
        box = pg.locator("dialog").inner_text(); assert all(x in box for x in score) and "Batting" in box or "AB" in box, "last season's box score"
        pg.click("dialog [data-x]"); pg.wait_for_timeout(300); assert pg.locator("#season-picker select").input_value() == "2017" and pg.locator(".h2h-more").count() == 2, "back on this season with the drop-down still open"
        pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(200); pg.locator(".h2h-more").first.scroll_into_view_if_needed(); pg.screenshot(path=f"{OUT}/16f-h2h-390.png")
        assert pg.evaluate("(g => g.getBoundingClientRect().right <= innerWidth && g.scrollWidth <= g.clientWidth + 1)(document.querySelector('.h2h-games'))") and pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), "results fit a phone"
        pg.set_viewport_size({"width": 1400, "height": 900}); pg.locator(".h2h-opp").first.click(); assert pg.locator(".h2h-more").count() == 1, "closes again"
        pg.click("[data-ttab=season]"); pg.wait_for_timeout(150)
        pg.goto(url + "#/coaches"); pg.wait_for_timeout(300)
        assert "Sam Newman" in pg.content() and "JT Gasso" in pg.content()
        pg.screenshot(path=f"{OUT}/16d-coaches.png", full_page=True)
        pg.click("th[data-sort='titles']"); pg.wait_for_timeout(200)
        assert "sorted" in pg.locator("th[data-sort='titles']").get_attribute("class"), "coaches sort by titles"
        pg.click("a.team-link:has-text('Roman Foore')"); pg.wait_for_timeout(300)
        assert "Green Bay" in pg.content() and "Oklahoma" in pg.content(), "career shows both programs"
        assert pg.locator(".sk-card .sc-rate").count() == 3; pg.fill("[data-sk=dev]", "91"); pg.press("[data-sk=dev]", "Tab"); pg.wait_for_timeout(300); assert pg.locator(".sk-card text").first.text_content() == "91", "ratings can be changed"
        pg.goto(url + "#/coaches"); pg.click("a.team-link:has-text('Casey Typed')"); pg.wait_for_selector(".sk-card"); assert "Michigan pitching coach" in pg.inner_text("#app")
        pg.goto(url + "#/team/Michigan"); pg.wait_for_selector(".staff-card"); assert pg.locator(".staff-card .aide").count() == 3 and pg.locator("#st-edit").count() == 1
        pg.screenshot(path=f"{OUT}/16e-coach-page.png", full_page=True)
        pg.goto(url + "#/home"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/16-new-season.png", full_page=True)
        # 2017 runs 12 weeks with midweek doubleheaders / Tue-Wed sets
        pg.goto(url + "#/schedule"); pg.wait_for_selector(".bp")
        chips = pg.evaluate("[...document.querySelectorAll('[data-week]')].map(c => c.dataset.week)")
        assert chips[-1] == "12", chips
        pg.click("[data-week='3']"); pg.wait_for_timeout(200)
        pg.screenshot(path=f"{OUT}/16f-midweek.png")
        pg.click("#w-rest"); pg.wait_for_timeout(2500)
        pg.goto(url + "#/postseason"); pg.wait_for_timeout(300)
        pg.click("#ps-all"); pg.wait_for_timeout(4000)
        pg.goto(url + "#/postseason"); pg.wait_for_timeout(300)
        tabs = pg.evaluate("[...document.querySelectorAll('[data-pt]')].map(a => a.textContent)")
        assert "Super Regionals" in tabs, tabs
        pg.click("[data-pt=supers]"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/16g-supers.png", full_page=True)
        pg.click("[data-pt=mcws]"); pg.wait_for_timeout(300)
        assert "Bracket A" in pg.content() and "Bracket B" in pg.content() and "Championship Series" in pg.content()
        pg.screenshot(path=f"{OUT}/16h-mcws8.png", full_page=True)
        assert tabs.index("Bracket") == tabs.index("Super Regionals") + 1 and tabs.index("Participants") == tabs.index("Bracket") + 1, tabs
        pg.click("[data-pt=bracket]"); pg.wait_for_timeout(300)
        assert pg.locator(".nb.nb-8").count() == 1 and pg.locator(".nb-pod").count() == 16 + 8 + 2, "16 regionals, 8 supers, Bracket A and B"
        seeds = pg.evaluate("[...document.querySelectorAll('.nb-seed')].map(e => e.textContent.trim()).filter(Boolean).map(Number)")
        assert sorted(set(seeds)) == list(range(1, 17)), seeds
        pg.screenshot(path=f"{OUT}/16j-bracket.png", full_page=True)
        pg.click("[data-pt=overview]"); pg.wait_for_timeout(300)
        assert pg.locator(".ps-stage").count() == 6 and pg.locator(".ps-stage.champ").count() == 1, "tracker with super regionals and a champion"
        assert pg.locator(".ws-aw").count() == 1; pg.screenshot(path=f"{OUT}/16k-ws-awards.png", full_page=True)
        ov = pg.url; pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(200); assert pg.evaluate("document.documentElement.scrollWidth") <= 390; pg.locator(".ws-aw").screenshot(path=f"{OUT}/16l-ws-phone.png"); pg.set_viewport_size({"width": 1400, "height": 900})
        pg.locator(".ws-aw .aw-card").click(); pg.wait_for_selector(".trophies"); assert pg.locator(".trophies .plate").count() >= 2; pg.screenshot(path=f"{OUT}/16m-mop.png"); pg.goto(ov); pg.wait_for_selector("[data-pt]"); pg.click("[data-pt=overview]"); pg.wait_for_timeout(200)
        pg.click("[data-pt=participants]"); pg.wait_for_timeout(300)
        assert pg.locator("table.participants tbody tr").count() == 8, "eight MCSWS participants"
        assert "8 of 8 spots filled" in pg.content()
        pg.screenshot(path=f"{OUT}/16i-participants.png", full_page=True)
        pg.goto(url + "#/history"); pg.wait_for_timeout(300)
        pg.screenshot(path=f"{OUT}/16b-history.png")
        pg.goto(url + "#/records"); pg.wait_for_timeout(400)
        assert "Programs" in pg.content() and "Most runs in a game" in pg.content() and "Career wins" in pg.content(), "records page"
        pg.click("[data-psort=titles]"); pg.wait_for_timeout(200)
        assert "Programs · in the polls" in pg.content() and "Biggest one-week rise" in pg.content(), "ranking records"
        pg.click("[data-rsort=at1]"); pg.wait_for_timeout(200)
        assert "sorted" in pg.locator("[data-rsort=at1]").get_attribute("class")
        pg.screenshot(path=f"{OUT}/17-records.png", full_page=True)
        # reload keeps data
        pg.goto(url + "#/home"); pg.reload(); pg.wait_for_selector(".kpis")
        assert "2017" in pg.locator("#season-picker").inner_text()
        # Layout check: nothing overlapping or spilling out, at four widths
        CHECK = """() => {
          const out = [];
          const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
          const name = el => (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : el.tagName) + ' "' + (el.textContent || '').trim().slice(0, 30) + '"';
          if (document.documentElement.scrollWidth > innerWidth + 1) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + innerWidth);
          // Cells in a row must not overlap each other.
          for (const row of document.querySelectorAll('.bg-row, .line.sb, .rbar, .lsrow, .poll-row')) {
            const kids = [...row.children].filter(vis).map(k => k.getBoundingClientRect());
            for (let i = 1; i < kids.length; i++) if (kids[i].left < kids[i - 1].right - 1 && kids[i].top < kids[i - 1].bottom - 1) { out.push('cells overlap in ' + name(row)); break; }
          }
          // Text that spills out of its box (ellipsis is allowed).
          for (const el of document.querySelectorAll('.kpi .v, .kpi .l, .bg-team, .line.sb > div:first-child, .team-hero-name, .badge, .chip, .btn, h1, h2, h3, td, th')) {
            if (!vis(el)) continue;
            const cs = getComputedStyle(el);
            if (el.scrollWidth > el.clientWidth + 2 && cs.overflow === 'visible' && cs.textOverflow !== 'ellipsis' && el.closest('.table-wrap, .bracket') == null) out.push('spills: ' + name(el));
          }
          // Sibling cards / tiles must not overlap.
          for (const sel of ['.card', '.game', '.bgame', '.kpi']) {
            const els = [...document.querySelectorAll(sel)].filter(vis);
            const byParent = new Map();
            for (const e of els) { const k = e.parentElement; if (!byParent.has(k)) byParent.set(k, []); byParent.get(k).push(e.getBoundingClientRect()); }
            for (const rs of byParent.values()) for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
              const a = rs[i], b = rs[j];
              if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(sel + ' boxes overlap');
            }
          }
          for (const el of document.querySelectorAll('.bk-fit')) if (el.scrollWidth > el.clientWidth + 1) out.push('a bracket scrolls sideways');
          // Bracket cards must hold their content.
          for (const el of document.querySelectorAll('.bk-node > .bgame')) if (el.scrollHeight > el.clientHeight + 1) out.push('bracket card overflows: ' + name(el));
          for (const el of document.querySelectorAll('.series-tag')) if (vis(el) && el.scrollWidth > el.clientWidth + 1) out.push('series text cut off: ' + name(el));
          // Truncated names (not an error, but counted).
          const cut = [...document.querySelectorAll('.bg-team .team-link, .line.sb .team-link, .kpi .team-link')].filter(e => vis(e) && e.scrollWidth > e.clientWidth + 1).map(e => e.textContent);
          return { problems: [...new Set(out)].slice(0, 12), truncated: cut.slice(0, 8), truncatedCount: cut.length };
        }"""
        pages = ["#/home", "#/schedule", "#/standings", "#/rankings", "#/postseason", "#/teams", "#/coaches", "#/coach/c3", "#/team/Oklahoma", "#/conferences", "#/conference/Big%20Ten", "#/history", "#/records", "#/settings"]
        layout_issues = []
        for w in [1400, 1024, 768, 390]:
            lp = b.new_page(viewport={"width": w, "height": 900})
            lp.route("**/gist.githubusercontent.com/**", lambda r: r.fulfill(status=404, body=""))
            for path in pages:
                lp.goto(url + path); lp.wait_for_timeout(250)
                if path == "#/postseason":
                    for tab in ["overview", "conf", "field", "regionals", "bracket", "participants", "mcws"]:
                        if lp.locator(f"[data-pt={tab}]").count():
                            lp.click(f"[data-pt={tab}]"); lp.wait_for_timeout(150)
                            r = lp.evaluate(CHECK)
                            if r["problems"]: layout_issues.append((w, path + "/" + tab, r["problems"]))
                            if r["truncatedCount"]: print(f"  {w}px {path}/{tab}: {r['truncatedCount']} names shortened, e.g. {r['truncated'][:3]}")
                    continue
                if path.startswith("#/team/"):
                    for tab in ["roster", "stats", "book", "history", "h2h", "season"]:
                        lp.click(f"[data-ttab={tab}]"); lp.wait_for_timeout(150)
                        r = lp.evaluate(CHECK)
                        if r["problems"]: layout_issues.append((w, path + "/" + tab, r["problems"]))
                    continue
                r = lp.evaluate(CHECK)
                if r["problems"]: layout_issues.append((w, path, r["problems"]))
                if r["truncatedCount"]: print(f"  {w}px {path}: {r['truncatedCount']} names shortened, e.g. {r['truncated'][:3]}")
            lp.close()
        for i in layout_issues: print("LAYOUT", i)
        # The list shows the logo a card hangs above its diamond, at every width.
        lg = b.new_page(viewport={"width": 1400, "height": 900}); lg.on("pageerror", lambda e: errors.append(str(e))); lg.goto(url + "#/schedule"); lg.wait_for_selector(".game")
        lg.evaluate("[...document.querySelectorAll('[data-week]')].find(b => b.dataset.week === '9').click()"); lg.wait_for_timeout(200); lg.click("[data-day='Sat']"); lg.wait_for_timeout(200); tabs = lg.locator(".games .gd-tab").count(); assert tabs > 5
        lg.click("[data-view=list]"); lg.wait_for_selector(".lb-row")
        for w in (1400, 820, 390):
            lg.set_viewport_size({"width": w, "height": 900}); lg.wait_for_timeout(120)
            assert lg.evaluate("[...document.querySelectorAll('.lb-row')].filter(r => [...r.querySelectorAll('.lb-mark, .lb-conf')].filter(e => e.offsetParent).length === 1).length") == tabs, f"one logo a row at {w}"
            tint = lg.evaluate("(() => { const bg = r => getComputedStyle(r).backgroundColor, rows = [...document.querySelectorAll('.lb-row')], c = rows.filter(r => r.querySelector(\"a.lb-tile[href*='/conference/'], a.lb-tile[href*='/conf']\")); return [c.length, c.every(r => r.classList.contains('lb-cg') && bg(r) !== 'rgba(0, 0, 0, 0)'), rows.filter(r => !c.includes(r)).every(r => !r.classList.contains('lb-cg') && bg(r) === 'rgba(0, 0, 0, 0)')] })()")
            assert tint[1] and tint[2], f"conference games, and only those, have a hint of the conference's color: {tint}"
        lg.close()
        assert not layout_issues, "layout problems"
        # mobile
        m = b.new_page(viewport={"width": 390, "height": 844})
        m.on("pageerror", lambda e: errors.append(str(e)))
        m.goto(url + "#/schedule"); m.wait_for_selector(".game"); m.wait_for_timeout(300)
        m.screenshot(path=f"{OUT}/17-mobile-schedule.png")
        sw = m.evaluate("document.documentElement.scrollWidth")
        print("mobile scrollWidth", sw)
        # Starting the season over, in a dynasty of its own.
        c = b.new_context(viewport={"width": 1400, "height": 1000}, accept_downloads=True); r = c.new_page(); r.on("pageerror", lambda e: errors.append(str(e)))
        r.goto(url + "#/settings"); r.wait_for_selector("#s-rebuild"); assert r.locator("#s-restart").count() == 0, "nothing to start over yet"
        r.goto(url + "#/schedule"); r.wait_for_selector("#w-day"); r.click("#w-day"); r.wait_for_timeout(800); assert not r.inner_text(".sch-kick span").startswith("0 of")
        r.goto(url + "#/settings"); r.click("#s-restart"); r.wait_for_selector("#rs-go"); r.click("dialog[open] .modal-foot [data-x]"); assert r.locator("#s-restart").count() == 1, "cancel changes nothing"
        r.click("#s-restart")
        with r.expect_download() as dl: r.click("#rs-go")
        assert dl.value.suggested_filename.endswith("2016.json"); r.wait_for_selector(".sch-hero"); r.wait_for_timeout(700)
        assert r.inner_text(".sch-kick span").startswith("0 of") and r.inner_text(".sch-hero h1") == "Week 1"; r.reload(); r.wait_for_selector(".sch-hero"); assert r.inner_text(".sch-kick span").startswith("0 of"); c.close()
        b.close()
finally:
    srv.terminate()
print("errors:", errors[:10])
assert not errors, errors
print("UI test passed")
