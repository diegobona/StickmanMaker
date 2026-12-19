"""Offline regression checks. The control cases have no saved job dependency."""
from pathlib import Path
from types import SimpleNamespace as Obj
import sys
import json
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'renderer'))
from story.ensemble import direct_ensemble
from story.spaces import analyze, direct_spaces


def location(text, expected, quote=False):
    words=[{'w':w} for w in text.split()]
    track=Obj(rows=[Obj(quote=quote,kind='action') for _ in words],unit='word')
    cues=analyze(words,[[] for _ in words],track)
    shot=dict(start=0,stop=len(words),actor='lead',item='',mode='narration',
              text=text,binding='gesture',interaction='none')
    second={**shot,'start':len(words),'stop':len(words)+1,'text':'Next.'}
    plan=dict(shots=[shot,second],words=words+[{'w':'Next.'}])
    direct_spaces(plan,cues)
    for sh in plan['shots']:
        assert sh.get('spaceCue',{}).get('place','')==expected,(sh,text)


for line,where in [
    ('A musician walks along the quiet street.','street'),
    ('The athlete jogs up the road.','road'),
    ('A team parades down a busy street.','street'),
    ('They stand on the old road.','road'),
    ('A student points down the street.',''),
    ('A driver looks down the road.',''),
    ('She never walks along the road.',''),
    ('I might stroll along the street.',''),
    ('We sit in the library. We talk about the street.','library'),
    ('He waits in the cafe. He looks down the road.','cafe'),
]:
    location(line,where)
location('A coach walks up the street.','',True)
print('PASS 11 places, quoted/negated routes and persistence')


def block(*lines, extras=None, **flags):
    shots=[dict(scene='compose',mode='narration',performer='lead',text=line,at=i,end=i+1,
           spaceCue={'place':'park'}) | (extras or {}) for i,line in enumerate(lines)]
    plan=dict(shots=shots,**flags)
    direct_ensemble(plan,dict(spec=dict(lead={'hat':'cap'},guest={'hat':'plain'},dialogue=True)))
    return [s.get('blocking',{}) for s in shots]


for negative in [
    'The water freezes.', 'She ties a bow.', 'He never bows.', 'The book mentions a crowd.',
    'The team imagines the audience cheering.', 'She looks at a child in the front row.',
    'The phone screen freezes.', 'He wears a bow tie.']:
    assert not block(negative)[0],negative
assert not block('The guest bows.', extras={'mode':'dialogue','speaker':'guest'})[0]
assert not block('She bows.',extras={'item':'book'})[0]
assert not block('He bows.',extras={'coverage':0})[0]
assert not block('He bows.',memory={'active':True})[0]
assert not block('He bows.',extras={'handling':{'rest':{}}})[0]
a,b,c,d=block('The dancer takes a bow.', 'An onlooker points.', 'Then laughs.', 'The audience applauds.')
assert a['kind']=='bow' and b==c and b['point'] and b['laugh'] and 'child' not in b
assert d['kind']=='audience' and d['cheer']
a,b,c=block('The guest freezes.', 'Then straightens her back.', 'A kid in the stands waves.')
assert a['kind']=='halt' and b['kind']=='recover' and a['actor']==b['actor']=='guest'
assert c['kind']=='extra' and c['child'] and c['cheer']
print('PASS 13 exclusion cases and 2 independent performances')

if len(sys.argv)>1:
    base=Path(sys.argv[1])
    load=lambda folder,key:json.loads((base/folder/(key+'.json')).read_bytes())
    old,new=load('original','input'),load('test','input')
    assert all(new[k]==old[k] for k in ('text','storyboard','words','deliveryTrack'))
    for name in ['voice.wav','captions.srt']:
        assert (base/'original'/name).read_bytes()==(base/'test'/name).read_bytes()
    report=load('test','report')
    rows=report['ensemble']
    assert report['frames']==900 and report['motion']['sets']==['street']
    assert sum(r['frames'] for r in rows)==900
    assert any(r.get('tilt',0)>.9 and r['actor']=='guest' for r in rows)
    assert any(r.get('extra')=='child' and r.get('pointing') and r.get('laughing') for r in rows)
    assert any(r.get('shock',0)>.9 for r in rows) and any(r.get('lift',0)>.9 for r in rows)
    assert rows[-1]['chin']>rows[0]['chin']>0
    assert report['delivery']==load('original','report')['delivery']
    print('PASS saved input, voice, captions, 900 frames, gestures, mouth frames and casting')
