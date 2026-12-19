"""Recompile C13 inputs and sample actual characters in every rendered frame."""
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

root=Path(__file__).resolve().parent.parent
sys.path.insert(0,str(root/'director-contract'))
from audit import check,read,inspect

app=Path(sys.argv[1]).resolve()
total=0
for ref in sorted(root.glob('topic-*/after')):
    if not (ref/'replay/input.json').is_file():continue
    with TemporaryDirectory() as td:
        d=Path(td)
        check(app,ref,d)
        plan=read(d/'timeline.json')
        subprocess.run(['node',str(app/'vendor/engine/stage.cjs'),'--probe'],cwd=d,check=True,timeout=90)
        rows=read(d/'motion.json')['byShot']
        assert sum(r['frames'] for r in rows)==900
        total+=900
        events=plan['attribution']['events']
        wrong=0
        for row in rows:
            for i,counts in row.get('spokenEvents',{}).items():
                e=next(e for e in events if e['i']==int(i))
                if e['quoted']:
                    wrong+=sum(v for k,v in counts.items() if k!=e['speaker'])
        prev=next((ref/'runs').glob('*/report.json'))
        assert read(prev)['motion']['speakingFrames']==sum(r['speaking'] for r in rows)
        print(prev.parent.name,'speaking',read(prev)['motion']['speakingFrames'],'->',
              sum(r['speaking'] for r in rows),'wrong',wrong,flush=True)
        assert not wrong
print('PASS',total,'frames')
old=root/'same-topic/runs/T8/timeline.json'
print('Interview archived timeline only',inspect(read(old),' '.join(w['w'] for w in read(old)['words'])))
