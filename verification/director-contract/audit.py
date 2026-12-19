"""Offline check of the final stage boundary, after any route rewrites.
Validate timing independently of the visual word clock. Use archived inputs only."""
import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import json
import shutil
import sys

ROOT=Path(__file__).resolve().parents[1]
STAGES=('pov','disguise','fixtures','encounter','conversation','memory','support','trajectory')

def read(path):
    return json.loads(path.read_bytes())

def inspect(plan,text):
    active=[k for k in STAGES if plan.get(k)]
    assert len(active)<=1
    route=plan.get('pov',{}).get('mode') or next(iter(active),'standard')
    for seq,start,end in [(plan['shots'],'at','end'),(plan['captions'],'a','b')]:
        assert seq
        assert all(0<=x[start]<x[end]<=plan['seconds'] for x in seq)
        if start=='at':
            assert seq[0][start]==0 and seq[-1][end]==plan['seconds']
            assert all(abs(a[end]-b[start])<1e-6 for a,b in zip(seq,seq[1:]))
        else:
            # FX captions can deliberately end before the next spoken word.
            assert all(a[end]<=b[start] for a,b in zip(seq,seq[1:]))
            assert all(a['j']==b['i'] for a,b in zip(seq,seq[1:]))
    sep='' if plan.get('language')=='zh' else ' '
    assert sep.join(c['text'] for c in plan['captions'])==text
    shots=plan['shots']
    assert all(s['at']<=s['cue']<s['end'] for s in shots)
    # The visual word may only approximate a Chinese speech event.
    mismatch=sum(abs(s['cue']-plan['words'][s['cueWord']]['a'])>.0001 for s in shots)
    return route,len(shots),mismatch

def check(app,ref,work):
    old,=(ref/'runs').glob('*/timeline.json')
    source=ref/'replay'
    for name in ('input.json','voice.wav'):
        shutil.copyfile(source/name,work/name)
    shutil.copytree(source/'backgrounds',work/'backgrounds')
    subprocess.run([sys.executable,str(app/'render.py'),'--backdrops'],cwd=work,check=True,
                   stdout=subprocess.DEVNULL,timeout=90)
    plan=read(work/'timeline.json')
    text=read(work/'input.json')['text']
    result=inspect(plan,text)
    prev=read(old)
    delta=[k for k in set(plan)|set(prev) if plan.get(k)!=prev.get(k)]
    print(old.parent.name,*result,'changed keys',sorted(delta),flush=True)
    assert plan['shots']==prev['shots'] and plan['captions']==prev['captions']
    return result

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--renderer',type=Path,default=Path('/app'))
    app=parser.parse_args().renderer.resolve()
    rows=[]
    for ref in sorted(ROOT.glob('topic-*/after')):
        if (ref/'replay/input.json').exists():
            with TemporaryDirectory() as td:
                rows.append(check(app,ref,Path(td)))
    # The older interview retains its finished timeline only.
    old=ROOT/'same-topic/runs/T8'
    t=read(old/'timeline.json')
    print('C1 archived only',*inspect(t,' '.join(w['w'] for w in t['words'])))
    print('Freshly compiled',len(rows),'shots',sum(x[1] for x in rows),
          'cue vs visual token offsets',sum(x[2] for x in rows))
