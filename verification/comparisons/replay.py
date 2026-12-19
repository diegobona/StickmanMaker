"""Offline replay from C09. The same path also runs in an isolated local Linux environment."""
import os, subprocess, json, shutil, sys
from pathlib import Path
from story.planner import build, check
from characters import resolve_cast

ROOT=Path(__file__).resolve().parent
SOURCE=ROOT.parent/'roles'/'after'
APP=Path(os.environ.get('C09_APP','/app'))
STAGE=APP/'vendor/engine/stage.cjs'
def read(p):
    return json.loads(p.read_bytes())

def stage(d,plan,cast,mode):
    (d/'timeline.json').write_text(json.dumps(plan))
    (d/'cast.json').write_text(json.dumps(cast))
    subprocess.run(['node',STAGE,mode],cwd=d,check=True,timeout=90)

def replay(name,mode):
    d=ROOT/'after'/name
    d.mkdir(exist_ok=True,parents=True)
    data=read(SOURCE/name/'input.json')
    cast=resolve_cast(data['cast'])
    plan=build(data['text'],data['words'],story=data['storyboard'],cast=cast)
    old=read(SOURCE/name/'timeline.json')
    assert plan['captions']==old['captions'],name
    if mode=='--encode':
        for file in ('input.json','voice.wav'):
            shutil.copyfile(SOURCE/name/file,d/file)
        stage(d,plan,cast,'--inventory')
        with (d/'render.log').open('w') as log:
            subprocess.run([sys.executable,APP/'render.py'],cwd=d,check=True,stdout=log,timeout=600)
        report=read(d/'report.json')
        assert plan==read(d/'timeline.json')
        print(name,report['frames'],report['elapsedSeconds']['qc'],report['warnings'],flush=True)
    else:
        stage(d,plan,cast,mode)
        print(name,len(plan['shots']),plan['warnings'],flush=True)
        if mode=='--probe':
            for r in read(d/'motion.json')['byShot']:
                if r['maxGripError']>2 or r['maxStep']>48 or r['objectBottom']>690 or r['maxFloorError']>2:
                    print('CHECK',r)
if __name__=='__main__':
    for name in sys.argv[2:] or sorted(p.name for p in SOURCE.glob('??')):
        replay(name,sys.argv[1])
