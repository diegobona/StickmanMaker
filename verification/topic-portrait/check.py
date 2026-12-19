"""Run offline inside the local renderer environment. No provider requests."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib, json, math, os, shutil, subprocess
from characters import resolve_cast
from story.planner import build
from story.mandarin import units, clauses, visual_words, localize
from story.portrait import direct_portrait
from story.encounters import direct_encounters
from story.pov import direct_pov
stage=Path(os.environ.get('C09_APP','/app'))/'vendor/engine/stage.cjs'
cast=deepcopy(resolve_cast(None))
cast['spec']['dialogue']=True

def probe(plan,settings,art=None):
    with TemporaryDirectory() as work:
        f=Path(work)
        (f/'timeline.json').write_text(json.dumps(plan))
        (f/'cast.json').write_text(json.dumps(settings))
        if art is not None:shutil.copytree(art,f/'backgrounds')
        subprocess.run(['node',stage,'--probe'],cwd=f,timeout=90,check=True)
        samples=json.loads((f/'motion.json').read_bytes())['byShot']
        assert sum(v['frames'] for v in samples)==round(plan['seconds']*30)
        for shot,row in zip(plan['shots'],samples,strict=True):
            assert 0<row['frames']==row['cameraFrames']
            assert row['maxGripError']<1 and row['objectBottom']<690,row
            if shot['item']=='photo':assert shot['ownerAfter']==plan['pov']['viewer']
            if shot['item']=='camera':assert shot['ownerAfter']==plan['pov']['presenter']
            for who in ('lead','guest'):
                count=row.get(who+'Speaking',0)
                if count:
                    assert who==shot['performer']
                    assert any(r['role']==who and r['a']<shot['end'] and r['b']>shot['at']
                               for r in plan['pov']['turns'])
        return samples

def story(text,expected=True,dialogue=True,**existing):
    marks=[dict(word=w,a=i*.29+.01,b=(i+1)*.29) for i,w in enumerate(units(text))]
    lines=['Some words']*len(list(clauses(marks)))
    gloss,words=visual_words(marks,lines)
    p=build(gloss,words,seconds=math.ceil(len(marks)*.29+1),cast=cast)
    localize(p,marks,text,cast['spec']['voice'])
    p.update(existing)
    direct_encounters(p,dialogue)
    direct_pov(p,dialogue)
    direct_portrait(p,dialogue)
    d=p.get('pov',{})
    if not expected:
        assert d.get('mode')!='portrait',text
        return p
    assert d.get('mode')=='portrait' and not p.get('encounter'),text
    assert ''.join(v['text'] for v in p['captions'])==text
    assert any(s['camera']=='finder' and s['at']<=d['shutter']<s['end'] for s in p['shots'])
    assert all(e['cue']<e['response']<e['end']<=d['shutter'] for e in d['events'])
    assert all(s['at']<s['end'] and s['stop']>s['start'] for s in p['shots'])
    probe(p,cast)
    print(text,d['viewer'],[v['kind'] for v in d['events']])
    return d

one='我拿起相机。我说：“头向右歪一点。”朋友问：“这样？”我按下快门。'
d=story(one)
assert d['viewer']=='guest' and d['events'][0]['angle']<0 and d['show'] is None and d['click'] is None
d=story('照相馆里，摄影师说：“请歪头。”我说：“好。”他又说：“再来一点。”他举起相机。咔擦！')
assert d['events'][1]['angle']>d['events'][0]['angle']>0
assert d['place']=='portrait studio' and not d['tie']
d=story('教室里，他举起相机。他说：“下巴抬高。”我说：“行。”他说：“笑一个！”咔嚓！我看着照片。')
assert d['events'][0]['chin']>0 and d['events'][1]['kind']=='smile' and d['place']=='portrait hall'
assert d['show']>d['shutter'] and d['rotation'] is None
d=story('她拿着相机。她说：“头往左歪。”我问：“够吗？”她说：“回正。”她按下快门。我把照片转了半圈。')
assert d['events'][-1]['angle']==0 and abs(d['degrees'])==180
d=story('同学举起相机。同学说：“头向右偏一点。”我说：“好的。”咔嚓！我拿起照片。我顺时针转了九十度。')
assert d['degrees']==90 and d['events'][0]['angle']<0
d=story('我在学校拍毕业照。他说：“低头。”我说：“好。”他举起相机。咔嚓！')
assert d['events'][0]['chin']<0
for s in ('我拿起手机自拍。我说：“笑一个！”咔嚓！',
          '我没有举起相机。我说：“歪头。”她说：“好。”咔嚓！',
          '他举起相机。他说：“别歪头。”我说：“好。”咔嚓！',
          '她说：“你把相机拿来，头往左歪。”我说：“好。”咔嚓！',
          '他说：“头歪一点。”我说：“好。”她举起相机。',
          '我拿着相机。她说：“头往左歪。”我说：“好。”咔嚓！',
          '我拿着相机拍风景。我说：“笑一个。”咔嚓！',
          '他举起相机。他说：“头向左歪。”我说：“好。”咔嚓！咔嚓！',
          '我摆弄领带。他说：“低头。”我问：“为什么？”'):
    story(s,False)
for key in ('memory','support','trajectory','fixtures','disguise','conversation'):
    story(one,False,**{key:True})
story(one,False,False)
assert story('老师举起词卡，问：“这两个字怎么念？”我说：“星星。”',False)['pov']['events'][0]['printed']=='星星'
print('Passed 6 independent scripts, 9 exclusions, 7 existing routes and solo mode')

# Verify the raw UI export and the actual timed requests, without contacting
# any provider. The viewer and actor in the printed photograph cannot speak.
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
    assert all(not r['speaking'] for r in samples if r['view'] in ('print','inspect'))
    print('Speech frames', {actor:sum(s.get(actor+'Speaking',0) for s in samples)
                            for actor in ('lead','guest')})
    for version in ['before','trial','after']:
        source=root/version/'replay'
        assert (source/'voice.wav').read_bytes()==(replay/'voice.wav').read_bytes()
        data=read(source/'input.json')
        text,words=visual_words(data['words'],data['storyboard']['lines'])
        p=build(text,words,cast=data['cast'])
        localize(p,data['words'],data['text'],config['spec']['voice'])
        direct_encounters(p,True)
        direct_pov(p,True)
        direct_portrait(p,True)
        assert p['pov']==plan['pov'] and p['captions']==plan['captions']
        assert [(s['camera'],s['at']) for s in p['shots']]==[(s['camera'],s['at']) for s in plan['shots']]
    print('Verified stage directions, captions and audio across saved translations')
