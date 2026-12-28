"""Browser test for the player pages: box scores, rosters, stats, player pages,
the team list, and saving. Run from the repo root: python3 tests/players_ui.py"""
import json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("SHOTS", os.path.join(ROOT, "shots")); os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8767"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1400, "height": 1000})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and "Failed to load" not in m.text and errors.append(m.text))
        pg.on("dialog", lambda d: d.accept())
        pg.route("**/gist.githubusercontent.com/**", lambda r: r.fulfill(status=404, body=""))
        pg.route("**/fonts.g*/**", lambda r: r.abort())
        url = "http://localhost:8767/"
        pg.goto(url + "#/schedule"); pg.wait_for_selector(".game")
        for w in range(1, 5):
            pg.click(f"[data-week='{w}']"); pg.click("#w-sim"); pg.wait_for_timeout(500)
        # Type a line score; the box score has to match it.
        pg.click("[data-week='5']"); pg.locator(".game:not(.placeholder)").first.click(); pg.wait_for_selector("dialog[open] #m-save")
        vals = {"away": [0, 1, 0, 0, 3, 0, 0], "home": [0, 0, 2, 0, 0, 4, None]}
        for side, arr in vals.items():
            for i, v in enumerate(arr):
                if v is not None: pg.fill(f"input[data-side='{side}'][data-inn='{i}']", str(v))
        pg.fill("#m-homeH", "8"); pg.fill("#m-homeE", "2")
        pg.click("#m-save"); pg.wait_for_timeout(400)
        pg.locator(".game.final").first.click(); pg.wait_for_selector(".bx-players")
        tots = pg.evaluate("[...document.querySelectorAll('.pbox tr.tot')].filter(r => r.cells.length === 7).map(r => [...r.cells].slice(1).map(c => +c.textContent))")
        assert tots[0][1] == 4 and tots[1][1] == 6 and tots[1][2] == 8, f"box score matches the typed line: {tots}"
        pg.screenshot(path=f"{OUT}/p1-box.png")
        # The whole box score scrolls inside the window, with the buttons in view.
        pg.locator(".bx-pbp summary").click(); pg.evaluate("document.querySelector('dialog').scrollTop = 0"); pg.mouse.move(700, 500)
        for _ in range(60): pg.mouse.wheel(0, 600)
        pg.wait_for_timeout(300)
        at = pg.evaluate("(d => [d.scrollTop, d.scrollHeight - d.clientHeight - d.scrollTop, d.querySelector('.bx-foot').getBoundingClientRect().bottom <= innerHeight, d.querySelector('.ga-top').getBoundingClientRect().top >= 0])(document.querySelector('dialog'))")
        assert at[0] > 300 and at[1] < 2 and at[2] and at[3], f"box score scrolls to the end: {at}"
        pg.locator(".bx-pbp summary").click(); pg.locator(".bx-pbp").scroll_into_view_if_needed(); pg.screenshot(path=f"{OUT}/p2-pbp.png")
        assert pg.locator(".pbp-half").count() == 13
        pg.locator(".pbox .pl-link").first.click(); pg.wait_for_selector(".glog"); pg.wait_for_timeout(200)
        assert not pg.locator("dialog[open]").count()
        pg.screenshot(path=f"{OUT}/p3-player.png", full_page=True)
        pg.fill("#pl-name", "Test Slugger"); pg.click("#pl-save"); pg.wait_for_timeout(500)
        pg.goto(url + "#/stats"); pg.wait_for_selector(".rec-grid"); pg.screenshot(path=f"{OUT}/p4-leaders.png", full_page=True)
        assert pg.locator(".rec-list li").count() == pg.locator(".rec-list li.has-logo .rec-logos a").count() > 50, "every leader has his team's logo"
        pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(150); assert pg.evaluate("document.documentElement.scrollWidth") <= 390; pg.screenshot(path=f"{OUT}/p4-leaders-phone.png", full_page=True); pg.set_viewport_size({"width": 1400, "height": 900})
        pg.click("[data-stab='batting']"); pg.wait_for_selector("#st-table"); pg.click("#st-table [data-sk='hr']")
        hr = pg.evaluate("[...document.querySelectorAll('#st-table tbody tr')].map(r => +r.cells[11].textContent)")
        assert hr == sorted(hr, reverse=True) and hr[0] > 0, hr[:9]
        pg.screenshot(path=f"{OUT}/p5-batting.png")
        # Back: to the last page, at the same spot, any number of times, and never out of the app
        pg.click("[data-stab='leaders']"); pg.wait_for_selector(".rec-grid"); pg.evaluate("window.scrollTo(0, 400)"); pg.wait_for_timeout(150)
        name = pg.locator(".rec-list .pl-link").nth(12).inner_text(); pg.evaluate("document.querySelectorAll('.rec-list .pl-link')[12].click()"); pg.wait_for_selector("#pl-team")
        assert pg.evaluate("scrollY") == 0, "a new page starts at the top"
        assert pg.locator(".scorecard .sc-rate").count() in (8, 15) and pg.locator(".sc-form dt").count() >= 6, "the scorecard"
        bad = pg.evaluate("""() => [...document.querySelectorAll('.sc-rate')].filter(e => { const v = +e.querySelector('text').textContent, d = e.querySelectorAll('path')[1]?.getAttribute('d') || '', legs = d ? d.split(' ').length / 2 - 1 : 0; return legs !== (v >= 90 ? 4 : v >= 80 ? 3 : v >= 70 ? 2 : v >= 60 ? 1 : 0) || e.scrollWidth > e.clientWidth + 1; }).map(e => e.textContent)""")
        assert not bad, bad; pg.screenshot(path=f"{OUT}/scorecard.png")
        pg.click("#pl-team"); pg.wait_for_selector("#lu"); assert pg.locator("#ros-bat").count() == 0, "stats have their own tab"
        pg.click("[data-ttab='stats']"); pg.wait_for_selector("#ros-bat"); pg.screenshot(path=f"{OUT}/p9-teamstats.png")
        pg.click("#back"); pg.wait_for_timeout(200); assert name in pg.inner_text(".team-hero-name")
        pg.click("#back"); pg.wait_for_timeout(200); assert pg.locator(".rec-grid").count() and abs(pg.evaluate("scrollY") - 400) < 5, "back to the same spot"
        for _ in range(12):
            if pg.locator("#back").is_disabled(): break
            pg.click("#back"); pg.wait_for_timeout(120)
        assert pg.locator("#back").is_disabled() and pg.url.startswith(url), "back stops at the first page"
        pg.goto(url + "#/stats"); pg.wait_for_selector(".steps"); pg.click(".steps a:has-text('Awards')"); pg.wait_for_selector(".aw-card"); assert "No awards have been given yet" in pg.content() and "frontrunner" in pg.locator(".aw-title").first.inner_text() and "Not final" in pg.inner_text(".section-head")
        assert pg.locator('.aw-plate').count() == 0, 'no badges before awards are given'
        pg.screenshot(path=f"{OUT}/p10-awards.png", full_page=True)
        pg.select_option("#aw-scope", "Big Ten"); pg.wait_for_timeout(250); assert "Big Ten Pitcher of the Year" in pg.content() and pg.locator(".aw-team").count() == 3 and "All-Freshman team" in pg.content()
        pg.click(".steps a:has-text('Batting')"); pg.wait_for_selector("#st-table")
        pg.goto(url + "#/team/Oklahoma"); pg.click("[data-ttab='book']"); pg.wait_for_selector(".rec-grid"); assert "No award winners yet" in pg.content() and pg.locator(".rec-card").count() == 27
        pg.click("[data-span='career']"); pg.wait_for_timeout(200); assert "in a career" in pg.content()
        pg.goto(url + "#/team/Oklahoma"); pg.click("[data-ttab='roster']"); pg.wait_for_selector("#lu"); pg.screenshot(path=f"{OUT}/p6-roster.png", full_page=True)
        # Rosters sort by any column, in place: a lineup being changed is left alone.
        keep = pg.locator("[data-lp='8'] option").nth(3).get_attribute("value"); pg.select_option("[data-lp='8']", keep)
        def col(t, k): return pg.evaluate("([t, k]) => { const e = document.querySelector(`[data-ros=${t}]`), i = [...e.querySelectorAll('th')].findIndex(h => h.dataset.rk === k); return [...e.tBodies[0].rows].map(r => r.cells[i].textContent.trim()); }", [t, k])
        wide = pg.locator("[data-ros=rosHit]").bounding_box()["width"]
        for t, k in [("rosHit", "spd"), ("rosHit", "ovr"), ("rosHit", "vsL"), ("rosArm", "stf"), ("rosArm", "sta")]:
            pg.click(f"[data-ros={t}] [data-rk={k}]"); v = list(map(int, col(t, k))); assert v == sorted(v, reverse=True) and len(v) in (17, 8), (k, v)
            pg.click(f"[data-ros={t}] [data-rk={k}]"); v = list(map(int, col(t, k))); assert v == sorted(v), (k, v)
        pg.click("[data-ros=rosHit] [data-rk=num]"); v = list(map(int, col("rosHit", "num"))); assert v == sorted(v), v
        pg.click("[data-ros=rosHit] [data-rk=name]"); v = [n.split(" ", 1)[1] for n in col("rosHit", "name")]; assert v[0][0] <= v[-1][0] and len(set(v)) > 5, v
        pg.click("[data-ros=rosHit] [data-rk=pos]"); assert col("rosHit", "pos")[0].startswith("C"), "around the diamond"
        pg.click("[data-ros=rosHit] [data-rk=cls]"); assert "SR" in col("rosHit", "cls")[0]
        assert pg.input_value("[data-lp='8']") == keep and pg.locator("[data-ros=rosHit]").bounding_box()["width"] == wide, "the lineup and the widths stay put"
        pg.screenshot(path=f"{OUT}/p6-sorted.png")
        pg.goto(url + "#/team/Texas"); pg.wait_for_selector("[data-ros=rosHit]"); assert pg.get_attribute("[data-ros=rosHit] [data-rk=cls]", "aria-sort") == "descending", "the sort carries over to the next team"
        pg.goto(url + "#/team/Oklahoma"); pg.wait_for_selector("#lu")
        first = pg.input_value("[data-lp='0']"); fourth = pg.input_value("[data-lp='3']")
        pg.select_option("[data-lp='0']", fourth); assert pg.input_value("[data-lp='3']") == first, "picking a player in the lineup swaps them"
        pg.click("#lu-save"); pg.wait_for_selector("#lu-auto"); pg.wait_for_timeout(700)
        # Team list, from the built-in schools and from an MCS backup.
        pg.goto(url + "#/teams"); pg.click("#t-add"); pg.select_option("#f-lib", label="Auburn"); assert pg.input_value("#f-city") == "Auburn, Ala."
        pg.screenshot(path=f"{OUT}/p7-add.png"); pg.click("#modal [data-x]")
        lib = {"currentYear": 2026, "conferences": {"SEC": {"abbr": "SEC", "color": "#004B8D"}}, "coaches": {"c1": {"name": "Pat Smith"}}, "seasons": {"2026": {"teams": {"Arkansas": {"school": "Arkansas", "conference": "SEC", "abbr": "ARK", "mascot": "Razorbacks", "color": "#9D2235", "altColor": "#FFFFFF", "off": 80, "pit": 78, "def": 77, "coachId": "c1", "stadium": "Bogle Park", "city": "Fayetteville, Ark."}}}}}
        pg.goto(url + "#/settings"); pg.set_input_files("#s-lib", {"name": "mcs.json", "mimeType": "application/json", "buffer": json.dumps(lib).encode()}); pg.wait_for_timeout(500)
        pg.goto(url + "#/teams"); pg.click("#t-add"); pg.select_option("#f-lib", label="Arkansas (SEC)")
        assert pg.input_value("#f-conf") == "SEC" and pg.input_value("#f-coach") == "Pat Smith" and pg.input_value("#f-off") == "80"
        pg.click("#f-save"); pg.wait_for_timeout(700)
        # Everything survives a reload.
        pg.goto(url + "#/team/Arkansas"); pg.reload(); pg.wait_for_selector(".team-hero-name"); pg.click("[data-ttab='roster']"); pg.wait_for_selector("#lu")
        pg.goto(url + "#/stats"); pg.wait_for_selector("[data-stab='batting']"); pg.click("[data-stab='batting']"); pg.check("#st-all")
        for _ in range(12):
            if pg.locator("#st-more").count(): pg.click("#st-more")
        assert "Test Slugger" in pg.inner_text("#st-table"), "stats and names are saved"
        # All-time player records.
        pg.goto(url + "#/records"); pg.click("a[href='#/records/players']"); pg.wait_for_selector(".rec-logos img, .rec-logos svg, .rec-logos span")
        assert "Career" in pg.inner_text(".book-bar") and "Home runs" in pg.inner_text("#app")
        for k in ("season", "game"):
            pg.click(f"[data-pspan='{k}']"); assert pg.locator(".rec-list li").count() > 50, k
        assert "No-hitters" in pg.inner_text("#app") and "Week" in pg.inner_text(".rec-list")
        # Score entry: this season's head to head once two teams have met, and not before.
        pg.goto(url + "#/schedule"); pg.click("[data-week='10']"); pg.wait_for_selector(".bp"); pg.locator(".bp-stop").nth(1).click(); pg.wait_for_timeout(150)
        def met():
            out = []
            for i in range(min(8, pg.locator(".game.upcoming").count())):
                pg.locator(".game.upcoming").nth(i).click(); pg.wait_for_selector(".ed-odds")
                n = pg.locator(".ed-met li").count(); out.append(n)
                if n: rec = pg.inner_text(".ed-met-top b").split()[-1]; assert sum(map(int, rec.split("-"))) == n and str(pg.input_value("#yearSel") if pg.locator("#yearSel").count() else "2016") in pg.inner_text(".ed-met-top"), rec
                pg.click(".ed-modal [data-x]"); pg.wait_for_timeout(60)
            return out
        first = met()
        for _ in range(6):
            if pg.locator(".bp-stop.on").get_attribute("data-day") == "Sun": break
            pg.click("#w-day"); pg.wait_for_timeout(300); pg.locator("[data-next]").first.click(); pg.wait_for_timeout(200)
        last = met(); print("head to head, first and last day:", first, last)
        assert 0 in first and max(last) >= 1, "met earlier in the weekend"
        for w in (390, 768):
            pg.set_viewport_size({"width": w, "height": 850})
            for h in ("stats", "awards", "records/players", "team/Oklahoma", "schedule"):
                pg.goto(url + "#/" + h); pg.wait_for_timeout(300)
                if h.startswith("team"): pg.click("[data-ttab='roster']")
                assert pg.evaluate("document.documentElement.scrollWidth") <= w, (w, h)
            pg.click("[data-week='1']"); pg.locator(".game.final").first.click(); pg.wait_for_selector(".bx-players"); pg.screenshot(path=f"{OUT}/p8-box-{w}.png")
            assert pg.evaluate("(d => d.scrollWidth <= d.clientWidth + 1)(document.querySelector('dialog'))"), f"box score fits at {w}"
            pg.click("dialog [data-x]")
        assert not errors, errors
        print("player pages ok")
finally:
    srv.terminate()
