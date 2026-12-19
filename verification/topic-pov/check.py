"""Isolated, local tests. Exercise both roles and unrelated settings, independent of translation cuts."""
import os, json, math, subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from copy import deepcopy
from characters import resolve_cast
from story.planner import build
from story.mandarin import units, localize, visual_words, speech_turns
from story.pov import direct_pov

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
        plan=dict(language='zh',speechWords=marks,seconds=30,**already)
    direct_pov(plan,dialogue)
    if not lines:
        assert 'pov' not in plan
        return
    with TemporaryDirectory() as tmp:
        folder=Path(tmp)
        (folder/'timeline.json').write_text(json.dumps(plan))
        (folder/'cast.json').write_text(json.dumps(cast))
        subprocess.run(['node',stage,'--probe'],cwd=folder,check=True,timeout=60)
        rows=json.loads((folder/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==round(plan['seconds']*30)
        assert all(r['maxGripError']<2 for r in rows)
        f=plan['pov']
        assert all(x['cameraFrames']==x['frames'] for x in rows)
        assert ''.join(c['text'] for c in plan['captions'])==text
        assert all(v['at']<v['end'] and v['stop']>v['start'] for v in plan['shots'])
        assert all(sum(s['at']<=t['a']<s['end'] and s['speaker']==t['role'] for s in plan['shots'])==1 for t in f['turns'])
        for e in f['events']:
            assert any(s['camera']=='reverse' and s['round']==e['index'] and s['speaker']==f['viewer'] for s in plan['shots'])
            if 'fill' in e:assert e['answer']<e['fill']<e['end']
        assert all(s['ownerAfter']==f['presenter'] for s in plan['shots'] if s['item'])
        print('OK',text,'views:',','.join(s['camera'] for s in plan['shots']))
        return f

p=story('在书房，我举起字卡，问：“这两个字怎么读？”她说：“月亮。”',[
 'In the study','I raised a card','and asked','Read the two characters','She said','The moon'])
assert p['viewer']=='guest' and p['events'][0]['printed']=='月亮' and p['place']=='workshop'
p=story('同学坐在我对面。他拿出写着‘青山’的卡片，问：“怎么念？”我说：“我不会。”',[
 'My classmate sat opposite me','He took out a card reading','Green mountain','on the card','and asked','Read it','I said','I cannot'])
assert p['events'][0]['printed']=='青山'
p=story('在客厅，他举起一把钥匙，问：“这是什么？”我说：“钥匙。”他换成一个苹果。我说：“苹果。”',[
 'At home','He held up a key','and asked','What is it','I said','Key','He changed to an apple','I said','Apple'])
assert [e['kind'] for e in p['events']]==['key','apple']
p=story('老师举起成语卡，问：“一帆风，少了哪个字？”我说：“顺。”老师说：“答对了。”',[
 'The teacher raised a card','and asked','Plain sailing','What is missing','I said','Smooth','The teacher said','Correct'])
v,=p['events']
assert v['printed']=='一帆风' and v['follow']>v['fill']
p=story('在教室，老师展示毛线团，问：“这是什么？”我说：“毛线。”她举起铅笔。我说：“铅笔。”',[
 'In class','The teacher showed yarn','and asked','What is this','I said','Yarn','She held a pencil','I said','Pencil'])
assert [e['kind'] for e in p['events']]==['cord','pencil']
p=story('他举起词卡，问：“这四个字怎么念？”他把卡片翻面。我说：“春暖花开。”',[
 'He raised a card','and asked','Read this','He turned the card over','I said','Spring flowers'])
assert 'flip' in p['events'][0]
for s in ('他没有举起字卡，问：“这两个字怎么读？”我说：“春天。”',
          '如果他举起字卡，问：“这两个字怎么念？”我说：“春天。”',
          '他说：“请拿出词卡。”我说：“好的。”',
          '我举起字卡，问：“这两个字怎么念？”我说：“蓝天。”',
          '他举起字卡，问：“这六个字怎么念？”我说：“水。”',
          '他举起字卡，问：“你几岁？”我说：“五岁。”',
          '我看着窗外。她说：“你猜？”我说：“什么？”',
          '我和她去超市看苹果。她说：“真甜。”我说：“嗯。”',
          '他举起成语卡，问：“少了什么？”我说：“不知道。”'):
    story(s)
sample='老师举起字卡，问：“这两个字怎么读？”我说：“春天。”'
for k in ('memory','encounter','trajectory','support','conversation','fixtures','disguise'):
    story(sample,**{k:True})
story(sample,dialogue=False)
print('PASS 6 stories, 9 guard cases, 7 previous paths and solo mode')

# Full integration checks are optional in a fresh checkout. Never generate
# new provider requests or store a credential to reproduce the local trial.
root=Path(__file__).resolve().parent
if (root/'after'/'runs').exists():
    import hashlib, shutil
    version=root/'after'
    film,=(version/'runs').glob('*/film.mp4')
    timeline=json.loads(film.with_name('timeline.json').read_bytes())
    report=json.loads(film.with_name('report.json').read_bytes())
    assert hashlib.sha256(film.read_bytes()).hexdigest()==report['sha256']
    assert ''.join(c['text'] for c in timeline['captions'])==film.with_name('input.txt').read_text(encoding='utf8')
    assert all(0<=v['a']<v['b']<=timeline['seconds'] for v in timeline['captions'])
    for e in timeline['pov']['events']:
        assert any(abs(c['a']-e['answer'])<.001 for c in timeline['captions'])
        if 'fill' in e:assert e['fill']>=e['answer']
    with TemporaryDirectory() as tmp:
        folder=Path(tmp)
        shutil.copy(film.with_name('timeline.json'),folder/'timeline.json')
        shutil.copy(version/'replay'/'cast.json',folder/'cast.json')
        if (version/'replay'/'backgrounds').exists():
            shutil.copytree(version/'replay'/'backgrounds',folder/'backgrounds')
        subprocess.run(['node',stage,'--probe'],cwd=folder,check=True,timeout=80)
        samples=json.loads((folder/'motion.json').read_bytes())['byShot']
        assert sum(x['frames'] for x in samples)==report['frames']
        for shot,s in zip(timeline['shots'],samples,strict=True):
            assert s['frames']==s['cameraFrames']
            assert s['maxGripError']<1
            for role in ('lead','guest'):
                count=s.get(role+'Speaking',0)
                if shot['speaker']!=role:assert not count
                elif shot['end']-shot['at']>.4:assert count>0
        print('Verified speaking frames', {role:sum(s.get(role+'Speaking',0) for s in samples)
                                           for role in ('lead','guest')})
