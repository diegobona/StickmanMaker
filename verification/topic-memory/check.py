"""Independent scripts. Run with the renderer's PYTHONPATH. No network calls."""
import json,math,os,subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from copy import deepcopy

from characters import resolve_cast
from story.mandarin import units,localize,visual_words,speech_turns
from story.memory import direct_memory,validate_memory
from story.planner import build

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
    direct_memory(p,dialogue)
    return p

def probe(p):
    with TemporaryDirectory() as tmp:
        d=Path(tmp)
        (d/'timeline.json').write_text(json.dumps(p))
        (d/'cast.json').write_text(json.dumps(cast))
        subprocess.run(['node',stage,'--probe'],cwd=d,check=True,timeout=60)
        rows=json.loads((d/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==round(p['seconds']*30)
        assert all(r['maxFloorError']<2 and r['maxGripError']<2 and r['objectBottom']<690 for r in rows)
        if p['memory']['task']:
            assert sum(r['handFrames'] for r in rows)>5
        return rows

for s,gloss,place,label,product in [
    ('我还记得在面包店上班的日子。我穿上围裙。工牌上印着阿青。我烤好面包。如今我在街上散步。',
     ['I remember working at a bakery','I wore an apron','My badge read Qing','I baked bread','Today I walk along the street'],'bakery','阿青','bread'),
    ('我入职医院那天，穿着白大褂。老师点点头：“你好！”今天我还记得。',
     ['I joined the hospital','I wore a uniform','My teacher nodded','Hello','Today I still remember'],'hospital','',''),
    ('I remember the first shift at the library. My name tag said Sam. I carried a book. Today I walk home.',None,'library','Sam','book'),
    ('On my first day in the coffee shop I put on an apron. My manager nodded. I brewed coffee. Now I am home.',None,'cafe','','coffee')]:
    p=story(s,gloss)
    m=p['memory']
    assert (m['place'],m['label'],m['prop'])==(place,label,product),m
    rows=probe(p)
    if place=='hospital':
        assert sum(r.get('guestSpeaking',0) for r in rows)>0
        alone=story(s,gloss,False)
        assert alone['memory']['meeting'] is None
        assert sum(r['guestFrames'] for r in probe(alone))==0
    print(place,sum(r['frames'] for r in rows),'frames')

for s in [
    'I bought a uniform at a supermarket. The store was busy.',
    'I remember my first day at home in my comfortable apron.',
    'I remember my first day at the factory. I never wore a uniform.',
    'I remember my first day at the bakery. I baked bread.',
    'On the first day at the library the visitor found a name tag.',
    'I remember my first day at the office. I found a book. Today I put on a uniform.'
]:
    assert 'memory' not in story(s),s
for key,value in [('start',-1),('label','<img>'),('place','../custom'),('turn',float('nan')),('prop','<url>')]:
    try:validate_memory({**m,key:value},p['seconds'])
    except ValueError:continue
    raise AssertionError(key)
assert [v[2] for v in speech_turns('我问：“去哪？”她说：“回家。”有人喊：“等等！”')]==['lead','guest','off']
print('PASS 4 other settings, solo, 6 exclusions, 5 invalid inputs, quote roles')
