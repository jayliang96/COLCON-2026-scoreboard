"""Multi-device end-to-end tests: several browser tabs (board + referee phones) share a mock database."""
import asyncio, json, sys, time
from playwright.async_api import async_playwright

import os
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
MOCK = open(os.path.join(HERE, "mock.js")).read()
results = []
def check(cond, name, info=""):
    results.append((bool(cond), name, info))
    print(("PASS " if cond else "FAIL ") + name + (f"  [{info}]" if info else ""))

async def serve(route):
    path = route.request.url.split("colcon.test/")[1].split("#")[0] or "index.html"
    try:
        body = open(f"{ROOT}/{path}", "rb").read()
        ctype = "text/html" if path.endswith(".html") else "image/png" if path.endswith(".png") else "text/plain"
        await route.fulfill(status=200, body=body, content_type=ctype)
    except FileNotFoundError:
        await route.fulfill(status=404, body=b"")

async def device(ctx, hash_, w=390, h=844, pre=""):
    pg = await ctx.new_page()
    await pg.set_viewport_size({"width": w, "height": h})
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.add_init_script(pre + MOCK)
    await pg.goto(f"http://colcon.test/index.html#{hash_}")
    await pg.wait_for_function("document.getElementById('sync')&&document.getElementById('sync').className.includes('ok')", timeout=5000)
    pg._errs = errs
    return pg

async def db(pg):
    await pg.wait_for_timeout(50)
    return await pg.evaluate("JSON.parse(localStorage.getItem('__mockdb')||'{}')")

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        ctx = await br.new_context()
        await ctx.route("http://colcon.test/**", serve)
        await ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, body="", content_type="text/css"))

        boot = await device(ctx, "setup", 1280, 800)
        # seed team names through the real setup page
        for t, n in [("A1", "鐵牛"), ("A2", "骰子王"), ("A3", "夜貓"), ("A4", "小火箭")]:
            await boot.fill(f'input[data-team="{t}"]', n); await boot.press(f'input[data-team="{t}"]', "Tab")
        await boot.wait_for_timeout(600)
        d = await db(boot)
        check(d.get("event/cfg", {}).get("teams", {}).get("A4") == "小火箭", "S0 team names saved through setup page")

        # ---------- S1 rapid tapping on a phone; board follows ----------
        board = await device(ctx, "board", 1920, 1080)
        ref1 = await device(ctx, "ref-m01")
        w0 = await ref1.evaluate("window.__writes")
        for _ in range(12):
            await ref1.click('[data-act="st"][data-i="8"][data-d="1"]')      # HIGH 8-point: +18 each
        await ref1.wait_for_timeout(900)
        d = await db(ref1)
        check((d.get("sides/m01-b", {}).get("st", {}) or {}).get("8") == 12, "S1 12 rapid taps all stored", str(d.get("sides/m01-b", {}).get("st")))
        writes = await ref1.evaluate("window.__writes") - w0
        check(writes <= 6, "S1 taps are batched into few writes", f"{writes} writes for 12 taps")
        txt = await board.evaluate("document.querySelector('.pan.blk .big').textContent")
        check(txt == "216", "S1 board shows phone's score", txt)

        # ---------- S2 slow network: UI must not jump backwards while saving ----------
        await ref1.evaluate("window.__lat=450")
        seen = []
        for _ in range(6):
            await ref1.click('[data-act="st"][data-i="0"][data-d="1"]')
            seen.append(int(await ref1.evaluate("document.querySelectorAll('.sc .plus b')[6].textContent")))
            await ref1.wait_for_timeout(120)
        for _ in range(10):
            await ref1.wait_for_timeout(150)
            seen.append(int(await ref1.evaluate("document.querySelectorAll('.sc .plus b')[6].textContent")))
        check(all(b >= a for a, b in zip(seen, seen[1:])) and seen[-1] == 6, "S2 counter never goes backwards on a slow network", str(seen))
        await ref1.evaluate("window.__lat=30")

        # ---------- S3 two referees, one per side, at the same time ----------
        ref2 = await device(ctx, "ref-m01")
        await ref2.click('[data-act="side"][data-c="w"]')
        await asyncio.gather(*[ref1.click('[data-act="pk"]'), ref2.click('[data-act="rp"][data-n="5"]')])
        await ref1.wait_for_timeout(800)
        d = await db(ref1)
        check(d["sides/m01-b"]["pk"] == 1 and sum(d["sides/m01-w"]["rp"].values()) == 5, "S3 parallel edits on different sides both kept")
        txt2 = await ref2.evaluate("document.querySelectorAll('.seg button b')[0].textContent")
        check(txt2 == await ref1.evaluate("document.querySelectorAll('.seg button b')[0].textContent"), "S3 both phones show the same Black total", txt2)

        # ---------- S4 two referees on the SAME side (known risk) ----------
        await ref2.click('[data-act="side"][data-c="b"]')
        await ref2.wait_for_timeout(300)
        await asyncio.gather(ref1.click('[data-act="tw"][data-i="0"][data-k="2"]'), ref2.click('[data-act="tw"][data-i="1"][data-k="3"]'))
        await ref1.wait_for_timeout(900)
        d = await db(ref1)
        tw = d["sides/m01-b"]["tw"]
        both = tw["0"]["h"] == 2 and tw["1"]["h"] == 3
        check(both, "S4 simultaneous edits on the same side both kept", json.dumps(tw))

        # ---------- S5 timer: start on board, phone follows, phone pause reaches board ----------
        await board.keyboard.press(" ")
        await board.wait_for_timeout(4200)          # 3-2-1 lead + ~1 s
        bt = await board.evaluate("document.getElementById('btimer').textContent")
        pt = await ref1.evaluate("document.getElementById('clock').textContent")
        check(bt in ("2:59", "3:00") and bt in pt, "S5 phone clock matches board", f"board {bt} / phone {pt}")
        t0 = time.time()
        await ref1.click("#pzb")
        await board.wait_for_function("document.getElementById('btimer').className.includes('pause')", timeout=3000)
        check(time.time() - t0 < 1.5, "S5 phone pause reaches board quickly", f"{time.time()-t0:.2f}s")
        held = await board.evaluate("document.getElementById('btimer').textContent")
        await board.wait_for_timeout(1500)
        check(held == await board.evaluate("document.getElementById('btimer').textContent"), "S5 clock stays frozen while paused")
        await board.keyboard.press(" "); await board.wait_for_timeout(300)

        # reload the board mid-match: clock must continue, not restart
        before = await board.evaluate("document.getElementById('btimer').textContent")
        await board.reload(); await board.wait_for_function("document.getElementById('sync').className.includes('ok')")
        await board.wait_for_timeout(500)
        after = await board.evaluate("document.getElementById('btimer').textContent")
        check(after not in ("3:00",) and abs(int(before.split(":")[1]) - int(after.split(":")[1])) <= 2, "S5 board reload keeps match time", f"{before} -> {after}")

        # ---------- S6 a phone whose clock is 5 s fast ----------
        skew = await device(ctx, "ref-m01", pre="window.__skew=5000;")
        await skew.wait_for_timeout(3500)
        a = await board.evaluate("document.getElementById('btimer').textContent")
        b = await skew.evaluate("document.getElementById('clock').textContent")
        sec = lambda s: int(s.split(":")[-2][-1]) * 60 + int(s.split(":")[-1])
        check(abs(sec(a) - sec(b)) <= 1, "S6 phone with 5 s clock error is corrected", f"board {a} / skewed phone {b}")

        # ---------- S7 undo / confirm lock / cancel ----------
        tot = lambda: ref1.evaluate("document.querySelectorAll('.seg button b')[0].textContent")
        base = await tot()
        await ref1.click('[data-act="st"][data-i="2"][data-d="1"]'); await ref1.click('[data-act="st"][data-i="2"][data-d="1"]')
        await ref1.click('[data-act="undo"]'); await ref1.click('[data-act="undo"]')
        await ref1.wait_for_timeout(500)
        check(await tot() == base, "S7 two undos restore the score", f"{base} -> {await tot()}")
        await ref1.click('[data-act="done"]'); await ref1.wait_for_timeout(300)
        await ref1.click('[data-act="st"][data-i="2"][data-d="1"]'); await ref1.wait_for_timeout(400)
        check(await tot() == base, "S7 confirmed match is locked")
        await ref1.click('[data-act="done"]'); await ref1.wait_for_timeout(300)

        # ---------- S8 reveal mode across devices ----------
        await boot.goto("http://colcon.test/index.html#setup"); await boot.wait_for_timeout(600)
        await boot.click('[data-act="mode"][data-k="reveal"]'); await board.wait_for_timeout(1300)
        check(await board.evaluate("!document.querySelector('.ctl [data-act=mode]')"), "S8 mode switch lives in setup, not the timekeeper bar")
        hid = await board.evaluate("document.querySelector('.pan.blk .big').textContent")
        check(hid == "–", "S8 reveal mode hides the score on the board", hid)
        check((await ref1.evaluate("document.querySelectorAll('.seg button b')[0].textContent")) != "–", "S8 referee still sees the score")
        await ref1.click('[data-act="done"]'); await board.wait_for_timeout(1600)
        check("分數已確認" in await board.evaluate("document.querySelector('.mid').textContent"), "S8 board waits for Enter after confirmation")
        a_before = await board.evaluate("document.querySelector('.std tbody').textContent")
        await board.keyboard.press("Enter"); await board.wait_for_timeout(1500)
        a_mid = await board.evaluate("document.querySelector('.std tbody')?.textContent||''")
        await board.wait_for_timeout(8500)
        a_after = await board.evaluate("document.querySelector('.std tbody').textContent")
        check(a_after != a_before, "S8 standings update after the reveal", "")
        check(await board.evaluate("document.querySelector('.pan.blk .big').textContent") != "–", "S8 score shown after reveal")
        await boot.click('[data-act="mode"][data-k="live"]'); await board.wait_for_timeout(600)

        # ---------- S9 hostile team names ----------
        await boot.goto("http://colcon.test/index.html#setup"); await boot.wait_for_timeout(600)
        evil = '<img src=x onerror="window.__xss=1"><b>X</b>'
        await boot.fill('input[data-team="A2"]', evil); await boot.press('input[data-team="A2"]', "Tab")
        await boot.wait_for_timeout(600)
        for pg, h in [(board, "board"), (ref1, "ref"), (ref1, "stats"), (boot, "setup")]:
            await pg.evaluate(f"location.hash='{h}'"); await pg.wait_for_timeout(400)
        x = [await pg.evaluate("window.__xss||0") for pg in (board, ref1, boot)]
        check(x == [0, 0, 0], "S9 HTML in a team name is shown as text, never run", str(x))

        # ---------- S10 export / import round trip ----------
        await boot.evaluate("location.hash='setup'"); await boot.wait_for_timeout(400)
        exported = await boot.evaluate("document.getElementById('exp').value")
        await boot.click('[data-act="reset"]'); await boot.click('[data-act="reset2"]'); await boot.wait_for_timeout(1500)
        d = await db(boot)
        check(not any(k.startswith("sides/") for k in d), "S10 clear removes all scores")
        await boot.fill("#imp", exported); await boot.click('[data-act="imp"]'); await boot.wait_for_timeout(2500)
        await boot.evaluate("location.hash='ref'"); await boot.evaluate("location.hash='setup'"); await boot.wait_for_timeout(300)
        re = json.loads(await boot.evaluate("document.getElementById('exp').value"))
        ex = json.loads(exported)
        check(re["sides"] == ex["sides"] and re["meta"] == ex["meta"], "S10 import restores exactly what was exported")

        # ---------- S11 network drop while scoring ----------
        await ref1.evaluate("location.hash='ref-m02'"); await ref1.wait_for_timeout(300)
        await ref1.evaluate("window.__offline=true")
        await ref1.click('[data-act="pk"]'); await ref1.wait_for_timeout(2500)
        status = await ref1.evaluate("document.getElementById('sync').textContent")
        check(any(w in status for w in ("失敗","網路","連線中斷")), "S11 failed save is reported to the referee", status)
        await ref1.evaluate("window.__offline=false"); await ref1.wait_for_timeout(4000)
        d = await db(ref1)
        check(d.get("sides/m02-b", {}).get("pk") == 1, "S11 the edit made while offline reaches the database after reconnecting", str(d.get("sides/m02-b")))

        # ---------- S12 errors ----------
        errs = sum([pg._errs for pg in (boot, board, ref1, ref2, skew)], [])
        check(not errs, "S12 no JavaScript errors on any device", "; ".join(errs[:3]))
        await br.close()
    fails = [r for r in results if not r[0]]
    print(f"\nend-to-end: {len(results)-len(fails)} passed, {len(fails)} failed")
    sys.exit(1 if fails else 0)

asyncio.run(main())
