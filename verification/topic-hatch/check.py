"""Offline state, timing, contact and catalogue tests for hatchlings."""
import json, math, os, hashlib, tempfile, subprocess, shutil
from pathlib import Path
from copy import deepcopy
from characters import resolve_cast
from story.mandarin import localize,visual_words,units,clauses
from story.planner import build
from story.hatch import direct_hatch

root=Path(__file__).resolve().parent
app=Path(os.environ.get('C09_APP','/app'))
stage=app/'vendor/engine/stage.cjs'
cast=deepcopy(resolve_cast(None))
cast['spec']['dialogue']=True

def read(path):
    return json.loads(path.read_bytes())

def probe(p,cfg,art=None):
    with tempfile.TemporaryDirectory() as work:
        tmp=Path(work)
        (tmp/'timeline.json').write_text(json.dumps(p))
        (tmp/'cast.json').write_text(json.dumps(cfg))
        if art:shutil.copytree(art,tmp/'backgrounds')
        subprocess.run(['node',stage,'--probe'],cwd=tmp,check=True,timeout=90)
        rows=read(tmp/'motion.json')['byShot']
    assert sum(r['frames'] for r in rows)==round(p['seconds']*30)
    max_birds=1
    for row,e,s in zip(rows,p['pov']['events'],p['shots'],strict=True):
        k=e['kind']
        assert row['view']==k and row['cameraFrames']==row['frames']>0
        assert row['maxGripError']<1 and row['maxFloorError']<1
        assert row['objectBottom']<690 and row['maxStep']<=48,row
        if k!='split':assert row.get('halves',0)==row['frames']*2*e['depth'],row
        if k in ('draw','discover','tap','crack','reveal','split','shells','lift'):
            assert row['peakBirds']==0
        if k in ('hatch','pet','nuzzle'):assert row['peakBirds']==1
        if k=='pet':assert row['petFrames']>0
        if k=='nuzzle':assert row['kisses']>0
        if k=='brood':max_birds=1+2*e['depth']
        assert row['peakBirds']<=max_birds
        if k=='rush':assert row['occluded']>0 and row['peakBirds']==max_birds
        if row['speaking']:assert not p.get('actionOnly') and row['talker']==s['speaker']
    return rows

def case(text,expected=None,bird='chick',who='lead',dialogue=True,**other):
    marks=[dict(word=w,a=i*.3+.01,b=i*.3+.29) for i,w in enumerate(units(text))]
    gloss,words=visual_words(marks,['scene']*len(list(clauses(marks))))
    p=build(gloss,words,seconds=math.ceil(len(marks)*.3+1),cast=cast)
    localize(p,marks,text,cast['spec']['voice'])
    p.update(other)
    base=deepcopy(p)
    direct_hatch(p,dialogue)
    if expected is None:
        assert p==base,text
        return
    d=p.get('pov',{})
    assert d.get('mode')=='hatch',text
    assert [e['kind'] for e in d['events']]==expected.split(),text
    assert d['presenter']==who and d['bird']==bird and d['layers']==expected.count('split')
    assert ''.join(c['text'] for c in p['captions'])==text
    probe(p,cast)
    print('PASS',who,bird,expected)

case('我在农场看见一颗鸡蛋。我捧起它。小鸡破壳了。','discover lift hatch',dialogue=False)
case('同学在树林里捡起一颗蛋。雏鸟伸出了头。她摸了摸它。','lift hatch pet','bird','guest')
case('我捧着一颗鸭蛋。小鸭探出头。它蹭了蹭我。','lift hatch nuzzle','duck')
case('我发现一颗大蛋。我剥了两层，拿起最小的蛋。小鸡孵出来了。其他壳里都钻出了小鸡。','discover split split lift hatch brood')
case('我发现一颗鸭蛋。轻轻敲了两下。蛋壳裂开。里面还有一颗蛋。我捧在手里。小鸭钻出来了。所有蛋壳都冒出了小鸭。它们围了过来。','discover tap split reveal lift hatch brood rush','duck')
case('我画出一颗巨蛋。剥开一层，里面又有一个小蛋。我托起它。小鸟破壳。它亲了我。我说：“你好呀！”','draw split reveal lift hatch nuzzle reply','bird')
for text in ['我想象自己捧着鸡蛋，小鸡钻了出来。','我捧起一颗蛋，小鸡没有破壳。','我煮了一颗鸡蛋，拿起来吃。','我捧着一颗蛋。朋友说：“小鸡孵出来了。”',
             '我把蛋拿起来，小乌龟钻出来了。','我拿起一个蛋糕，小鸡探出了头。','他和我捧起一颗蛋，小鸟破壳了。','我捧起两颗蛋。小鸭孵出来了。',
             '我捧着一颗蛋。小鸡和小鸭都钻出来了。','我捧起一颗蛋，小鸡探出头，我把它送给了别人。']:
    case(text)
for route in ('trajectory','support','memory','encounter','conversation','fixtures','disguise','pov','thoughts'):
    case('我在农场拿起一颗蛋。小鸡探出了头。',**{route:{'mode':'existing'}})
print('PASS 10 exclusions and 9 other routes')

# Loading a new plate should not require restarting a long-lived server.
import server
old=server.PLATE_CATALOG
try:
    with tempfile.TemporaryDirectory() as tmp:
        path=Path(tmp)/'places.json'
        server.PLATE_CATALOG=path
        path.write_text('{}')
        assert not server.allowed_plate('pond-day.img')
        path.write_text('{"pond":"scene"}')
        assert server.allowed_plate('pond-day.img') and server.allowed_plate('pond-night.img')
        assert not server.allowed_plate('pond-day.png') and not server.allowed_plate('pond-side.img')
        path.write_text('{}')
        assert not server.allowed_plate('pond-day.img')
finally:
    server.PLATE_CATALOG=old
print('PASS live scene catalogue')

# Verify the actual website export against all independent translations.
if (root/'after/runs').exists():
    movie,=(root/'after/runs').glob('*/film.mp4')
    p=read(movie.with_name('timeline.json'))
    report=read(movie.with_name('report.json'))
    assert report['sha256']==hashlib.sha256(movie.read_bytes()).hexdigest()
    assert report['frames']==900 and report['motion']['backgroundShots']==len(p['shots'])
    assert not report['warnings'] and not report['missingBackgrounds'],report
    assert ''.join(c['text'] for c in p['captions'])==movie.with_name('input.txt').read_text(encoding='utf8')
    for items,a,b in [(p['captions'],'a','b'),(p['shots'],'at','end')]:
        assert items[0][a]==0 and [s[b] for s in items]==[s[a] for s in items[1:]]+[30]
    saved=root/'after/replay'
    source=read(saved/'input.json')
    rows=probe(p,source['cast'],saved/'backgrounds')
    assert all(r['background']!='built-in' for r in rows)
    assert [r['view'] for r in rows if r['speaking']]==['reply']
    assert p['pov']['layers']==3 and p['pov']['bird']=='chick'
    assert max(r['peakBirds'] for r in rows)==7
    assert len(list((saved/'backgrounds').glob('*.img')))==1
    for img in (saved/'backgrounds').glob('*.img'):
        assert img.read_bytes()==(root/'revised/replay/backgrounds'/img.name).read_bytes()
    for version in ['before','trial','revised','after']:
        src=root/version/'replay'
        assert (src/'voice.wav').read_bytes()==(saved/'voice.wav').read_bytes()
        data=read(src/'input.json')
        assert data['text']==source['text'] and data['cast']==source['cast']
        marks=data['words']
        gloss,words=visual_words(marks,data['storyboard']['lines'])
        candidate=build(gloss,words,cast=data['cast'])
        localize(candidate,marks,data['text'],data['cast']['spec']['voice'])
        direct_hatch(candidate,True)
        assert candidate['pov']==p['pov'] and candidate['captions']==p['captions']
        assert [(s['at'],s['camera']) for s in candidate['shots']]==[(s['at'],s['camera']) for s in p['shots']]
    print('Website checks passed. Frames, foot samples, palm frames, pet frames, nuzzle frames, speaking frames',
          *(sum(r.get(k,0) for r in rows) for k in ('frames','feet','palmFrames','petFrames','kisses','speaking')))
    if (root/'action/film.mp4').exists():
        other=read(root/'action/timeline.json')
        assert other.pop('actionOnly') and other==p
        silent=read(root/'action/report.json')
        assert silent['sha256']==hashlib.sha256((root/'action/film.mp4').read_bytes()).hexdigest()
        assert not silent['warnings'] and not silent['levels']['speech']
        for r,orig in zip(read(root/'action/motion.json')['byShot'],rows,strict=True):
            assert r['speaking']==0 and r['peakBirds']==orig['peakBirds'] and r['frames']==orig['frames']
        print('Action-only scene timing and bird counts passed')
