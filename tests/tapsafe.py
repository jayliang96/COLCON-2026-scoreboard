import asyncio,json,sys
from playwright.async_api import async_playwright
import os; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'e2e.py')).read().split('async def main')[0])
async def main():
  async with async_playwright() as p:
    br=await p.chromium.launch(executable_path=os.environ.get("CHROME") or None);ctx=await br.new_context()
    await ctx.route("http://colcon.test/**",serve);await ctx.route("https://fonts.googleapis.com/**",lambda r:r.fulfill(status=200,body="",content_type="text/css"))
    a=await device(ctx,"ref-m06");b=await device(ctx,"ref-m06");await b.click('[data-act="side"][data-c="w"]')
    lost=0
    for i in range(20):
      await a.evaluate("document.querySelector('[data-act=st][data-i=\"4\"][data-d=\"1\"]').scrollIntoView({block:'center'})");await a.wait_for_timeout(120)
      box=await a.evaluate("(()=>{const r=document.querySelector('[data-act=st][data-i=\"4\"][data-d=\"1\"]').getBoundingClientRect();return {x:r.x,y:r.y}})()")
      await a.mouse.move(box['x']+20,box['y']+20);await a.mouse.down()
      await b.click('[data-act="pk"]')               # other referee edits -> snapshot reaches phone A mid-tap
      await a.wait_for_timeout(250)
      await a.mouse.up();await a.wait_for_timeout(150)
    await a.wait_for_timeout(900)
    n=(await db(a)).get('sides/m06-b',{}).get('st',{}).get('4',0)
    print('taps registered',n,'/ 20');print('TAPSAFE','PASS' if n==20 else 'FAIL',a._errs+b._errs)
    await br.close();sys.exit(0 if n==20 else 1)
asyncio.run(main())
