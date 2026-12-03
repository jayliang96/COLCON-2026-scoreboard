"""Stress test: two referee phones tap random buttons for a long time while the network
randomly slows down and drops. At the end every device must agree with the database,
the database must agree with each phone, and no JavaScript error may occur."""
import asyncio, json, random, sys
from playwright.async_api import async_playwright
import os; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'e2e.py')).read().split('async def main')[0])
random.seed(11)
ACTS = ['[data-act="st"][data-d="1"]', '[data-act="st"][data-d="-1"]:not([disabled])', '[data-act="tw"]',
        '[data-act="rp"]', '[data-act="pk"]', '[data-act="f"][data-d="1"]', '[data-act="twclr"]', '[data-act="undo"]']

async def tap(pg):
    sel = random.choice(ACTS)
    els = await pg.query_selector_all(sel)
    if els:
        try: await random.choice(els).click(timeout=1500)
        except Exception: pass

async def main():
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None)
        ctx = await br.new_context()
        await ctx.route("http://colcon.test/**", serve)
        await ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, body="", content_type="text/css"))
        board = await device(ctx, "board", 1920, 1080)
        a = await device(ctx, "ref-m05"); b = await device(ctx, "ref-m05")
        await b.click('[data-act="side"][data-c="w"]')
        for step in range(220):
            if step % 40 == 0:                               # change network conditions
                lat = random.choice([20, 150, 600]); off = random.random() < .3
                for pg in (a, b): await pg.evaluate(f"window.__lat={lat};window.__offline={'true' if off else 'false'}")
            await tap(random.choice([a, b]))
            if step % 55 == 54:                              # occasionally swap which side each phone records
                for pg in (a, b): await pg.click(f'[data-act="side"][data-c="{random.choice("bw")}"]')
        for pg in (a, b): await pg.evaluate("window.__lat=20;window.__offline=false")
        await a.wait_for_timeout(14000)                       # let retries drain (max back-off 10 s)

        d = await db(a)
        def tot(pg): return pg.evaluate("[...document.querySelectorAll('.seg button b')].map(e=>e.textContent)")
        ta, tb = await tot(a), await tot(b)
        bb = await board.evaluate("[...document.querySelectorAll('.pan .big')].map(e=>e.textContent)")
        sync = [await pg.evaluate("document.getElementById('sync').className") for pg in (a, b)]
        print("phone A totals", ta, "| phone B totals", tb, "| board", bb, "| sync", sync)
        # recompute totals from the database with the page's own logic, in a fresh page
        fresh = await device(ctx, "ref-m05")
        tf = await tot(fresh)
        ok = ta == tb == tf and [x for x in bb] == [x.replace('.5', '.5') for x in tf] and all('ok' in s for s in sync)
        errs = board._errs + a._errs + b._errs + fresh._errs
        print("fresh device reading the database:", tf)
        print("JS errors:", errs[:3])
        print("STRESS", "PASS" if ok and not errs else "FAIL")
        await br.close()
        sys.exit(0 if ok and not errs else 1)
asyncio.run(main())
