"""Replay the first follow-up samples, preserving voice, text and timings exactly."""
import json, shutil, subprocess, sys, time
from replay import ROOT, APP, read
from freeze import seal, digest

def render(name, text):
    first=ROOT/'fresh'/name
    d=ROOT/'retest'/name
    d.mkdir(exist_ok=True,parents=True)
    code=seal()
    start=time.perf_counter()
    assert read(first/'input.json')['text']==text
    for f in ['input.json','voice.wav']:
        shutil.copyfile(first/f,d/f)
    with (d/'render.log').open('w') as log:
        for args in (['--backdrops'],[]):
            subprocess.run([sys.executable,APP/'render.py',*args],cwd=d,check=True,
                           stdout=log,stderr=subprocess.STDOUT,timeout=600)
    assert seal()==code
    assert digest(d/'captions.srt')==digest(first/'captions.srt')
    stats=dict(elapsed=round(time.perf_counter()-start,3),engine=code['sha256'],source=digest(ROOT/'stories.json'))
    (d/'run.json').write_text(json.dumps(stats,indent=2))
    print(name,stats['elapsed'],read(d/'report.json')['warnings'],flush=True)

if __name__=='__main__':
    for name,text in read(ROOT/'stories.json').items():
        render(name,text)
