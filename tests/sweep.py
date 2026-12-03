import asyncio,json,sys
from playwright.async_api import async_playwright
import os; exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'e2e.py')).read().split('async def main')[0])
async def main():
  async with async_playwright() as p:
    br=await p.chromium.launch(executable_path=os.environ.get("CHROME") or None);ctx=await br.new_context()
    await ctx.route("http://colcon.test/**",serve);await ctx.route("https://fonts.googleapis.com/**",lambda r:r.fulfill(status=200,body="",content_type="text/css"))
    errs=[];bad=[]
    for w,h in [(390,844),(768,1024),(1280,720),(1920,1080)]:
      pg=await device(ctx,"board",w,h)
      for hsh in ["board","ref","ref-m01","ref-m13","ref-m16","stats","setup"]:
        await pg.evaluate(f"location.hash='{hsh}'");await pg.wait_for_timeout(250)
        ov=await pg.evaluate("document.documentElement.scrollWidth>innerWidth+1")
        if ov:bad.append(f"{w}x{h} #{hsh} horizontal overflow")
      errs+=pg._errs
    print("pages/viewports swept: 28; JS errors:",errs[:3],"; layout problems:",bad)
    await br.close();sys.exit(1 if errs or bad else 0)
asyncio.run(main())
