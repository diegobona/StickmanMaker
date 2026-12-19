"""One Edge tab. Submit through the creator UI, one click per text. Never auto-resubmit."""
import json,time,sys,hashlib
from datetime import datetime,timezone
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(sys.argv[2]).resolve() if len(sys.argv)>2 else Path(__file__).resolve().parent
origin='http://127.0.0.1:'+str(int(sys.argv[3]) if len(sys.argv)>3 else 5215)
scripts=(root/'stories.json').read_bytes()
stories=json.loads(scripts)
digest=lambda raw:hashlib.sha256(raw).hexdigest()
assert len(stories)==1 and all(60<=len(s.split())<=85 or 95<=sum('一'<=c<='\u9fff' for c in s)<=148 for _,s in stories.values())
root=root/sys.argv[1]
engine=json.loads((root/'freeze.json').read_bytes())['sha']
now=lambda:datetime.now(timezone.utc).isoformat()
def save(d,result):
    (d/'web.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),encoding='utf8')

def export(page,d,job):
    assert job['state']=='ready'
    for name in ('report.json','timeline.json','shots.jpg','cover.jpg','captions.srt','film.mp4'):
        path=job['links'][name]
        assert path.startswith('/api/stickman/jobs/'+job['id']+'/asset?') or path.startswith(origin+'/api/stickman/jobs/'+job['id']+'/asset?')
        if path.startswith('/'):path=origin+path
        res=page.request.get(path,timeout=60000,max_redirects=0)
        assert res.ok,(name,res.status)
        (d/name).write_bytes(res.body())
        res.dispose()
    report=json.loads((d/'report.json').read_bytes())
    assert report['sha256']==digest((d/'film.mp4').read_bytes())
    print(d.name,'exported',report['frames'],report['planner'],report.get('sceneSources'),flush=True)

def run(page):
    page.goto(origin+'/',wait_until='domcontentloaded')
    page.get_by_role('button',name='使用本地测试账户').click(timeout=20000)
    area=page.locator('textarea')
    area.wait_for(timeout=12000)
    page.locator('.sm summary').first.wait_for()
    assert 'v2' in page.locator('.sm summary').first.inner_text()
    assert page.get_by_label('在双人交谈的镜头中加入配角').is_checked()
    submit=page.get_by_role('button',name='生成 30 秒视频')
    for code,(title,text) in stories.items():
        source=digest(text.encode('utf8'))
        d=root/'runs'/code
        if d.exists():
            stored=json.loads((d/'web.json').read_bytes())
            assert stored['source']==source and stored['engine']==engine and stored['state'] in ('ready','failed','rejected')
            if stored['state']=='ready':assert (d/'film.mp4').exists()
            continue
        if (root/'pause').exists():break
        area.fill(text)
        assert area.input_value()==text
        page.wait_for_timeout(400)
        if submit.is_disabled():
            print(code,'disabled',page.locator('.sm-grid section').first.inner_text()[:220],flush=True)
            break
        d.mkdir(parents=True,exist_ok=False)
        stamp={'code':code,'engine':engine,'source':source,'started':now(),'state':'click','events':[]}
        (d/'input.txt').write_text(text,encoding='utf8')
        save(d,stamp)
        start=time.perf_counter()
        elapsed=lambda:round(time.perf_counter()-start,3)
        print(code,'click',stamp['started'],flush=True)
        with page.expect_response(lambda r:r.url==origin+'/api/stickman/create' and r.request.method=='POST',timeout=20000) as pending:
            submit.click()
        response=pending.value
        body=response.json()
        assert response.request.post_data_json=={'text':text,'characterVersion':2}
        if not response.ok:
            stamp.update(state='rejected',error=body.get('error'),seconds=elapsed())
            save(d,stamp)
            break
        stamp.update(id=body['id'],state='created',createdAfter=elapsed())
        save(d,stamp)
        url=origin+'/api/stickman/jobs/'+body['id']
        while elapsed()<960:
            detail=page.wait_for_event('response',predicate=lambda r:r.url==url and r.status==200,timeout=60000).json()
            assert detail['script']==text and detail['characterVersion']==2
            state=detail['state']
            stage=detail.get('stage') if state=='rendering' else state
            if not stamp['events'] or stage!=stamp['events'][-1][1]:
                stamp['events'].append([elapsed(),stage])
                save(d,stamp)
                print(code,stage,elapsed(),flush=True)
            if state in ('failed','ready','cancelled'):
                tag={'ready':'已完成','failed':'失败','cancelled':'已取消'}[state]
                page.locator('p[role="status"]').filter(has_text=tag).first.wait_for(timeout=5500)
                stamp.update(state=state,error=detail.get('error'),seconds=elapsed(),finished=now(),shots=len(detail['shots']))
                save(d,stamp)
                page.wait_for_timeout(400)
                page.screenshot(path=d/'site.jpg',quality=80,full_page=True)
                if state=='ready':
                    export(page,d,detail)
                elif detail.get('error') not in ('container_409','container_422'):
                    print('infrastructure issue, stopping',detail.get('error'),flush=True)
                    return
                break
        else:raise TimeoutError(code)
        page.wait_for_timeout(700)

with sync_playwright() as driver:
    browser=driver.chromium.launch(channel='msedge',headless=True,args=['--mute-audio'])
    page=browser.new_page(viewport={'width':1320,'height':950})
    try:run(page)
    finally:
        page.close()
        browser.close()
