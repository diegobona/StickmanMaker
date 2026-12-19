"""Independent examples. No input from the ten replays and no network access."""
from copy import deepcopy
from pathlib import Path
from tempfile import TemporaryDirectory
from replay import build,check,resolve_cast,stage,read

count=0
def direct(text,duo=True,story=None):
    global count
    count+=1
    cast=deepcopy(resolve_cast(None))
    cast['spec']['dialogue']=duo
    words=[dict(word=w,a=.33*i+.05,b=.33*i+.34) for i,w in enumerate(text.split())]
    plan=build(text,words,seconds=round(words[-1]['b']+.7,2),story=story,cast=cast)
    check(plan)
    return plan,cast

def inspect(pair):
    with TemporaryDirectory() as folder:
        d=Path(folder)
        stage(d,*pair,'--probe')
        rows=read(d/'motion.json')['byShot']
        for row in rows:
            assert row['frames']>0 and row['maxGripError']<=2 and row['maxFloorError']<=2,row
            assert row['objectBottom']<=690 and row['maxStep']<=48,row
        return rows

def values(plan,key):
    return [s[key] for s in plan['shots']]

for text,source,target,prop in [
    ('She picked up a pencil. She handed it to me. I placed it on the desk.','guest','lead','pencil'),
    ('I picked up an orange and gave it to my friend. She put it down.','lead','guest','tangerine'),
    ('I picked up a banana. My friend took it from me. She set it down.','lead','guest','banana'),
    ('She grabbed a package, passed it to me, and I put it down.','guest','lead','package'),
]:
    pair=direct(text)
    p=pair[0]
    assert values(p,'item')==[prop]*3,(text,values(p,'item'))
    assert values(p,'interaction')==['pickup','transfer','place'],(text,values(p,'interaction'))
    assert values(p,'ownerAfter')==[source,target,'table']
    assert values(p,'ownerBefore')==['none',source,target]
    assert values(p,'actor')==[source,source,target]
    rows=inspect(pair)
    r=rows[1]
    assert r['sharedGrip']>0 and r['startOwner']==source and r['endOwner']==target,r
    assert r['leadFrames']==r['guestFrames']==r['frames']
    assert rows[0]['handFrames'] and rows[2]['handFrames']
    print('PASS',prop,source,'to',target,'shared frames',r['sharedGrip'])

for text in ('I was given a key by my friend.','The key was passed to me by my sister.',
             'I received a key from my brother.','My coach handed me a key.'):
    p=direct(text)[0]
    assert values(p,'interaction')==['transfer'] and values(p,'ownerAfter')==['lead'],p
p=direct('I lent her a book. She returned it to me.')[0]
assert values(p,'ownerAfter')==['guest','lead']
for text in ('He never gave me the camera.','I almost handed her a pencil.',
             'I remember when she gave me a ticket.','She did not open the door.'):
    p=direct(text)[0]
    assert all(s['interaction'] not in ('transfer','open') and s['ownerAfter']=='none' for s in p['shots']),p
pair=direct('He knocked on the door. I opened it. He closed it.')
assert values(pair[0],'interaction')==['knock','open','close']
assert values(pair[0],'actor')==['guest','lead','guest']
knock,opened,closed=inspect(pair)
assert knock['doorMax']==0 and knock['handFrames']>0
assert all(x['doorMin']==0 and x['doorMax']==1 and x['handFrames']>0 for x in [opened,closed])
assert opened['leadFrames']==opened['frames'] and opened['guestFrames']>0
assert closed['guestFrames']==closed['frames']
p=direct('I told her to open the door. She opened it.')[0]
assert values(p,'interaction')==['none','open'] and values(p,'actor')==['lead','guest']
pair=direct('She texted me. Can you help? I took a breath. Then I asked her to sit.')
assert values(pair[0],'mode')==['message','message','narration','dialogue']
rows=inspect(pair)
assert all(not r['speaking'] and not r['guestFrames'] for r in rows[:3])
assert rows[3].get('leadSpeaking',0)>0 and not rows[3].get('guestSpeaking')
p=direct('She sent a message. Are you there? I smiled.')[0]
assert values(p,'mode')==['message','message','narration']
p=direct('I remembered my teacher. She asked me to wait. I nodded.')[0]
assert values(p,'mode')==['memory','dialogue','narration']
assert values(p,'speaker')==['none','guest','none']
pair=direct('I passed my camera to her.',duo=False)
assert any(w['code']=='guest_unavailable' for w in pair[0]['warnings'])
assert not inspect(pair)[0]['guestFrames']
for text,owner in (
    ('I handed her the pencil. She gave it back.','lead'),
    ('He gave me an umbrella. I handed it back.','guest'),
    ('She put a book down. I picked it up. I returned it.','guest'),
):
    p=direct(text)[0]
    assert p['shots'][-1]['interaction']=='transfer' and p['shots'][-1]['ownerAfter']==owner,p
p=direct('She opened the door for me.')[0]
assert values(p,'recipient')==['lead']
p=direct('I sent her a message. She replied, I am here.')[0]
assert values(p,'mode')==['message','message'] and values(p,'actor')==['lead','guest']
p=direct('My friend tapped on the door. I answered it.')[0]
assert values(p,'interaction')==['knock','open']
p=direct('She opened the door and walked through it.')[0]
assert values(p,'interaction')==['open','none'] and values(p,'action')[-1]=='move'
# Validate the extended and the legacy contracts without trusting generated IDs.
beat=dict(start=0,ref=-1,cue=0,action='react',object='',setting='room',expression='smile',
          camera='wide',outcome='neutral',direction='none',actor='guest',recipient='lead',mode='dialogue')
p=direct('Hello there.',story={'beats':[beat]})[0]
assert values(p,'actor')==['guest'] and values(p,'speaker')==['guest']
for override in [dict(actor='unbound'),dict(recipient='guest'),dict(mode='html')]:
    invalid=direct('Hello there.',story={'beats':[{**beat,**override}]})[0]
    assert invalid['planner']=='local-minilm'
for key in ('actor','recipient','mode','interaction','ownerBefore','ownerAfter','performer','speaker'):
    corrupt=deepcopy(p)
    corrupt['shots'][0][key]='unsafe'
    try:
        check(corrupt)
    except ValueError:
        continue
    raise AssertionError(key)
print('PASS',count,'cases plus eight corrupt timelines')
