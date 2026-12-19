"""Isolated, local tests. Exercise both roles and unrelated settings, independent of translation cuts."""
import os, json, math, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from copy import deepcopy
from characters import resolve_cast
from story.planner import build
from story.mandarin import units, localize, visual_words, speech_turns
from story.disguise import direct_disguise

cast=deepcopy(resolve_cast(None))
cast['spec']['dialogue']=True
stage=Path(os.environ.get('C09_APP','/app'))/'vendor/engine/stage.cjs'

def story(text, lines=None, dialogue=True, **already):
    marks=[dict(word=w,a=.31*i+.01,b=.31*i+.29) for i,w in enumerate(units(text))]
    if lines:
        script,when=visual_words(marks,lines)
        plan=build(script,when,seconds=math.ceil(len(marks)*.31+1),cast=cast)
        localize(plan,marks,text,cast['spec']['voice'])
        assert ''.join(x['text'] for x in plan['captions'])==text
    else:
        plan=dict(language='zh',speechWords=marks,**already)
    direct_disguise(plan,dialogue)
    if not lines:
        assert 'disguise' not in plan
        return
    with TemporaryDirectory() as tmp:
        folder=Path(tmp)
        (folder/'timeline.json').write_text(json.dumps(plan))
        (folder/'cast.json').write_text(json.dumps(cast))
        subprocess.run(['node',stage,'--probe'],cwd=folder,check=True,timeout=60)
        rows=json.loads((folder/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==round(plan['seconds']*30)
        assert all(r['maxGripError']<2 for r in rows)
        assert sum(r['handFrames'] for r in rows)>5
        assert ''.join(c['text'] for c in plan['captions'])==text
        f=plan['disguise']
        for name in ('twin','pop'):
            for v in f['scenes']:
                if name in v:assert any(abs(c['a']-v[name])<.001 for c in plan['captions'])
        print('OK',text,len(rows),'shots',sum(x['handFrames'] for x in rows),'grips')
        return f

p=story('在教室，她戴上兔子面具。我指着她。她摘下面具，笑着说：“猜到了吗？”',[
 'In a classroom','She put on a rabbit mask','I pointed at her','She took it off','and smiled','Did you guess'])
assert p['kind']=='rabbit' and p['wearer']=='guest' and p['witness']=='lead'
assert p['turns'][0]['role']=='guest' and p['scenes'][0]['wear']<p['scenes'][0]['remove']
p=story('我戴上小熊头套。我取下头套，回头一看，另一只小熊眨了眨眼。',[
 'I put on a bear hood','I took off the hood','turned around','and another bear blinked'])
v,=p['scenes']
assert p['kind']=='bear' and p['wearer']=='lead' and v['remove']<v['look']<v['twin']<v['blink'] and not p['foley']
p=story('我在池塘边钓鱼。朋友从水里探出头。到了客厅，朋友摘掉狐狸面具。',[
 'I was fishing','A friend surfaced','In the living room','she took off the fox mask'])
a,b=p['scenes']
assert p['kind']=='fox' and p['wearer']=='guest' and a['fish']<a['emerge']<b['at'] and b['place']=='lounge'
assert not any('twin' in v or 'paddle' in v for v in p['scenes'])
p=story('他在山洞里采矿。我戴着小熊面具跳出来，摘下面具。嘭！',[
 'He mined','I jumped out in a bear costume','I lifted it','Boom'])
assert len(p['scenes'][0]['strikes'])>0 and p['foley'] and 'jump' not in p['scenes'][0]
p=story('她戴上狐狸面具，从树上跳下来，摘下了面具。我指向远处。她说：“砰！”',[
 'She wore a mask','jumped down','took it off','I pointed','She said','Bang'])
assert p['scenes'][0]['jump']<p['scenes'][0]['land'] and not p['foley']
p=story('我在矿井里挖矿。后来我在湖上钓鱼。',['I mined in a cave','I fished on a lake'],False)
assert not p['wearer'] and p['witness']=='lead' and len(p['scenes'])==2
assert 'strikes' in p['scenes'][0] and p['scenes'][1]['water']
for text in ('我说：“他摘下了兔子面具。”','她没摘下小熊头套。','我摘下安全帽。','他摘下了头套。',
             '我没有在矿洞里采矿。','他告诉我：“我在湖上钓鱼。”','我在湖边收到钓鱼邮件。',
             '我戴上小熊面具，他取下了狐狸面具。','他摘下兔子面具吗？','如果我摘下小熊面具。',
             '我摘下狐狸面具，他摘下狐狸面具。','他告诉我：“摘下狐狸面具！”','他打算摘下兔子面具。'):
    story(text)
for key in ('memory','encounter','trajectory','support','conversation','fixtures'):
    story('我摘下狐狸面具。',**{key:True})
story('我摘下狐狸面具。',dialogue=False)
print('PASS 6 independent stories, 13 guard cases, 6 previous paths and solo mode')
