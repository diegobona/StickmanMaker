"""Isolated, local tests. Different role assignment, venue, object and money."""
import os, json, math, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from copy import deepcopy
from characters import resolve_cast
from story.planner import build
from story.mandarin import units, localize, visual_words, speech_turns
from story.conversation import direct_conversation, integer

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
    direct_conversation(plan,dialogue)
    if not lines:
        assert 'conversation' not in plan
        return
    with TemporaryDirectory() as tmp:
        folder=Path(tmp)
        (folder/'timeline.json').write_text(json.dumps(plan))
        (folder/'cast.json').write_text(json.dumps(cast))
        subprocess.run(['node',stage,'--probe'],cwd=folder,check=True,timeout=60)
        rows=json.loads((folder/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==round(plan['seconds']*30)
        assert all(r['maxGripError']<2 for r in rows)
        if 'pass' in plan['conversation']:
            assert sum(r['handFrames'] for r in rows)>5
        print('OK',text,len(rows),'shots')
    return plan['conversation']

p=story('我钻进纸箱，递给她一封信。她说：“等一下！”她拉我起来。我默默坐回箱子。',[
 'I got into a cardboard box','I handed her a letter','She said','Wait','She pulled me up','I sat back in the box'])
assert p['container']['kind']=='crate' and p['container']['actor']=='lead'
assert p['pass']['to']=='guest' and p['pass']['kind']=='letter' and p['pull']['actor']=='guest' and 'back' in p
assert 'money' not in p and 'drop' not in p

p=story('在咖啡馆，他递给我一杯咖啡。我放下杯子，问他：“不喝吗？”',[
 'In a cafe','He gave me some coffee','I put down the cup','I asked him','Not thirsty'])
assert p['place']=='cafe' and p['pass']['kind']=='cup' and p['pass']['to']=='lead' and not p['drop']['throw']
assert p['turns'][0]['role']=='lead' and 'container' not in p

p=story('在办公室，我看向她。她说：“听！”音箱提示：“退款十六元五角。”',[
 'In the office','I looked at her','She said','Listen','The speaker announced','A refund of sixteen yuan and fifty cents'])
assert p['money']['value']==16 and p['money']['cents']==50 and not p['status']['negative']
assert p['place']=='workshop' and 'pass' not in p and p['turns'][-1]['role']=='device'

p=story('哥哥坐进木桶。我拉住他，说：“慢一点！”手表播报：“三十欧元。”系统提示：“扣款。”',[
 'My brother sat in a bucket','I pulled him','And said','Slowly','The watch announced','Thirty euros','The system said','Debit'])
assert p['money']['currency']=='€' and p['money']['value']==30 and p['money']['end'] is None
assert p['money']['whole']<p['status']['a'] and p['container']['kind']=='tub'

for text in ['他没有坐进木桶。我说：“好。”','我坐在箱子旁边。她说：“走吧。”',
             '我想象自己钻进纸箱。他说：“别怕。”','他问：“我坐进水桶吗？”我点头。',
             '我拿起水杯，说：“好。”','他坐进木桶。我没有说话。']:
    story(text)
for guard in ('support','trajectory','memory','encounter'):
    story('她钻进箱子。我说：“别怕。”',**{guard:True})
story('她钻进箱子。我说：“别怕。”',dialogue=False)
assert integer('两千零六')==2006 and integer('十九')==19
assert [r for _,_,r in speech_turns('我走到门口，伸手拉他：“快！”他转过身，问我：“去哪？”')]==['lead','guest']
print('PASS 4 unrelated renders, 6 exclusions, 5 route guards and attribution')
