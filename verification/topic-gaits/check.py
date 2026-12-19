"""Offline tests for moving contact, role swaps, occlusion, and unsupported input."""
from copy import deepcopy
from pathlib import Path
import hashlib,json,math,os,shutil,subprocess,tempfile
from characters import resolve_cast
from story.mandarin import localize,visual_words,units,clauses
from story.planner import build
from story.gaits import direct_gaits

root=Path(__file__).resolve().parent
stage=Path(os.environ.get('C09_APP','/app'))/'vendor/engine/stage.cjs'
cast=deepcopy(resolve_cast(None))
cast['spec']['dialogue']=True

def read(p):
    return json.loads(p.read_bytes())

def probe(plan,config,art=None):
    with tempfile.TemporaryDirectory() as work:
        tmp=Path(work)
        (tmp/'timeline.json').write_text(json.dumps(plan))
        (tmp/'cast.json').write_text(json.dumps(config))
        if art:shutil.copytree(art,tmp/'backgrounds')
        subprocess.run(['node',stage,'--probe'],cwd=tmp,check=True,timeout=90)
        rows=read(tmp/'motion.json')['byShot']
    assert sum(s['frames'] for s in rows)==round(plan['seconds']*30)
    last=0
    for r,v,s in zip(rows,plan['pov']['events'],plan['shots'],strict=True):
        assert abs(v['offset']-last)<1e-5
        last+=(v['end']-v['at'])*v['step']*v['rate']
        assert r['cameraFrames']==r['frames']>0 and r['view']==v['kind']
        assert r['maxGripError']<1 and r['maxFloorError']<1 and r.get('maxSlip',0)<.04,r
        assert r['objectBottom']<=690 and r['maxStep']<48,r
        if r['view']=='empty':
            assert not r['poses'] and not r['speaking'] and r['phaseEnd']>r['phaseStart']
        else:assert r.get('supportPairs',0)>0,r
        if r['view']=='invert':assert r.get('palmContacts',0)>0 and not r.get('shoeContacts')
        if r['view']=='crawl':assert r.get('palmContacts',0)>0 and r.get('shoeContacts',0)>0
        if r['view']=='carry':assert r['seatFrames']==r['frames'] and r['maxSeatError']<1
        if r['speaking']:assert not plan.get('actionOnly') and r['talker']==s['speaker']
    return rows

def check(script,expect,who=None,dialogue=True,**existing):
    words=[dict(word=w,a=i*.3+.01,b=i*.3+.29) for i,w in enumerate(units(script))]
    text,translated=visual_words(words,['test scene']*len(list(clauses(words))))
    p=build(text,translated,seconds=math.ceil(len(words)*.3+1),cast=cast)
    localize(p,words,script,cast['spec']['voice'])
    p.update(existing)
    direct_gaits(p,dialogue)
    assert ''.join(v['text'] for v in p['captions'])==script
    if not expect:
        assert p.get('pov',{}).get('mode')!='gaits',script
        return
    assert p['pov']['mode']=='gaits'
    ev=p['pov']['events']
    assert [r['kind'] for r in ev]==expect,(script,ev)
    if who:assert [r['actor'] for r in ev]==who
    probe(p,cast)
    print('tested',expect)

sample='我在跑步机上正常走，然后踮起脚尖，最后开始冲刺。'
check(sample,['walk','toe','run'],dialogue=False)
check('同学在走步机上慢走。我在上面爬行。她用双手走。',['walk','crawl','invert'],['guest','lead','guest'])
check('他在跑步机上昂首阔步。我横向走。他拖着脚。',['stride','side','slump'],['guest','lead','guest'])
check('我在健步机上蹦蹦跳跳。我踮起脚尖，忽然消失。纸箱自己走了。',['skip','toe','empty','box'])
check('跑步机上我顶着足球走。朋友骑在我肩膀上。我喊：“慢点！”',['balance','carry'],['lead','guest'])
check('我在跑步机上潜行，接着倒立，然后向前走。',['creep','invert','walk'])
for s in ('我在公园慢走，接着冲刺。','我在跑步机上慢走。',
          '我在跑步机上没有倒立，只是慢走。','我说：“跑步机上倒立，再横着走。”',
          '我在跑步机上慢走，朋友说：“我能倒立。”','我在跑步机上慢走，下了跑步机开始冲刺。',
          '如果我在跑步机上正常走，再快跑呢？','我们在两台跑步机上冲刺，接着慢走。',
          '我在跑步机上正常走。他心想：“试试倒立。”我快跑。'):
    check(s,[])
for route in ('trajectory','support','memory','encounter','conversation','fixtures','disguise','pov'):
    check(sample,[],**{route:{'mode':'existing'}})
check('我在跑步机上慢走，朋友接着冲刺。',[],dialogue=False)
print('PASS six gait combinations, nine exclusions, eight other routes, solo')

# Pin the UI export, including its actual track clock and caption timings.
if (root/'after/runs').exists():
    movie,=(root/'after/runs').glob('*/film.mp4')
    plan=read(movie.with_name('timeline.json'))
    report=read(movie.with_name('report.json'))
    assert report['sha256']==hashlib.sha256(movie.read_bytes()).hexdigest()
    assert report['frames']==900 and not report['missingBackgrounds']
    # Original web receipt predates the overlap check for a drawn cardboard box.
    assert all(w['code']=='material_unclear' and w['term']=='cardboard' for w in report['warnings'])
    assert ''.join(c['text'] for c in plan['captions'])==movie.with_name('input.txt').read_text(encoding='utf-8')
    assert [s['end'] for s in plan['shots']]==[s['at'] for s in plan['shots'][1:]]+[30]
    assert [s['b'] for s in plan['captions']]==[s['a'] for s in plan['captions'][1:]]+[30]
    src=root/'after/replay'
    rows=probe(plan,read(src/'cast.json'),src/'backgrounds')
    assert len(rows)==14
    assert all(s['background']!='built-in' for s in rows)
    assert [s['view'] for s in rows if s['speaking']]==['carry']
    final=plan['pov']['events'][-1]
    assert final['brake']['b']<plan['seconds']
    assert abs(rows[-1]['phaseEnd']-final['offset']-final['step']*final['brake']['steps'])<.01
    print('frames, shoes, hands, contact pairs, seats, open mouth',
          *(sum(r.get(k,0) for r in rows) for k in ('frames','shoeContacts','palmContacts','supportPairs','seatFrames','speaking')))
    for img in (src/'backgrounds').glob('*.img'):
        assert img.read_bytes()==(root/'trial'/'replay'/'backgrounds'/img.name).read_bytes()
    final_input=read(src/'input.json')
    for version in ['before','trial','after']:
        data=read(root/version/'replay'/'input.json')
        assert data['text']==final_input['text'] and data['cast']==final_input['cast']
        marks=final_input['words']
        gloss,words=visual_words(marks,data['storyboard']['lines'])
        p=build(gloss,words,cast=data['cast'])
        localize(p,marks,data['text'],data['cast']['spec']['voice'])
        # Unrelated material warnings must survive, even if the same prop
        # is drawn later or a different material is mentioned at that time.
        folded=deepcopy(p)
        at=next(e['at'] for e in plan['pov']['events'] if e['kind']=='box')
        overlap=next(i for i,s in enumerate(p['shots'],1) if s['at']<=at<s['end'])
        other=[dict(shot=1,code='material_unclear',term='cardboard'),
               dict(shot=overlap,code='material_unclear',term='glass')]
        folded['warnings']=list(other)
        direct_gaits(folded,True)
        assert folded['warnings']==other and folded['pov']==plan['pov']
        direct_gaits(p,True)
        assert not p['warnings'],p['warnings']
        assert p['pov']==plan['pov'] and p['captions']==plan['captions']
        assert [(s['camera'],s['at']) for s in p['shots']]==[(s['camera'],s['at']) for s in plan['shots']]
    print('Same movements and captions for saved glosses at fixed timings')
    if (root/'action/film.mp4').exists():
        clean=read(root/'action/timeline.json')
        assert clean.pop('actionOnly') and not clean['warnings']
        assert clean=={**plan,'warnings':[]}
        a=read(root/'action/report.json')
        assert a['levels']['speech']==0 and a['frames']==900 and not a['warnings']
        assert a['sha256']==hashlib.sha256((root/'action/film.mp4').read_bytes()).hexdigest()
        assert all(r['speaking']==0 for r in read(root/'action/motion.json')['byShot'])
        print('Second cut without speech or text, matching stage timings')
