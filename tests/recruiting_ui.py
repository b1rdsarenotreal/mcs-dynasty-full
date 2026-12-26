"""Browser test for the Recruiting tab and the History menu. Run from the repo root: python3 tests/recruiting_ui.py"""
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("SHOTS", os.path.join(ROOT, "shots")); os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8769"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1400, "height": 1000})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and "Failed to load" not in m.text and errors.append(m.text))
        pg.on("dialog", lambda d: d.accept())
        pg.route("**/gist.githubusercontent.com/**", lambda r: r.fulfill(status=404, body="")); pg.route("**/fonts.g*/**", lambda r: r.abort())
        url = "http://localhost:8769/"
        go = lambda h, sel: (pg.goto(url + "#/" + h), pg.wait_for_selector(sel))
        # The History menu: hover, click, keyboard, and where it goes.
        go("home", "#nav-more"); names = pg.locator("#nav a").all_inner_texts()
        assert "Recruiting" in names and not {"Coaches", "Records", "History"} & set(names), names
        menu = pg.locator("#nav-menu"); assert not menu.is_visible()
        pg.hover("#nav-more"); assert menu.is_visible() and pg.locator("#nav-menu b").all_inner_texts() == ["Season history", "Records", "Coaches"]
        pg.mouse.move(300, 600); pg.wait_for_timeout(350); assert not menu.is_visible(), "closes when the mouse leaves"
        pg.click("#nav-more"); pg.mouse.move(300, 600); pg.wait_for_timeout(350); assert menu.is_visible(), "a click holds it open"
        pg.mouse.click(300, 600); assert not menu.is_visible(), "a click elsewhere closes it"
        pg.focus("#nav-more"); pg.keyboard.press("ArrowDown"); pg.keyboard.press("ArrowDown"); assert pg.evaluate("document.activeElement.textContent").startswith("Records")
        pg.keyboard.press("Escape"); assert not menu.is_visible() and pg.evaluate("document.activeElement.id") == "nav-more"
        pg.click("#nav-more"); pg.click("#nav-menu a:has-text('Coaches')"); pg.wait_for_timeout(200); assert "#/coaches" in pg.url and "active" in pg.get_attribute("#nav-more", "class") and not menu.is_visible()
        # Before the season: the class is ranked and nobody has decided.
        go("recruiting", ".rx-hero"); assert "Preseason" in pg.inner_text(".rx-hero") and pg.locator("[data-base]").count() == 1 and "leads the class" in pg.inner_text(".rx-big")
        go("schedule", "#w-sim")
        for w in range(1, 8): pg.click(f"[data-week='{w}']"); pg.click("#w-sim"); pg.wait_for_timeout(450)
        go("recruiting", ".rx-strip"); assert "Week 7 of 12" in pg.inner_text(".rx-hero"); pg.wait_for_timeout(2500); pg.screenshot(path=f"{OUT}/r1-home.png", full_page=True)
        counts = pg.evaluate("[...document.querySelectorAll('.rx-field .if-stop text')].map(t => +t.textContent)"); assert sum(counts) == 60, counts
        pg.click("[data-base=home]"); assert pg.locator("[data-base=home].on").count() == 1 and pg.locator(".rx-chip[style]").count() >= 3
        # The board, its filters, and one recruit.
        pg.click(".rx-tabs a:has-text('Top recruits')"); pg.wait_for_selector(".rx-table"); assert pg.locator(".rx-row:not(.rx-th)").count() == 50; pg.click("#rx-more"); assert pg.locator(".rx-row:not(.rx-th)").count() == 100
        pg.click("[data-v=done]"); n = pg.locator(".rx-row:not(.rx-th)").count(); assert n > 20 and pg.locator(".rx-row .rx-pick").count() == n
        pg.click("[data-v=open]"); pg.select_option("[data-sel=pos]", "P"); assert not pg.locator(".rx-row .rx-pick").count() and set(pg.locator(".rx-row:not(.rx-th) small b").all_inner_texts()) == {"P"}
        pg.locator(".rx-row .rx-name").first.click(); pg.wait_for_selector(".rx-prof"); name = pg.inner_text(".rx-prof h1"); assert pg.locator(".rx-chart").count() == 1 and pg.locator(".rx-sch").count() >= 2; pg.screenshot(path=f"{OUT}/r2-recruit.png", full_page=True)
        me = pg.url.split("#")[1]; to = pg.locator("#rx-send option").nth(3).inner_text(); pg.select_option("#rx-send", to); pg.wait_for_selector(".rx-done"); assert to in pg.inner_text(".rx-done") and "Your call" in pg.inner_text(".rx-done")
        pg.wait_for_timeout(700); pg.reload(); pg.wait_for_selector(".rx-done"); assert to in pg.inner_text(".rx-done"), "saved"
        go(f"recruiting/team/{to}", ".rx-teamhead"); assert name in pg.inner_text(".rx-cols .card >> nth=0")
        pg.select_option("#rx-team", "Oklahoma"); pg.wait_for_timeout(200); assert "Oklahoma" in pg.inner_text(".rx-teamhead h2")
        go("recruiting/commits", ".rx-week"); assert "Week 7" in pg.inner_text(".rx-week >> nth=0"); go("recruiting/visits", ".rx-week"); go("recruiting/classes", ".rx-cls"); assert pg.locator(".rx-cls").count() == 45
        pg.keyboard.press("/"); pg.fill("#sr-q", name); assert "Recruits" in pg.inner_text("#sr-list"); pg.keyboard.press("Enter"); pg.wait_for_selector(".rx-prof")
        for w in (390, 768):
            pg.set_viewport_size({"width": w, "height": 850})
            for h in ("recruiting", "recruiting/top", "recruiting/classes", "recruiting/commits", "recruiting/visits", "recruiting/team/Oklahoma", me[1:]):
                pg.goto(url + "#/" + h); pg.wait_for_timeout(200); assert pg.evaluate("document.documentElement.scrollWidth") <= w, (w, h)
        pg.set_viewport_size({"width": 390, "height": 850}); pg.locator("#nav-more").scroll_into_view_if_needed(); pg.wait_for_timeout(150); pg.click("#nav-more"); pg.wait_for_timeout(150); r = menu.bounding_box(); assert r["x"] >= 0 and r["x"] + r["width"] <= 390, r
        pg.screenshot(path=f"{OUT}/r3-phone-menu.png"); pg.mouse.click(200, 700); pg.set_viewport_size({"width": 1400, "height": 1000})
        # The rest of the season, Signing Day, and next year.
        go("schedule", "#w-rest"); pg.click("#w-rest"); pg.wait_for_timeout(2500); go("postseason", "#ps-all"); pg.click("#ps-all"); pg.wait_for_timeout(4000)
        go("recruiting", ".rx-hero"); assert "Waiting for Signing Day" in pg.inner_text(".rx-hero")
        go("offseason", "[data-onext]"); pg.locator("[data-onext]").first.click(); pg.wait_for_timeout(600); pg.locator("[data-onext]").first.click(); pg.wait_for_selector("[data-sign]"); row = pg.locator("tr", has_text=name).first; assert to in row.inner_text() and "Your call" in row.inner_text()
        go("recruiting", ".rx-hero"); assert "Signing Day" in pg.inner_text(".rx-hero") and pg.locator(".rx-big").count() >= 1; pg.screenshot(path=f"{OUT}/r4-signing.png", full_page=True); go("recruiting/commits", ".rx-week")
        go("offseason", "[data-onext]"); pg.locator("[data-onext]").first.click(); pg.wait_for_timeout(500); pg.locator("[data-onext]").first.click(); pg.wait_for_selector("#o-start"); pg.click("#o-start"); pg.wait_for_timeout(1500)
        go("recruiting", ".rx-hero"); assert "Class of 2018" in pg.inner_text(".rx-hero")
        pg.goto(url + "#/" + me[1:]); pg.wait_for_selector("#pl-team"); assert name in pg.inner_text("#app"), "a recruit's page becomes his player page"
        pg.select_option("#season-picker select", "2016"); go("recruiting", ".rx-table"); assert "Class of 2017, signed" in pg.inner_text(".rx-head") and pg.locator(".rx-row:not(.rx-th)").count() == 100
        # The owner's own recruits, from Settings (invented names only).
        import json
        f = os.path.join(OUT, "test-recruits.json"); open(f, "w").write(json.dumps({"kind": "mcs-recruits", "players": [{"name": "Testy Ace", "country": "AUS", "from": "Australia", "pos": "P", "year": 2018, "grade": 79}, {"name": "Testy Bat", "country": "USA", "pos": "SS", "year": 2019, "grade": 60}]}))
        pg.select_option("#season-picker select", "2017"); go("settings", "#s-guests-out, #s-export"); pg.set_input_files("#s-guests", f); pg.wait_for_selector("#s-guests-out"); assert "1 in 2018, 1 in 2019" in pg.inner_text("#app")
        pg.wait_for_timeout(700); pg.reload(); pg.wait_for_selector("#s-guests-out"); go("recruiting/top", ".rx-table"); assert "Testy Ace" in pg.inner_text(".rx-table")
        pg.locator(".rx-name:has-text('Testy Ace')").click(); pg.wait_for_selector(".rx-prof"); assert "Australia" in pg.inner_text(".rx-prof"); pg.screenshot(path=f"{OUT}/r5-guest.png")
        assert not errors, errors
        print("recruiting pages ok")
finally:
    srv.terminate()
