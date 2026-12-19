"""Offline bilingual checks for role reversal, optional events and negatives."""
import os,json,math,subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from copy import deepcopy
from characters import resolve_cast
from story.planner import build
from story.mandarin import units,localize,visual_words
from story.encounters import direct_encounters,validate_encounters

cast=deepcopy(resolve_cast(None))
cast['spec']['dialogue']=True
stage=Path(os.environ.get('C09_APP','/app'))/'vendor/engine/stage.cjs'

def story(text,gloss=None,dialogue=True):
    words=units(text) if gloss else text.split()
    marks=[dict(word=w,a=.34*i+.02,b=.34*i+.32) for i,w in enumerate(words)]
    script,when=visual_words(marks,gloss) if gloss else (text,marks)
    p=build(script,when,seconds=math.ceil(len(marks)*.34+.8),cast=cast)
    if gloss:
        localize(p,marks,text,cast['spec']['voice'])
        assert ''.join(x['text'] for x in p['captions'])==text
    direct_encounters(p,dialogue)
    return p

def render(p):
    with TemporaryDirectory() as tmp:
        d=Path(tmp)
        (d/'timeline.json').write_text(json.dumps(p))
        (d/'cast.json').write_text(json.dumps(cast))
        subprocess.run(['node',stage,'--probe'],cwd=d,check=True,timeout=60)
        rows=json.loads((d/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==round(p['seconds']*30)
        assert all(r['maxFloorError']<2 and r['maxGripError']<2 and r['objectBottom']<690 for r in rows)
        return rows

for text,gloss,checks in [
    ('在医院，她向前走。我跟着她来到门口。三分钟后，她走出来。我还在原地等着。',
     ['At the hospital','She walked ahead','I followed her to the door','Three minutes later','She came out','I was still waiting'],
     dict(follower='lead',waiter='lead',waitMinutes=3)),
    ('在书桌前，他写作业。我举起手机，镜头对着他。我拍下他的笑容。',
     ['At the desk','He was writing','I raised my phone','The camera faced him','I snapped his smile'],
     dict(cameraOwner='lead',subject='guest')),
    ('My sister followed me to the door. Ten minutes later I opened the door. She was still waiting outside.',
     None,dict(follower='guest',waiter='guest',waitMinutes=10)),
    ('I was drawing at my desk. My friend raised her camera at me. I realized she was taking a picture.',
     None,dict(cameraOwner='guest',subject='lead')),
    ('放学后，我跟着同学走过校园。现在想来，我有点紧张。',
     ['After school','I followed my classmate across campus','Looking back','I was a bit nervous'],dict(follower='lead')),
    ('My brother waited by the entrance. I opened the door. He said hello to me.',None,dict(waiter='guest')),
]:
    p=story(text,gloss)
    m=p['encounter']
    rows=render(p)
    for key,expected in checks.items():
        actual={r[key] for r in rows if key in r}
        assert actual=={expected},(key,expected,actual)
    if 'cameraOwner' in checks:
        assert sum(r['handFrames'] for r in rows)>0
        assert all(s['ownerAfter']==checks['cameraOwner'] for s in p['shots'] if s['item']=='mobile-phone')
    print(checks,sum(r['frames'] for r in rows),'frames')
    assert 'encounter' not in story(text,gloss,False)

for text in [
    'My sister and I studied quietly in the classroom.',
    'My friend never followed me. I returned to the classroom.',
    'I told him my camera was pointing at the street.',
    'I took a photo of my dinner. She took a photo of the sunset.',
    'I looked at my phone. My friend replied to my message.',
    'My friend took a photograph of a cat. I read a book.',
    'He never waited for me at the door.',
    'I followed a map to my school.',
]:
    assert 'encounter' not in story(text),text
for key,value in [('place','../invalid'),('at',float('nan')),('actor','any'),('minutes',100),('kind','code')]:
    copy=deepcopy(m)
    copy['scenes'][-1][key]=value
    try:validate_encounters(copy,p['seconds'])
    except ValueError:continue
    raise AssertionError(key)
print('PASS 6 separate cases, solo mode, 8 exclusions, 5 invalid inputs')
