"""Independent bilingual controls for source attribution, projected shots and mouths."""
from copy import deepcopy
from pathlib import Path
import json
from tempfile import TemporaryDirectory
import subprocess
import sys
from characters import resolve_cast
from story.planner import build,check
from story.attribution import check_track
from story.mandarin import units, visual_words, speech_turns, localize, native_track
from story.contract import CONTRACT
from compare import verify_frames,roles

app=Path(sys.argv[1]).resolve()
cast=resolve_cast(None)
cast['spec']['dialogue']=True
count=0

def english(text,beats=None):
    global count
    count+=1
    words=[dict(word=w,a=i*.33,b=i*.33+.31) for i,w in enumerate(text.split())]
    story=dict(beats=beats) if beats else None
    t=build(text,words,seconds=round(words[-1]['b']+.55,2),story=story,cast=cast)
    assert ' '.join(c['text'] for c in t['captions'])==text
    return t

def zh(pairs):
    global count
    count+=1
    text=''.join(s for s,_ in pairs)
    marks=[dict(word=w,a=.27*i,b=.27*i+.24) for i,w in enumerate(units(text))]
    lines=[l for _,l in pairs]
    script,times=visual_words(marks,lines)
    tr=native_track(text,marks,lines)
    t=build(script,times,seconds=round(marks[-1]['b']+.55,2),cast=cast,track=tr)
    localize(t,marks,text,cast['spec']['voice'])
    check_track(t)
    assert ''.join(c['text'] for c in t['captions'])==text
    return t

def probe(t,labels):
    with TemporaryDirectory() as td:
        d=Path(td)
        for f,body in [('cast',cast),('timeline',t)]:
            (d/(f+'.json')).write_text(json.dumps(body))
        subprocess.run(['node',str(app/'vendor/engine/stage.cjs'),'--probe'],cwd=d,check=True,timeout=45)
        rows=json.loads((d/'motion.json').read_bytes())['byShot']
        counts=verify_frames(t,rows,labels)
        assert all(r['frames'] for r in rows)
        print('Frame probe',labels,counts,flush=True)
        return rows

def labels(t):
    return ''.join(roles[e['speaker']] for e in t['attribution']['events'] if e['quoted'])

for text,want in [
    ('She asks, "Do you know me? I was here." I reply, "Yes."','GL'),
    ('I ask, "Do you know me? I was here." She replies, "Yes."','LG'),
    ('"I can help," he said, "if you wait."','GG'),
    ('"Can we leave?" she asked. "Yes," I replied.','GL'),
    ('I asked, "Are you sure?" "Yes." "Really?" "I promise."','LGLG'),
    ('The pilot said, "I am ready." The nurse replied, "So am I."','LG'),
    ('Nora says, "I need a ticket." Leo answers, "You have one." Nora says, "Thanks."','LGL'),
    ('I thought, "Can she hear me?" I said, "Hello."','-L'),
    ('She texted, "Are you ready?" I replied, "Yes."','--'),
    ('"Do you see me?"','-'),
    ('My phone shows a message. "Please answer."','-'),
    ('She said, "Give me the book." I smiled.','G'),
    ('I read the sign. "No parking."','-'),
    ('He never said, "Stay here."','-'),
    ('"Ready?" "Not quite." "Take your time."','LGL'),
]:
    p=english(text)
    assert labels(p)==want,(text,labels(p),want)
    assert not any(s['interaction']=='transfer' for s in p['shots'])
print('English quotes and counterexamples',count)

for text,want in [
    ('A musician opens a bag. She looks inside. Then she closes it.','LLL'),
    ('A driver enters. He sits down. He smiles.','LLL'),
    ('The chef waits. The customer nods. The chef smiles.','LGL'),
    ('Nora smiles. Leo waves. Nora laughs.','LGL'),
    ('My friend opens a box. She looks inside. I close it.','GGL'),
    ('I step outside. My sister picks up the book. She opens it.','LGG'),
]:
    p=english(text)
    actual=''.join(roles[s['performer']] for s in p['shots'])
    assert actual==want,(text,actual,want)
p=english('I saw her open the door.')
assert p['shots'][0]['observer']=='lead' and p['shots'][0]['actor']=='guest'
row=probe(p,'')[0]
assert row.get('observerFrames')==row['frames']==row['leadFrames']==row['guestFrames']
assert row['maxGripError']<=2 and not row['speaking']
p=english('She watched me lift a book.')
assert p['shots'][0]['observer']=='guest' and p['shots'][0]['actor']=='lead'
row=probe(p,'')[0]
assert row.get('observerFrames')==row['frames']==row['leadFrames']==row['guestFrames']
assert not row['speaking']
p=english('I remember her giving me the book.')
assert p['shots'][0]['mode']=='memory' and p['shots'][0]['observer']=='lead'
assert p['shots'][0]['actor']=='guest' and p['shots'][0]['ownerAfter']=='none'
for text in ['She told me that he had a key.', 'I remember when she handed me a cup.',
             'She said I should leave.', 'I told myself to wait.']:
    p=english(text)
    assert all(s['speaker']=='none' and s['interaction']!='transfer' for s in p['shots']),(text,p['shots'][0]['speaker'])
p=english('I told her to open the door. She opened it.')
assert p['shots'][0]['interaction']=='none' and p['shots'][-1]['interaction']=='open'

# Same words, deliberately wrong model roles, three incompatible partitions.
text='She said, "I have an idea. You can help." I answered, "I am listening."'
for starts in [[0],[0,4,7,10,12],[0,2,6,9,11]]:
    beats=[dict(CONTRACT['example'],start=i,cue=i,ref=-1,object='',actor='lead',recipient='guest',action='speak',mode='dialogue') for i in starts]
    p=english(text,beats)
    assert p['planner']=='structured' and labels(p)=='GL'
    for turn in p['attribution']['events']:
        if turn['quoted']:
            assert {s['speaker'] for s in p['shots'] if s['start']<turn['j'] and s['stop']>turn['i']}=={turn['actor']}
probe(p,'GL')
p=english('I got a message. "Can you help?" I thought, "Maybe." She said, "Wait."')
probe(p,'--G')
print('English including observer, pronouns and partitions',count)
for text,want in [
    ('她转过身，问我：“去哪？”我说：“回家。”','GL'),
    ('我问她：“去哪？”她说：“回家。”','LG'),
    ('“快回来。”她说。“好。”我回答。','GL'),
    ('他问：“去吗？”“好。”“现在？”“明天。”','GLGL'),
    ('我说：“他等我。你先走。”她说：“我知道。”','LG'),
    ('同事发来短信：“开会。”我心想：“又来？”我回答：“好。”','--L'),
    ('我低声说：“你好。”手机响了：“请稍候。”','L-'),
    ('小林说：“我先走了。”小王问：“什么时候回来？”小林回答：“明天。”','LGL'),
    ('我想起以前的事。我默念：“别怕。”','-'),
    ('我在等车，身后有人喊：“快跑！”','-'),
    ('“吃了吗？”“还没有。”“一起吃吧。”','LGL'),
    ('小王问：“你会游泳吗？”小林回答：“我会。”小王笑着说：“我也会。”','LGL'),
]:
    count+=1
    result=''.join(roles.get(v,'-') for _,_,v in speech_turns(text))
    assert result==want,(text,result,want)
# Deliberately misleading English gloss. Projection must follow the Mandarin.
p=zh([('我收到短信：','I read a message'),('“快过来。”','Hurry up'),
      ('我心想：','She thought'),('“怎么办？”','I am worried'),
      ('她问：','I asked'),('“我能帮你吗？','Can I help you'),
      ('你说呢？”','What do you think'),('我回答：','She replied'),('“好。”','Great')])
assert labels(p)=='--GL'
probe(p,'--GL')
p=zh([('我看见她拿起一本书，','I see her pick up a book'),('又放下。','I put it down')])
assert p['shots'][0]['observer']=='lead' and all(s['actor']=='guest' for s in p['shots'])
for patch in [dict(i=-1),dict(j=1000),dict(speaker='guest'),dict(actor='other'),dict(observer='illegal'),dict(a=1.3)]:
    bad=deepcopy(p)
    bad['attribution']['events'][0].update(patch)
    try:check_track(bad)
    except ValueError:pass
    else:raise AssertionError(patch)
print('PASS',count,'inputs and partitions, six rejected corruptions')
