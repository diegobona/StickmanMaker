"""Generate an offline viewer from the immutable first outputs. Does not render or call a provider."""
import csv, hashlib, json, statistics
from datetime import datetime,timedelta,timezone
from pathlib import Path
root=Path(__file__).resolve().parent
def read(path):
    return json.loads(path.read_bytes()) if path.exists() else {}
def sha(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def verify_captions(path,report,script):
    cues=path.read_text(encoding='utf-8-sig').strip().split('\n\n')
    assert len(cues)==report['captions']
    words=[]
    previous='00:00:00,000'
    for index,cue in enumerate(cues,1):
        number,clock,*text=cue.splitlines()
        start,end=clock.split(' --> ')
        assert int(number)==index and previous<=start<end<='00:00:30,000'
        previous=end
        words.extend(' '.join(text).split())
    assert ' '.join(words)==script

groups=['科普旁白','第一人称故事','双人对话','搞笑剧情反转','第一人称 POV 对话','内心独白','无对白动作喜剧','动作冒险与跑酷']
ledger=read(root/'ledger.json')
scripts=read(root/'stories.json')
notes=read(root/'observations.json')
bills=read(root/'bills.json')
freeze=read(root/'freeze.json')
rows=[]
cast=None
for key,(title,script) in scripts.items():
    folder=root/'runs'/key
    record=read(folder/'web.json')
    job=ledger.get(key,{})
    if record.get('state') not in ('ready','failed','rejected') or not job:continue
    assert record['engine']==freeze['sha'] and record['source']==sha(root/'stories.json')
    if job['state']!=record['state']:continue
    ready=record['state']=='ready'
    report=read(folder/'report.json')
    assert job['tries']==1 and (folder/'site.jpg').is_file()
    if ready:
        if not (folder/'film.mp4').exists():continue
        assert len(job['bytes'])==6
        for f,n in job['bytes'].items(): assert (folder/f).stat().st_size==n
        assert report['sha256']==sha(folder/'film.mp4')
        assert report['seconds']==30 and report['frames']==900 and min(report['levels'].values())>0
        verify_captions(folder/'captions.srt',report,script)
        timeline=read(folder/'timeline.json')
        assert ' '.join(w['w'] for w in timeline['words'])==script
        assert len(timeline['shots'])==report['shots']==record['shots']
        if cast is None:cast=report['cast']
        assert report['cast']==cast and cast['version']==2 and cast['spec']['dialogue']
    else:
        assert job['settlement']=='released' and not job['bytes'] and record['error']==job['error']
    provider=read(folder/'provider.json') or report.get('director',{})
    usage=provider.get('usage',{})
    if 'director' in report:assert report['director']['usage']==usage
    when=datetime.fromisoformat(record['started']).astimezone(timezone(timedelta(hours=8)))
    assert when.date().isoformat()=='2026-12-19' and when.weekday()==5
    if usage:
        assert provider['model']=='deepseek-flash'
        hit=usage.get('hit',0)
        assert 0<=hit<=usage['input']
        text_cost=round((hit*.02+usage['input']-hit+4*usage['output'])/1e6,8)
    else:text_cost=None
    imgs=job['images']
    img_cost=sum(bills.get(key,{}).get(str(im['slot']),im['estimated_micro_cny']/1e6) for im in imgs)
    sources=report.get('sceneSources',[])
    fallback=any(w['code']=='planner_fallback' for w in report.get('warnings',[]))
    plan='本地回退' if fallback else ('AI 分镜' if report.get('planner')=='structured' else ('本地分镜' if ready else '未完成'))
    rows.append(dict(id=key,title=title,group=groups[ord(key[0])-65],script=script,ready=ready,
      start=when.strftime('%H:%M:%S'),elapsed=record['seconds'],tries=job['tries'],spent=job['units'] if job['settlement']=='spent' else 0,
      error=record.get('error'),shots=record['shots'],usage=usage,plan=plan,reason=provider.get('error',''),llmMs=provider.get('ms'),
      scenes=sources,pictures=len(imgs),images=round(img_cost,8),text=text_cost,cost=round(img_cost+text_cost,8) if text_cost is not None else None,
      warnings=len(report.get('warnings',[])),guest=report.get('motion',{}).get('guestFrames',0),speaking=report.get('motion',{}).get('speakingFrames',0),
      note=notes.get(key,''),events=record['events']))
assert rows
ready=[x for x in rows if x['ready']]
total=round(sum(x['cost'] for x in rows if x['cost'] is not None),8)
missing=sum(r['cost'] is None for r in rows)
elapsed=[x['elapsed'] for x in rows]
full=len(rows)==16
assert len(set(x['id'] for x in rows))==len(rows)
if '--final' in __import__('sys').argv:
    assert full and len(ledger)==16 and not missing
    assert all(r['note'] and r['usage'] for r in rows)
    assert len(set(read(root/'runs'/r['id']/'web.json')['id'] for r in rows))==16
stats=dict(total=total,missing=missing,mean=statistics.mean(elapsed),median=statistics.median(elapsed),
  readyMean=statistics.mean(r['elapsed'] for r in ready),readyMedian=statistics.median(r['elapsed'] for r in ready),
  fallback=sum(r['plan']=='本地回退' for r in rows),ai=sum(r['plan']=='AI 分镜' for r in rows),
  shots=sum(r['shots'] for r in rows),images=sum(r['pictures'] for r in rows),spent=sum(r['spent'] for r in rows))
(root/'measured.json').write_text(json.dumps(dict(stats=stats,rows=rows),ensure_ascii=False,indent=2),encoding='utf8')
with (root/'costs.csv').open('w',encoding='utf-8-sig',newline='') as f:
    out=csv.writer(f)
    out.writerow(['编号','类型','标题','开始时间 UTC+8','状态','点击至反馈秒','队列尝试','测试额度秒','镜头数','分镜','异常','输入 token','输入命中','输出 token','分镜耗时 ms','文本估算元','生图请求','生图元','合计估算元','观察'])
    for r in rows:
        u=r['usage']
        out.writerow([r['id'],r['group'],r['title'],r['start'],'成功' if r['ready'] else r['error'],r['elapsed'],r['tries'],r['spent'],r['shots'],r['plan'],r['reason'],u.get('input'),u.get('hit'),u.get('output'),r['llmMs'],r['text'],r['pictures'],r['images'],r['cost'],r['note']])
print(len(rows),len(ready),stats)
payload=json.dumps(dict(rows=rows,stats=stats),ensure_ascii=False).replace('</','<\\/')
html=(root/'viewer-template.html').read_text('utf8').replace('__RESULTS__',payload)
tmp=root/'viewer.next'
tmp.write_text(html,encoding='utf8')
tmp.replace(root/'index.html')
