"""Verify the generated local report with one Microsoft Edge tab. No network required."""
import csv,json
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent
data=json.loads((root/"grades.json").read_bytes())
rows=json.loads((root.parent/"first-pass"/"measured.json").read_bytes())["rows"]
assert len(list(csv.reader((root/"shots.csv").open(encoding="utf-8-sig"))))==169

def check(page):
    errors=[]
    page.on("pageerror",lambda exc:errors.append(str(exc)))
    page.set_default_timeout(6000)
    page.goto((root/"index.html").as_uri())
    query=page.locator
    assert query("#cases button").count()==16
    for group in dict.fromkeys(r["group"] for r in rows):
        query("#group").select_option(label=group)
        page.wait_for_function("document.querySelectorAll('#cases button').length===2")
        assert group in query("#focus").inner_text()
    query("#group").select_option(value="")
    page.wait_for_function("document.querySelectorAll('#cases button').length===16")
    count=0
    for i,r in enumerate(rows):
        k=r["id"]
        query("#cases button").nth(i).click()
        page.wait_for_function("k=>document.querySelector('#focus').textContent.startsWith(k)",arg=k)
        assert query("#ourTitle").inner_text()==r["title"]
        query("details:has(#script) summary").click()
        assert query("#script").inner_text()==r["script"]
        query("details:has(#script) summary").click()
        for j,f in enumerate(data[k]["stills"]):
            query("#samples button").nth(j).click()
            page.wait_for_function("f=>{const img=document.querySelector('#still');return img.src.endsWith(f+'.jpg')&&img.complete&&img.naturalWidth>0}",arg=f)
            assert query("#source").get_attribute("href").startswith("https://")
        assert query("#body tr").count()==r["shots"]
        if not r["ready"]:
            assert query("#failure").is_visible() and query("video").count()==0
            page.wait_for_function("document.querySelector('#media img').naturalWidth>0")
            continue
        page.wait_for_function("()=>{const v=document.querySelector('video');return v.readyState>=2&&Math.abs(v.duration-30)<.05}")
        assert data[k]["shots"][data[k]["beat"]-1][1]==query("#note").inner_text()
        for j,(_,note) in enumerate(data[k]["shots"]):
            query("#markers button").nth(j).click()
            page.wait_for_function("""note=>{
                const img=document.querySelector('#strip'),v=document.querySelector('video');
                return document.querySelector('#note').textContent===note&&img.complete&&img.naturalWidth===432&&
                       !v.seeking&&v.paused&&Math.abs(v.currentTime-shot.frames[1]/30)<.05
            }""",arg=note)
            count+=1
        query("#key").click()
        assert "关键镜" in query("#when").inner_text()
    assert count==168
    query("#plan").click()
    query("#solutions").wait_for()
    assert query("#totals tr").count()==6 and query("#steps article").count()==7
    for w in [390,768,1380]:
        page.set_viewport_size(dict(width=w,height=900))
        assert page.evaluate("document.body.scrollWidth")<=w
    query("#solutions a[href='#C1-6']").click()
    query("#casesView").wait_for()
    page.wait_for_function("()=>document.querySelector('video').readyState>=2")
    assert data["C1"]["shots"][5][1]==query("#note").inner_text()
    query("#loop").click()
    page.wait_for_function("!document.querySelector('video').paused")
    page.wait_for_function("document.querySelector('video').paused")
    assert page.evaluate("Math.abs(shot.end-document.querySelector('video').currentTime)<.1 && shot.index===6")
    query("#all").click()
    page.wait_for_function("shot.index===1&&document.querySelector('video').currentTime>.05")
    query("#key").click()
    query("#next").click()
    page.wait_for_function("cur.id==='C2'")
    query("#prev").click()
    page.wait_for_function("cur.id==='C1'")
    for w in [390,768,1380]:
        page.set_viewport_size(dict(width=w,height=900))
        assert page.evaluate("document.body.scrollWidth")<=w
    assert not errors,errors
    print("Passed 16 pairs, 8 filters, all stills, 168 seeks, failure evidence, playback, next/prev, plan and three widths")

with sync_playwright() as driver:
    browser=driver.chromium.launch(channel="msedge",headless=True,args=["--mute-audio"])
    page=browser.new_page(viewport=dict(width=1380,height=900))
    try:
        page.context.set_offline(True)
        check(page)
    finally:
        page.close()
        browser.close()
