"""Run in the local renderer with /tests mounted. No credentials and no network."""
import hashlib
import json
import sys
from pathlib import Path
from copy import deepcopy
sys.path[:0]=['/app/vendor/engine','/app/vendor','/app']
from story.planner import build, check

HERE=Path(__file__).resolve().parent
def assert_plan(text, expected, story=None):
    marks=[dict(word=w,a=.4*i+.1,b=.4*i+.39) for i,w in enumerate(text.split())]
    p=build(text,marks,story=story)
    for key, val in expected.items():
        actual=[s[key] for s in p['shots']]
        assert actual==val,(text,key,actual,val)
    print('OK',text)
    return p

for sentence in ["I finished zero books.", "I didn't complete a single novel.", "I never won the tournament.", "I almost won.", "I want to finish a book."]:
    plan=assert_plan(sentence,{})
    assert all(x['action']!='celebrate' and x['expression']!='joy' and x['outcome']!='goal_met' for x in plan['shots'])
for sentence in ['I finished the novel.', 'We won the game.']:
    assert_plan(sentence,{'action':['celebrate']})
for sentence in ["She's mad at me. Take a breath.", "She thinks I failed. Breathe in slowly.", "That was upsetting. Inhale slowly.", "I was anxious. I took a deep breath."]:
    plan=assert_plan(sentence,{})
    shots=plan['shots']
    assert len(shots)==2 and shots[0]['action']!='breathe' and shots[1]['action']=='breathe'
    assert shots[1]['cue']>=shots[0]['end']
for name in ('The-Power-of-Small-Habits','Why-Do-We-Overthink'):
    inp=json.loads((HERE.parent/'replay'/name/'input.json').read_text())
    p=build(inp['text'],inp['words'])
    s=p['shots']
    if name.startswith('The-'):
        missed=next(v for v in s if 'zero' in v['text'])
        assert missed['outcome']=='goal_missed' and missed['action']!='celebrate'
        assert next(v for v in s if 'first book' in v['text'])['action']=='celebrate'
    else:
        inhale=next(v for v in s if v['action']=='breathe')
        assert 'Take a breath' in inhale['text'] and inhale['at']>=next(v for v in s if 'mad at me' in v['text'])['end']
    print('OK legacy narration with recorded timestamps',name)
for item in ['motorcycle','skateboard','scooter','bicycle']:
    tag='kick-scooter' if item=='scooter' else item
    assert_plan('I rode a '+item+'. Its wheels stopped. I leaned right.',
                {'item':[tag]*3,'action':['move','stop','lean'],'direction':['none','none','right']})
assert_plan('I picked up my smartphone. I put it down. Later, I checked it.',
            {'item':['mobile-phone']*3,'action':['reach','place','inspect']})
assert_plan('I lifted a guitar. I played it. I looked at the strings.',
            {'item':['guitar']*3,'action':['hold','use','inspect']})
assert_plan('I picked up a pear. Then I grabbed a banana. I put it down.',
            {'item':['pear','banana','banana']})
unsupported=assert_plan('I reached for a quasarimeter.',{'item':['']})
assert any(n['code']=='unresolved_object' for n in unsupported['warnings'])
assert assert_plan('I opened an umbrella.',{})['warnings']
bad={'start':0,'cue':0,'ref':-1,'object':'','action':'celebrate','outcome':'goal_met',
     'setting':'room','expression':'joy','direction':'none','camera':'wide'}
p=assert_plan('I completed zero chapters.', {'outcome':['goal_missed']},{'beats':[bad]})
assert p['shots'][0]['action']!='celebrate'
p=assert_plan("She's mad at me. Take a breath.",{'action':['react','breathe']},
              {'beats':[dict(bad,action='breathe',cue=4,outcome='neutral')]})
for x in [{'start':1},{'cue':10},{'ref':17},{'object':'<script>'},{'action':'execute'}]:
    p=assert_plan('I finished my book.',{'action':['celebrate']},{'beats':[{**bad,**x}]})
    assert p['planner']=='local-minilm' and p['warnings'][0]['code']=='planner_fallback'
for change in [dict(actor='unbound'),dict(item='remote.svg'),dict(action='run-code'),dict(at=.3),dict(start=1),dict(end=2)]:
    invalid=deepcopy(p)
    invalid['shots'][0].update(change)
    try:
        check(invalid)
    except ValueError:
        continue
    raise AssertionError(change)
print('OK rejects six corrupt timelines')
total=0
for f in sorted((HERE/'requests').glob('*.json')):
    d=HERE/f.stem
    x=json.loads((d/'input.json').read_text())
    assert x['storyboard']==json.loads(f.read_text())
    assert hashlib.sha256(x['text'].strip().encode()).hexdigest()==x['storyboard']['hash']
    p=build(x['text'],x['words'],story=x['storyboard'])
    s=p['shots']
    if f.stem=='bike':
        assert all(v['item']=='bicycle' for v in s)
        assert {'steer','lean','stop','fall','move'} <= {v['action'] for v in s}
        assert all(v['direction']=='left' for v in s if 'left' in v['text'])
    if f.stem=='phone':
        assert s[0]['action']=='reach' and s[0]['item']=='mobile-phone'
        assert s[4]['action']=='place' and s[4]['setting']=='kitchen'
        assert s[6]['item']=='window' and s[7]['item']=='hot-beverage'
    if f.stem=='stage':
        assert all(v['item']=='guitar' for v in s)
        assert s[4]['action']=='stop' and s[4]['outcome']=='negated'
    if f.stem=='desk':
        assert s[2]['binding']=='absent' and s[8]['extra']=='laptop'
    if f.stem=='kitchen':
        assert s[3]['item']=='banana' and s[3]['extra']=='red-apple' and all(v['action']!='eat' for v in s)
    if f.stem=='garden':
        assert all(v['growth']==0 for v in s[:8]) and s[8]['action']=='grow'
    assert p['planner']=='structured'
    assert p==json.loads((d/'timeline.json').read_text()),f.stem
    report=json.loads((d/'report.json').read_text())
    assert report['frames']==900 and report['seconds']==30
    assert report['sha256']==hashlib.sha256((d/'film.mp4').read_bytes()).hexdigest()
    total+=len(s)
    print('OK film',f.stem,len(s),'shots',len(p['words']),'words',len(p['captions']),'captions')
print('PASS all offline checks and',total,'rendered shots')
