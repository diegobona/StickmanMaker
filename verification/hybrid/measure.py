"""Audit outputs from the first pass. Does not invoke a model or renderer."""
from pathlib import Path
import json,hashlib,sys
from collections import Counter
root=Path(__file__).resolve().parent
def load(path):return json.loads(path.read_bytes())
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def norm(s):return ' '.join(s.split())
stories=load(root/'stories.json')
titles=load(root/'titles.json')
freeze=load(root/'frozen.json')
assert len(stories)==10 and set(titles)==set(stories)
assert sorted(Counter(t[0] for t in titles.values()).values())==[2]*5
assert len(set(stories.values()))==10
billing=load(root/'billing.json')
notes=load(root/'review.json') if (root/'review.json').exists() else {}
jobs=[]
cast=None
for name,text in stories.items():
    d=root/'runs'/name
    if not (d/'run.json').exists():continue
    job=load(d/'run.json')
    assert job['image']==freeze['engine']
    assert norm((d/'text.txt').read_text('utf8'))==text
    kinds=Counter(call['type'] for call in job['providerCalls'])
    assert kinds['text']<=1 and kinds['image']<=6
    cat,title=titles[name]
    row=dict(id=name,title=title,group=cat,seconds=job['elapsed'],state=job['state'],text=text,
             textCalls=kinds['text'],imageCalls=kinds['image'],units=job['debit'],error=job['error'])
    jobs.append(row)
    row['folder']='runs'
    if row['state']!='ready':
        assert row['units']==0
        if not (root/'recovered'/name/'report.json').exists():continue
        for key in ('voice.wav','input.json'):
            assert digest(d/key)==digest(root/'recovered'/name/key)
        row['folder']='recovered'
        d=root/'recovered'/name
        row['recoverySeconds']=load(d/'report.json')['elapsedSeconds']['qc']
    report=load(d/'report.json')
    plan=load(d/'timeline.json')
    assert job['debit']==(30 if row['state']=='ready' else 0)
    assert report['frames']==900 and report['seconds']==30
    assert digest(d/'film.mp4')==report['sha256']
    assert all(report['levels'][k]>.00001 for k in ('music','sound','speech'))
    assert len(plan['shots'])==report['shots']
    assert norm(' '.join(s['text'] for s in plan['shots']))==text
    assert norm(' '.join(s['text'] for s in plan['captions']))==text
    assert (d/'captions.srt').stat().st_size>0 and (d/'shots.jpg').stat().st_size>0
    assert all(0<=s['at']<s['end']<=30 for s in plan['shots'])
    if not cast:cast=report['cast']
    assert cast==report['cast']
    usage=report.get('director',{}).get('usage',{})
    cny=None
    if usage:
        hit=usage.get('hit',0)
        cny=round((usage['input']-hit+hit*.02+usage['output']*4)/1000000,8)
    matches=[e for e in billing['items'] if e['job']==name and e.get('settled') in ('settled','refunded')]
    bill=sum(e['cny'] for e in matches) if len(matches)==kinds['image'] else None
    row.update(sha256=report['sha256'],planner=report['planner'],usage=usage,textCny=cny,imageCny=bill,
               sources=report.get('sceneSources',[]),backgroundShots=report['motion']['backgroundShots'],warnings=report['warnings'],
               shots=[dict(at=round(s['at'],3),end=round(s['end'],3),line=s['text']) for s in plan['shots']])
    if name in notes:
        marks,note,focus=notes[name]
        assert set(marks)<=set('+~-') and len(marks)==len(row['shots']),(name,marks,len(row['shots']))
        row.update(note=note,focus=focus,marks=marks)
    print(name,report['planner'],len(row['shots']),job['elapsed'],kinds['image'],cny,bill)
(root/'measured.json').write_text(json.dumps(jobs,ensure_ascii=False,indent=2),encoding='utf8')
if '--final' in sys.argv:
    assert len(jobs)==10
    assert all('marks' in j for j in jobs if 'shots' in j)
    assert sum(j['imageCalls'] for j in jobs)+1<=10
    print('First pass',len(jobs),'ready',sum(j['state']=='ready' for j in jobs))
    print('Ratings',Counter(''.join(j.get('marks','') for j in jobs)))
    print('Seconds',sum(j['seconds'] for j in jobs)/len(jobs))
    print('LLM CNY',sum(j.get('textCny') or 0 for j in jobs))
    print('Images CNY',sum(j.get('imageCny') or 0 for j in jobs))
