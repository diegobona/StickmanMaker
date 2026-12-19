"""Offline private and spoken turns, correction and prop checks. No model requests."""
from copy import deepcopy
import math, tempfile, json, os, subprocess, hashlib, shutil
from pathlib import Path
from characters import resolve_cast
from story.mandarin import clauses, units, speech_turns, localize, visual_words
from story.planner import build
from story.aside import direct_aside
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
            if s['camera'] in ('private','wish'):
                assert r['speaking']==0
                assert s['mode']=='thought'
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
    direct_aside(p,dialogue)
    assert ''.join(w['text'] for w in p['captions'])==text
    d=p.get('pov',{})
    if not expected:
        assert d.get('mode')!='aside',text
        return p
    assert d['mode']=='aside'
    assert all(s['at']<s['end'] and s['stop']>s['start'] for s in p['shots'])
    assert all(tr['b']<=v['a'] or tr['a']>=v['b'] for v in p['thoughts'] for tr in d['turns'])
    probe(p,cast)
    print(text,[s['camera'] for s in p['shots']])
    return d

sample='他指着桌上的那盒饼干，说：“这盒送你。”我心想：“太好了！”我脱口而出：“都是我的？”他问：“你说啥？”我连忙改口：“我分给大家！”'
d=test(sample)
assert d['prop']=='cookies' and d['correction'] and d['emotion']=='smile' and not d['tense']
d=test('同学问：“这本小说怎么样？”我心想：“我一点也不喜欢。”我笑着说：“挺好的。”')
assert d['prop']=='book' and d['place']=='school corridor' and not d['correction'] and d['emotion']=='worried'
d=test('我站在家里。她指着那瓶汽水，说：“想喝吗？”我心想：“太棒了，我最爱这个！”我说：“谢谢。”')
assert d['prop']=='drink' and d['point'] is not None and not d['gate'] and not d['tense']
d=test('他说：“今晚你留下值班。”我心里想：“太好了，终于清静了。”我说：“好吧。”')
assert not d['prop'] and not d['correction'] and not d['tense']
d=test('他关上铁门，说：“你就在这里等。”我心想：“糟了！”我说：“别关门。”')
assert d['gate'] is not None and d['tense'] and not d['prop']
d=test('她说：“这里没有薯片。”我暗想：“真想买包薯片。”我脱口而出：“我也没带。”她问：“什么？”我赶紧改口：“没什么！”')
assert not d['prop'] and d['correction']
for s in ('我想：“回家去吧。”他说：“我不去。”',
          '他问：“饿吗？”我说：“不饿。”',
          '他问：“饿吗？”我心想：“糟了。”',
          '我在看书。他心想：“太好了。”我说：“你怎么了？”',
          '她在电话里问：“你在哪？”我心想：“糟了。”我说：“家里。”',
          '他拿走那瓶汽水，说：“走吧。”我心想：“糟了。”我说：“好。”',
          '他问：“那袋薯片和这瓶汽水都要吗？”我心想：“太好了。”我说：“好。”',
          '他问：“喜欢吗？”我心想：“太好了。”我说：“喜欢。”他问：“还有呢？”我说：“没了。”',
          '他问：“你怎么了？”我心想：“还好。”我说：“我没事。”'):
    test(s,False)
for k in ('memory','trajectory','support','encounter','conversation','fixtures','disguise','pov'):
    test(sample,False,**{k:dict(mode='prior')})
test(sample,False,False)
print('PASS: 6 independent conversations, 9 exclusions, 8 existing routes and solo')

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
    assert {s.get('talker') for s in samples if s['speaking']}=={'lead','guest'}
    assert not any(c['text'].startswith('的') for c in plan['captions'])
    assert all(s['maxStep']<=48 for s in samples)
    assert all(r.get('talker')==s['speaker'] for r,s in zip(samples,plan['shots']) if r['speaking'])
    assert {s['view'] for s in samples} >= {'private','wish','detail','barrier','bolt','reply','doubleTake','recover','coverUp'}
    assert [r['handFrames'] for r in samples if r['view']=='coverUp'][0]>0
    assert [v['weekday']['label'] for v in plan['pov']['turns'] if v.get('weekday')]==['周二']
    print('Speaking', [(s['view'],s['talker'],s['speaking']) for s in samples if s['speaking']])
    final=read(replay/'input.json')
    for bg in (replay/'backgrounds').glob('*.img'):
        assert bg.read_bytes()==(root/'trial'/'replay'/'backgrounds'/bg.name).read_bytes()
    for version in ['before','trial','revised','after']:
        source=root/version/'replay'
        data=read(source/'input.json')
        assert final['text']==data['text'] and final['cast']==data['cast']
        # Short replies were voiced again in the final take. Hold word times fixed.
        data['words']=final['words']
        text,words=visual_words(data['words'],data['storyboard']['lines'])
        p=build(text,words,cast=data['cast'])
        localize(p,data['words'],data['text'],config['spec']['voice'])
        direct_aside(p,True)
        assert not any(w['code']=='approximate_gesture' and w['term']=='lock' for w in p['warnings'])
        assert p['pov']==plan['pov'] and p['captions']==plan['captions']
        assert [(s['camera'],s['at']) for s in p['shots']]==[(s['camera'],s['at']) for s in plan['shots']]
    print('Verified stage directions, captions and timings across saved translations')
