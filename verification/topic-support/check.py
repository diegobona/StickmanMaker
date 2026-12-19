"""Offline bilingual controls. Only independent examples, no production API."""
import json, math, os, subprocess
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

from story.mandarin import units, localize, visual_words
from story.planner import build
from story.support import direct_support, validate_support, elapsed_seconds
from characters import resolve_cast

stage=Path(os.environ.get('C09_APP','/app'))/'vendor/engine/stage.cjs'
cast=resolve_cast(None)

def story(text,gloss=None):
    words=units(text) if gloss else text.split()
    marks=[dict(word=w,a=.33*i+.02,b=.33*i+.31) for i,w in enumerate(words)]
    script,when=visual_words(marks,gloss) if gloss else (text,marks)
    p=build(script,when,seconds=math.ceil(len(marks)*.33+.8),cast=cast)
    if gloss:
        localize(p,marks,text,cast['spec']['voice'])
        assert ''.join(x['text'] for x in p['captions'])==text
    direct_support(p)
    return p

def probe(p):
    with TemporaryDirectory() as tmp:
        d=Path(tmp)
        (d/'timeline.json').write_text(json.dumps(p))
        (d/'cast.json').write_text(json.dumps(cast))
        subprocess.run(['node',stage,'--probe'],cwd=d,check=True,timeout=60)
        rows=json.loads((d/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==round(p['seconds']*30)
        spec=p['support']
        assert abs(sum(r['waterFrames'] for r in rows)/30-spec['release'])<.15
        assert all(r['maxFloorError']<2 and r['objectBottom']<690 for r in rows)
        assert rows[-1]['maxClock']==1
        if spec['contact']=='swimmer':
            first=min(r['firstLanding'] for r in rows if 'firstLanding' in r)
            assert 0<=first-spec['land']<.034

for text,gloss,key,contact in [
    ('一只救生圈漂在湖面上。湖水消失后，救生圈往下掉，最后落到湖底。',
     ['A life buoy floats on a lake','Lake water vanishes','The buoy falls','It lands on the lake bed'],'ring-buoy','prop'),
    ('岸边有人游泳。海水突然消失。泳者开始下落，很快碰到了沙地。',
     ['A swimmer is near the coast','The water disappears','The swimmer falls','He hits the sand'],'','swimmer'),
    ('A canoe floats on a lake. The water vanishes. The boat falls into the gap. Two seconds later it is still falling.',None,'canoe',''),
    ('A basketball floats on a pond. The water disappears. It drops and lands on the bottom.',None,'basketball','prop'),
]:
    p=story(text,gloss)
    spec=p['support']
    assert spec['prop']==key and spec['contact']==contact,spec
    if key=='canoe':
        assert spec['duration']==2
    probe(p)
    print('PASS',spec['place'],key,contact)
for text in [
    'A canoe floats on a lake. The water never disappears. It drops.',
    'A canoe floats on a lake. What if the water disappeared? Would we fall?',
    'I watched a duck on the lake. A drop of water vanished from my glass.',
    'A canoe floats at sea. The water disappears. The canoe does not fall.',
    'A ship and a canoe float on the lake. The lake water vanishes. They fall together.',
    'A sailboat floats on the ocean. The sun disappears. Night falls.',
]:
    assert 'support' not in story(text),text
for field,value in [('prop','../bad'),('release',-1),('duration',12),('onset',float('nan')),('land',True)]:
    spec=deepcopy(p['support'])
    spec[field]=value
    try: validate_support(spec,p['seconds'])
    except ValueError: continue
    raise AssertionError(field)
assert elapsed_seconds('过了三秒')==(2,3) and elapsed_seconds('十二秒后') is None
assert elapsed_seconds('不到两秒') is None
for bad in [None,[],['<script>'],['fish','boat']]:
    try: visual_words([dict(word='我',a=.01,b=.23)],bad)
    except ValueError:continue
    raise AssertionError(bad)
print('PASS 4 rendered inputs, 6 exclusions, 5 invalid plans, 3 durations, 4 invalid glosses')
