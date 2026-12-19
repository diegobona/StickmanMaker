"""Re-use C12 word clocks, exercise the actual renderer through the inventory cut,
then sample shots and draw every frame. No synthesis, image service or paid retries.
Run in the renderer's Python + Node environment with --renderer /app."""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
from collections import Counter
import hashlib
import json
import statistics
import subprocess
import sys
import wave

base=Path(__file__).resolve().parent
old=base.parent/'first-pass'
def read(path):
    return json.loads(path.read_bytes())


def replay(app,code,script,plan,output=None):
    first=old/'runs'/code
    if not (first/'timeline.json').exists():
        assert code=='E1' and not (first/'report.json').exists()
        return None
    orig=read(first/'timeline.json')
    words=[dict(word=m['w'],a=m['a'],b=m['b']) for m in orig['words']]
    assert ' '.join(w['word'] for w in words)==script
    data=dict(cast=read(first/'report.json')['cast'],text=script,words=words,storyboard=plan)
    with TemporaryDirectory() as td:
        work=Path(td)
        def run(*args):
            subprocess.run(args,cwd=work,check=True,timeout=120,stdout=subprocess.DEVNULL)
        (work/'input.json').write_text(json.dumps(data),encoding='utf8')
        # Audio is unused in inventory mode. Never extract a mixed track as narration.
        with wave.open(str(work/'voice.wav'),'wb') as out:
            out.setparams((1,2,48000,0,'NONE',''))
            out.writeframes(bytes(30*48000*2))
        run(sys.executable,str(app/'render.py'),'--backdrops')
        p=read(work/'timeline.json')
        expected={'local':'local-minilm','structured':'structured','partial':'partial'}[plan['validation']['strategy']]
        assert p['planner']==expected
        assert ' '.join(c['text'] for c in p['captions'])==script
        assert ' '.join(s['text'] for s in p['shots'])==script
        assert all(a['w']==b['w'] and max(abs(a[k]-b[k]) for k in ('a','b'))<1e-8
                   for a,b in zip(p['words'],orig['words'],strict=True))
        for group,i,j in [('shots','at','end'),('captions','a','b')]:
            seq=p[group]
            assert seq[0][i]==0 and seq[-1][j]==30
            assert all(a[j]==b[i] for a,b in zip(seq,seq[1:]))
        for flag in ('--sheet','--probe'):
            run('node',str(app/'vendor/engine/stage.cjs'),flag)
        rows=read(work/'motion.json')['byShot']
        assert len(rows)==len(p['shots']) and sum(s['frames'] for s in rows)==900
        dest=(output if output is not None else base/'review')/code
        dest.mkdir(parents=True,exist_ok=True)
        for name in ('timeline.json','motion.json','review.jpg','background-inventory.json'):
            (dest/name).write_bytes((work/name).read_bytes())
        def counts(t):
            return dict(shots=len(t['shots']),bound=sum(bool(s['item']) for s in t['shots']),
                        warnings=dict(Counter(w['code'] for w in t['warnings'] if not w['code'].startswith('planner_'))))
        return dict(before=counts(orig),now=counts(p),frames=sum(s['frames'] for s in rows),
            grip=max(s['maxGripError'] for s in rows),floor=max(s['maxFloorError'] for s in rows),
            empty=sum(s['frames']==0 for s in rows))


if __name__=='__main__':
    a=argparse.ArgumentParser()
    a.add_argument('--renderer',type=Path,default=Path('/app'))
    app=a.parse_args().renderer.resolve()
    scripts=read(old/'stories.json')
    totals=Counter()
    ms=[]
    report={}
    for f in sorted((base/'runs').glob('*.json')):
        entry=read(f)
        code=f.stem
        assert entry['id']==code and entry['attempted']
        script=scripts[code][1]
        assert entry['hash']==hashlib.sha256(script.encode()).hexdigest()
        plan=entry['plan']
        v=plan['validation']
        u=plan['usage']
        totals.update(u)
        totals[v['strategy']]+=1
        ms.append(plan['ms'])
        first=read(old/'runs'/code/'provider.json').get('error','structured')
        cost=round((u['input']-0.98*u['hit']+4*u['output'])/1e6,8)
        print(code,first,v['strategy'],cost,flush=True)
        report[code]=dict(original=first,validation=v,ms=plan['ms'],cny=cost,
                          replay=replay(app,code,script,plan))
    assert set(report)=={a+b for a in 'ABCDEFG' for b in '12'}
    (base/'results.json').write_text(json.dumps(report,indent=2),encoding='utf8')
    print(totals,statistics.median(ms),sum(ms),sum(s['cny'] for s in report.values()))
