"""Offline monologue, event isolation and fresh-cast checks. No model requests."""
from copy import deepcopy
import math, tempfile, json, os, subprocess, hashlib, shutil
from pathlib import Path
from characters import resolve_cast
from story.mandarin import clauses, units, speech_turns, localize, visual_words
from story.planner import build
from story.reflection import direct_reflection
stage=Path(os.environ.get('C09_APP','/app'))/'vendor/engine/stage.cjs'
cast=deepcopy(resolve_cast(None))
cast['spec']['dialogue']=True

def probe(p,settings,art=None):
    with tempfile.TemporaryDirectory() as work:
        path=Path(work)
        (path/'timeline.json').write_text(json.dumps(p))
        (path/'cast.json').write_text(json.dumps(settings))
        if art:shutil.copytree(art,path/'backgrounds')
        subprocess.run(['node',stage,'--probe'],cwd=path,check=True,timeout=90)
        rows=json.loads((path/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==round(p['seconds']*30)
        for r,s in zip(rows,p['shots'],strict=True):
            assert r['maxGripError']<=1 and r['maxFloorError']<=1,r
            assert r['frames']>0 and r['frames']==r['cameraFrames']
            assert r.get('thoughtMouth',0)==0
            assert r.get('innerFaces',0)>=r.get('innerFrames',0)
            assert r['objectBottom']<690,r
            if s['camera']=='dream':
                assert r['speaking']==0
                assert s['mode']=='imagination'
            if s['speaker']=='none':assert not r['speaking'],r
            if r['speaking']:assert s['speaker'] in ('guest','lead')
        expected=sum(any(v['a']<=i/30<v['b'] for v in p['thoughts']) for i in range(round(p['seconds']*30)))
        assert sum(v.get('innerFrames',0) for v in rows)==expected>0
        print('checked',len(rows),'shots,',expected,'inner frames')
        return rows

def test(text,expected=True,dialogue=True,**existing):
    marks=[dict(word=w,a=i*.31+.01,b=i*.31+.29) for i,w in enumerate(units(text))]
    g,t=visual_words(marks,['A short phrase']*len(list(clauses(marks))))
    p=build(g,t,seconds=math.ceil(len(marks)*.31+1),cast=cast)
    localize(p,marks,text,cast['spec']['voice'])
    p.update(existing)
    direct_reflection(p,dialogue)
    assert ''.join(w['text'] for w in p['captions'])==text
    d=p.get('pov',{})
    if not expected:
        assert d.get('mode')!='reflection',text
        return p
    assert d['mode']=='reflection'
    assert all(s['at']<s['end'] and s['stop']>s['start'] for s in p['shots'])
    assert all(not(v['a']<=tr['a']<v['b']) for v in p['thoughts'] for tr in d['turns'])
    probe(p,cast)
    print(text,[s['camera'] for s in p['shots']])
    return d

sample='我捧着奖牌回家。妈妈问：“怎么才第三？”我低下头，暗想：“要是得了第一，她会抱我吗？”妈妈走了。'
d=test(sample)
assert d['rank']==3 and d['wishes'][0]['rank']==1 and d['wishes'][0]['who']=='mother'
assert not set(v['kind'] for v in d['events']) & {'win','hug','memorial'}
d=test('我跑回家。爸爸蹲下来，抱住我。他说：“你很棒。”我在心里说：“真暖和。”')
assert not d['prop'] and d['loss'] is None and d['turns'][0]['person']=='father'
d=test('我捧着一束花来到父亲的墓前。我心想：“爸，春天来了。”')
assert d['prop']=='flower' and d['loss'] is not None
d=test('小时候，我拿着奖杯。老师看了看我。我低头默念：“我还会努力。”多年后，我终于夺得冠军。')
assert d['events'][-1]['rank']==1 and d['people']==['mentor'] and d['child']
d=test('我带着银牌回家。妈妈抱住我。我心里想：“我做到了。”爸爸说：“真棒！”')
assert d['people']==['mother','father'] and d['rank']==2 and d['turns'][0]['person']=='father'
d=test('我拿着奖杯。爸爸看了看我。我说：“我尽力了。”我低下头，心里问：“我做错了吗？”')
assert d['turns'][0]['person']=='lead'
for s in ('我心想：“如果爸爸抱住我，我就去拿奖杯。”',
          '我没有拿到奖牌。妈妈走了。我心想：“下次再试。”',
          '我拿着奖杯。爸爸走了。我说：“再见！”',
          '我在街上，心想：“他为什么没来？”',
          '我拿着手机，妈妈抱住我。我心想：“好开心。”',
          '他给我看照片。我心想：“快门真响。”',
          '我捧着奖牌。爸爸没走。我心想：“好多了。”',
          '我拍了一张奖杯的照片。她说：“好看。”'):
    test(s,False)
for k in ('memory','trajectory','support','encounter','conversation','fixtures','disguise'):
    test(sample,False,**{k:True})
test(sample,False,False)
assert [v[-1] for v in speech_turns('我心想：“要说吗？”我说：“你好。”她说：“你好。”')]==['thought','lead','guest']
print('PASS: 6 narratives, 8 exclusions, 7 other routes, solo and speech ownership')


# Verify the actual website movie and three model responses offline.
root=Path(__file__).resolve().parent
if (root/'after'/'runs').exists():
    movie,=(root/'after'/'runs').glob('*/film.mp4')
    def read(path):
        return json.loads(path.read_bytes())
    report=read(movie.with_name('report.json'))
    plan=read(movie.with_name('timeline.json'))
    assert report['sha256']==hashlib.sha256(movie.read_bytes()).hexdigest()
    assert report['frames']==900 and report['missingBackgrounds']==[] and not report['warnings']
    assert ''.join(c['text'] for c in plan['captions'])==movie.with_name('input.txt').read_text(encoding='utf8')
    assert all(0<=v['a']<v['b']<=plan['seconds'] for v in plan['captions'])
    assert [s['end'] for s in plan['shots']]==[s['at'] for s in plan['shots'][1:]]+[30]
    replay=root/'after'/'replay'
    config=read(replay/'cast.json')
    samples=probe(plan,config,replay/'backgrounds')
    assert [s.get('talker') for s in samples if s['speaking']]==['father','mother']
    assert not any(s.get('thoughtMouth') for s in samples)
    assert all(s['maxStep']<=48 for s in samples)
    assert [(s['view'],s['ranks']) for s in samples if s['view'] in ('dream','exit','embrace','award','keep')]==[
        ('dream',[1]),('exit',[2]),('embrace',[2]),('award',[1]),('keep',[1])]
    print('Speaking',[(s['talker'],s['speaking']) for s in samples if s['speaking']])
    for version in ['before','trial','after']:
        source=root/version/'replay'
        assert (source/'voice.wav').read_bytes()==(replay/'voice.wav').read_bytes()
        data=read(source/'input.json')
        text,words=visual_words(data['words'],data['storyboard']['lines'])
        p=build(text,words,cast=data['cast'])
        localize(p,data['words'],data['text'],config['spec']['voice'])
        direct_reflection(p,True)
        assert p['pov']==plan['pov'] and p['captions']==plan['captions']
        assert [(s['camera'],s['at']) for s in p['shots']]==[(s['camera'],s['at']) for s in plan['shots']]
    print('Verified stage directions, captions and audio across saved translations')
