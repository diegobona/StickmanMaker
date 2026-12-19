"""Isolated, local tests. Different role assignment, venue, object and money."""
import os, json, math, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from copy import deepcopy
from characters import resolve_cast
from story.planner import build
from story.mandarin import units, localize, visual_words, speech_turns
from story.fixtures import direct_fixtures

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
    direct_fixtures(plan,dialogue)
    if not lines:
        assert 'fixtures' not in plan
        return
    with TemporaryDirectory() as tmp:
        folder=Path(tmp)
        (folder/'timeline.json').write_text(json.dumps(plan))
        (folder/'cast.json').write_text(json.dumps(cast))
        subprocess.run(['node',stage,'--probe'],cwd=folder,check=True,timeout=60)
        rows=json.loads((folder/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==round(plan['seconds']*30)
        assert all(r['maxGripError']<2 for r in rows)
        if 'transfer' in plan['fixtures']:
            assert sum(r['handFrames'] for r in rows)>5
        f=plan['fixtures']
        assert sum(r.get('mounted',0) for r in rows)==math.ceil(30*f['detach']['a']-1e-7)
        assert sum(r.get('inventory',0) for r in rows)==(plan['seconds']*30-math.ceil(30*f['many']-1e-7) if 'many' in f else 0)
        assert ''.join(c['text'] for c in plan['captions'])==text
        print('OK',text,len(rows),'shots')
    return plan['fixtures']


p=story('在教室，我取下墙上的挂钟，交给了她。她说：“我去修。”她带着它离开了。',[
 'In class','I took down the wall clock','and gave it to her','She said','I will fix it','She left with it'])
assert p['rooms'][0]['key']=='classroom' and p['kind']=='clock'
assert p['holder']=='guest' and p['detach']['actor']=='lead' and p['transfer']['to']=='guest'
assert 'fire' not in p and 'many' not in p and 'cash' not in p
p=story('在画室，店主摘下墙上的油画，递给了我。我走出门，碰倒了花瓶。',[
 'In the studio','The owner removed the painting','and handed it to me','I walked out','I knocked over a vase'])
assert p['holder']=='lead' and p['impact']['kind']=='vase' and 'fire' not in p
assert p['kind']=='frame' and p['rooms'][0]['key']=='workshop'
p=story('在咖啡馆，店员摘下墙上的菜单牌，抱着它离开了。我看着空墙。',[
 'At the cafe','The clerk took down the menu board','and carried it away','I looked at the empty wall'])
assert p['kind']=='menu' and p['holder']=='guest' and 'transfer' not in p and 'impact' not in p
p=story('我摘下墙上的相框，回到储藏室。我按下开关，灯亮了，满墙都是相框。',[
 'I took down the frame','I went to the storeroom','I pressed a switch','The lights came on','Frames covered the wall'])
assert p['holder']=='lead' and not p['duo'] and p['light']<p['many'] and p['rooms'][-1]['key']=='storeroom'
assert len(p['rooms'])==2 and p['detach']['a']<p['rooms'][1]['at']<p['switch']
p=story('我在办公室摘下墙上的挂钟，转身碰倒了水杯。我回到客厅。',[
 'I took a clock off the office wall','I turned and spilled a cup','I returned to the living room'])
assert 'fire' not in p and 'many' not in p and p['impact']['kind']=='cup'
for s in ('我没摘下墙上的画框。','他问：“摘下门上那块出口牌吗？”','如果我取下墙上的钟，大家会着急。',
          '他指着门上的出口牌。','我从墙上摘下帽子。','我看着墙上的挂钟，他摘下眼镜。'):
    story(s)
for guard in ('support','memory','encounter','trajectory','conversation'):
    story('她摘下墙上的相框，递给我。',**{guard:True})
story('她摘下墙上的相框，递给我。',dialogue=False)
assert [r for _,_,r in speech_turns('他笑着说：“再见！”我伸出手，笑着说：“明天见。”')]==['guest','lead']
print('PASS 5 stage probes, 6 negatives, 6 routing checks and attribution')
