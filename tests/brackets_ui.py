"""Browser test for the bracket builder. Run from the repo root."""
import os, subprocess, sys, time
from playwright.sync_api import sync_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("SHOTS", os.path.join(ROOT, "shots")); os.makedirs(OUT, exist_ok=True)
srv = subprocess.Popen([sys.executable, "-m", "http.server", "8768"], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1400, "height": 1000})
        pg.on("pageerror", lambda e: errors.append(str(e))); pg.on("dialog", lambda d: d.accept())
        pg.route("**/gist.githubusercontent.com/**", lambda r: r.fulfill(status=404, body="")); pg.route("**/fonts.g*/**", lambda r: r.abort())
        url = "http://localhost:8768/"
        pg.goto(url + "#/conferences"); pg.wait_for_selector("a[href='#/brackets']")
        # A bracket saved by NWCAA Dynasty in this browser can be brought in.
        pg.evaluate("""async () => { const C = await import('./js/custom-bracket.js'); const br = C.finish({ ...C.doubleElimTemplate({ teams: 6 }), id: 'b-old' }, 'NWCAA double');
          await new Promise((res, rej) => { const r = indexedDB.open('nwcaa-brackets', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv');
            r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put([br], 'library'); t.oncomplete = () => { r.result.close(); res(); }; }; r.onerror = rej; }); }""")
        pg.click("a[href='#/brackets']"); pg.wait_for_selector("[data-bring='b-old']"); pg.click("[data-bring='b-old']"); pg.wait_for_selector(".be-board")
        assert pg.evaluate("indexedDB.databases().then(l => l.map(d => d.name))").count("aau-brackets") == 0, "never creates the other apps' databases"
        # Build pool play for eight, test it, save it and give it to the Big Ten.
        pg.click("#be-new"); pg.select_option("#bn-tpl", "pool-semis"); pg.fill("#bn-teams", "8"); pg.press("#bn-teams", "Tab"); pg.click("#bn-make")
        assert pg.locator(".be-pool").count() == 2 and pg.locator("[data-use]").count() == 0
        pg.fill("#be-name", "Pool party"); pg.press("#be-name", "Tab"); pg.click("#be-test"); assert "wins the title" in pg.inner_text(".be-main")
        pg.screenshot(path=f"{OUT}/b1-builder.png", full_page=True)
        pg.click("#be-save"); pg.wait_for_selector("[data-use='Big Ten']"); assert pg.locator("[data-use='MAC']").count() == 0, "the MAC is too small"
        pg.check("[data-use='Big Ten']"); pg.wait_for_timeout(400); assert pg.is_checked("[data-use='Big Ten']")
        # A mistake blocks saving until it's fixed.
        pg.fill("[data-pseeds='0']", "1, 4"); pg.press("[data-pseeds='0']", "Tab"); assert pg.is_disabled("#be-save") and "Fix before saving" in pg.inner_text(".be-main")
        pg.click("#be-close"); pg.reload(); pg.wait_for_selector("[data-open]"); assert "Pool party" in pg.inner_text(".be-lib"), "the library is saved with the dynasty"
        # Listed as a format on Standings; the bracket sets the size.
        pg.goto(url + "#/standings/Big Ten"); pg.wait_for_selector("select[data-format='Big Ten']", state="attached")
        assert pg.locator("select[data-format='Big Ten'] option:checked").text_content().startswith("Pool party") and pg.is_disabled("select[data-size='Big Ten']")
        pg.goto(url + "#/standings/Big West"); pg.evaluate("document.querySelectorAll('details').forEach(d => d.open = true)"); pg.select_option("select[data-format='Big West']", "custom:b-old"); pg.wait_for_timeout(300)
        # Play it.
        pg.evaluate("""async () => { const v = document.querySelector('script[type=module]').src.split('?')[1]; const U = await import('./js/ui.js?' + v), L = await import('./js/league.js?' + v); L.simGames(U.S(), g => g.type === 'regular'); U.changed(); }""")
        pg.goto(url + "#/postseason/2016/conf"); pg.wait_for_selector("#ct-sim"); pg.screenshot(path=f"{OUT}/b2-before.png", full_page=True); pg.click("#ct-sim"); pg.wait_for_timeout(1500)
        pg.goto(url + "#/postseason/2016/conf"); card = pg.locator(".card", has_text="Big Ten Tournament").first; card.wait_for()
        assert card.locator(".cb-pool").count() == 2 and card.locator(".ev-champ").count() == 1 and card.evaluate("e => [...e.querySelectorAll('.bk-fit')].every(x => x.scrollWidth <= x.clientWidth + 1)") and "Pool party" in card.inner_text(), card.inner_text()[:300]
        card.screenshot(path=f"{OUT}/b3-pools.png"); pg.locator(".card", has_text="Big West Tournament").first.screenshot(path=f"{OUT}/b4-double.png")
        pg.goto(url + "#/brackets"); pg.locator("[data-open]", has_text="Pool party").click(); assert pg.is_disabled("[data-use='Big Ten']"), "locked once it has started"
        for w in (390, 768):
            pg.set_viewport_size({"width": w, "height": 850})
            for h in ("brackets", "postseason/2016/conf"):
                pg.goto(url + "#/" + h); pg.wait_for_timeout(400); assert pg.evaluate("document.documentElement.scrollWidth") <= w, (w, h, pg.evaluate("document.documentElement.scrollWidth"))
            pg.goto(url + "#/brackets"); pg.wait_for_timeout(200); pg.screenshot(path=f"{OUT}/b5-{w}.png")
        assert not errors, errors
        print("bracket builder ok")
finally:
    srv.terminate()
