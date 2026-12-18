"""Repeat the three fixture plans and alternate location tests without any network."""
import json, subprocess, tempfile, os, hashlib, statistics
from pathlib import Path
from story.planner import build
root=Path(__file__).resolve().parent
def read(p): return json.loads(p.read_bytes())
def probe(plan,mode=None):
    with tempfile.TemporaryDirectory() as folder:
        d=Path(folder)
        (d/'timeline.json').write_text(json.dumps(plan))
        if mode:
            (d/'cast.json').write_bytes((mode/'cast.json').read_bytes())
        env=dict(os.environ, STICKMAN_PREVIEW_LIBRARY='1' if mode and mode.name=='ai' else '0')
        subprocess.run(['node','/app/vendor/engine/stage.cjs','--probe' if mode else '--backdrops'],cwd=d,env=env,check=True)
        return read(d/('motion.json' if mode else 'background-plan.json'))

cases=[
 ('At the train station, I saw a dog. I rode a train. Later, I went to the library.', ['train-station-day']),
 ('At the museum, I waited. We sat together. Later, we walked into a classroom. We returned to the kitchen.', ['museum-day','classroom-day']),
 ('In a classroom, we sat together. In a castle, we laughed. At the gym, we talked. In a bakery, we smiled.', ['classroom-day','castle-day','gym-day','bakery-day']),
 ('I was not at the gym. I worked in my kitchen.',[]),
 ("I didn't go to the bakery. I sat in the kitchen.",[]),
 ('We never entered the castle. We went to the hospital.', ['hospital-day']),
]
for i,(text,expected) in enumerate(cases):
    w=text.split()
    ws=[dict(word=v,a=j*29.6/len(w),b=(j+.91)*29.6/len(w)) for j,v in enumerate(w)]
    plan=build(text,ws)
    actual=probe(plan)
    assert actual==expected,(text,actual)
    if i==0:
        assert [s['item'] for s in plan['shots']]==['','dog','train','']
    print('PASS',text,actual)
batch=read(root/'batch.json')
times=[read(root/id/'receipt.json')['apiSeconds'] for id in batch['ids']]
print('Response times',min(times),statistics.median(times),max(times),statistics.mean(times))
for name,text in read(root/'stories.json').items():
    base=root/name
    data=read(base/'input.json')
    assert text==data['text']
    plan=build(text,data['words'])
    for mode in ('ai','builtin'):
        target=base/mode
        assert plan==read(target/'timeline.json'),(name,mode)
        motion=probe(plan,target)
        assert motion==read(target/'motion.json'),(name,mode)
        print('PASS same plan and movement',name,mode)
print('PASS all checks')
