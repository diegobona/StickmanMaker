"""Offline tests for word-timed object motion and narration continuity.
Run with the same Python path and Node packages as the renderer. No network."""
import json, os, subprocess
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory

from characters import resolve_cast
from story.planner import build, check, parse
from story.trajectory import light_fraction

stage=Path(os.environ.get('C09_APP','/app'))/'vendor/engine/stage.cjs'
cast=resolve_cast(None)

def make(text):
    marks=[dict(word=w,a=.33*i+.08,b=.33*i+.37) for i,w in enumerate(text.split())]
    p=build(text,marks,seconds=round(marks[-1]['b']+.82,2),cast=cast)
    check(p)
    assert ' '.join(w['w'] for w in p['words'])==text
    return p

def probe(p,context):
    with TemporaryDirectory() as tmp:
        d=Path(tmp)
        (d/'timeline.json').write_text(json.dumps(p))
        (d/'cast.json').write_text(json.dumps(context))
        subprocess.run(['node',stage,'--probe'],cwd=d,check=True,timeout=80)
        rows=json.loads((d/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==round(p['seconds']*30)
        assert all(sum(r['phases'].values())==r['frames'] for r in rows)
        assert all(max(r['maxFloorError'],r['maxGripError'])<2 and r['objectBottom']<690 for r in rows)
        assert all(r['maxStep']<=48 for r in rows),rows
        events={e['kind']:e['trigger'] for e in p['trajectory']['events']}
        if 'comparison' in events:
            assert max(r.get('fastDistance',0) for r in rows)>max(r.get('slowDistance',0) for r in rows)>0
        if 'throw' in events:
            assert sum(r['handFrames'] for r in rows)>0
        contact=[r['firstContact'] for r in rows if 'firstContact' in r]
        if 'contact' in events:
            assert contact and 0<=min(contact)-events['contact']<=.034,(events,contact)
        else:
            assert not contact
        return rows

for text,key,kinds in [
    ('I throw a tennis ball. Compare a slow throw with a fast throw. The faster ball travels farther in the same time.',
     'tennis',['throw','comparison']),
    ('A rock flies through the air. Air particles flow around the rock.', 'rock',['flight','flow']),
    ('A basketball flies forward. Compare the slow and fast throws. Air molecules stand still. The ball strikes them.',
     'basketball',['flight','comparison','suspended','contact']),
    ('A girl kicks a soccer ball. Compare her slow and fast shots.', 'soccer-ball',['flight','comparison']),
]:
    p=make(text)
    assert [e['kind'] for e in p['trajectory']['events']]==kinds,p.get('trajectory')
    assert all(s['item']==key for s in p['shots'])
    probe(p,cast)
    print('PASS',key,kinds)
for text in [
    'A rock travels through a gas. The particles seem frozen. It never hits them.',
    'The air is still. I do not throw a soccer ball.',
    'I held a baseball. Then I picked up a soccer ball.',
    'A woman throws a softball. It moves fast. She goes home.',
    'A man throws a baseball. I compare the price of a fast car and a slow car.',
    'I toss a rock in my kitchen. Compare the slow and fast throws.',
    'A volleyball travels through the air. Molecules flow around it. The ball hits a wall.',
    'I hit a ball through the air. It hits the catcher.',
]:
    assert 'trajectory' not in make(text),text
assert make('I held a basketball. I put the ball down.')['shots'][-1]['item']=='basketball'
assert make('I tossed a tennis ball. Then I tossed a football.')['shots'][-1]['item']=='soccer-ball'
assert light_fraction('seventy percent of the speed of light'.split())==70
assert light_fraction('15% of light speed'.split())==15
assert light_fraction('fifty percent of the original distance'.split()) is None
for key,val in [('kind','script'),('start',-1),('start',True),('cue',7_000),('trigger',float('nan'))]:
    bad=deepcopy(p)
    bad['trajectory']['events'][0][key]=val
    try:
        check(bad)
    except ValueError:
        continue
    raise AssertionError(key)
print('PASS 8 exclusions, 2 reference checks, 3 quantities and 5 invalid inputs')
