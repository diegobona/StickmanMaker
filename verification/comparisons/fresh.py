"""Render new plain strings with one shared cast, local voice and offline planning."""
from datetime import datetime, timezone
import os, sys, json, subprocess, time
from replay import ROOT, APP, read, SOURCE
from freeze import seal, digest

def generate(name,text):
    version=seal()
    target=ROOT/'fresh'/name
    target.mkdir(parents=True,exist_ok=False)
    stats=dict(at=datetime.now(timezone.utc).isoformat(),engine=version['sha256'],
               source=digest(ROOT/'stories.json'),elapsed={})
    (target/'input.json').write_text(json.dumps(dict(text=text,cast=read(SOURCE/'k1'/'input.json')['cast'])))
    for step,args in [('speech',['local_voice.py']),('backgrounds',['render.py','--backdrops']),('film',['render.py'])]:
        env=os.environ.copy()
        if step=='speech':
            env['PYTHONPATH']=os.pathsep.join([env.get('PYTHONPATH',''),str(APP/'voice-deps'),str(APP/'speech-deps')])
        start=time.perf_counter()
        with (target/f'{step}.log').open('w') as log:
            run=subprocess.run([sys.executable,APP/args[0],*args[1:]],cwd=target,env=env,stdout=log,
                               stderr=subprocess.STDOUT,timeout=600)
        stats['elapsed'][step]=round(time.perf_counter()-start,3)
        stats['status']=run.returncode
        (target/'run.json').write_text(json.dumps(stats,indent=2))
        print(name,step,stats['elapsed'][step],run.returncode,flush=True)
        run.check_returncode()
    assert seal()==version
    print(name,read(target/'report.json')['warnings'],flush=True)

if __name__=='__main__':
    stories=read(ROOT/'stories.json')
    for name in sys.argv[1:] or stories:
        generate(name,stories[name])
