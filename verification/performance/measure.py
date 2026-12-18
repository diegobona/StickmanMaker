"""Run under the PREVIOUS offline image. Instrument only the existing projected
prop samples, in a temporary renderer, and leave the old source and films intact."""
import json, subprocess, tempfile
from pathlib import Path

root=Path(__file__).resolve().parent
stage=Path('/app/vendor/engine/stage.cjs')
src=stage.read_text()
marker=' const stats=currentStats(),mapped=projected(x,y)'
assert src.count(marker)==1
src=src.replace(marker,marker+'''
 if(!stats.last){
  const before=samples.get(index-1)?.last
  if(before)stats.joinDelta=Math.hypot(mapped[0]-before[0],mapped[1]-before[1])
 }
''')
results=[]
for name in ('kitchen','library','phone'):
    old=root.parent/'motion'/name
    assert (old/'timeline.json').read_bytes()==(root/name/'timeline.json').read_bytes()
    with tempfile.TemporaryDirectory() as cwd:
        work=Path(cwd)
        (work/'timeline.json').write_bytes((old/'timeline.json').read_bytes())
        # Relative imports are resolved from the original module path.
        subprocess.run(['node','-e',"""
        const file='/app/vendor/engine/stage.cjs'
        const Mod=require('node:module')
        const m=new Mod(file)
        m.filename=file
        m.paths=Mod._nodeModulePaths('/app/vendor/engine')
        process.argv[2]='--probe'
        m._compile(require('node:fs').readFileSync(0,'utf8'),file)
        """],cwd=cwd,input=src,text=True,check=True)
        before=json.loads((work/'motion.json').read_bytes())['byShot']
        after=json.loads((root/name/'motion.json').read_bytes())['byShot']
        for a,b in zip(before,after):
            if b.get('join'):
                results.append(dict(name=name,shot=b['n'],item=b['item'],before=a['joinDelta'],after=b['joinDelta']))
(root/'continuity.json').write_text(json.dumps(results,indent=2))
print(results)
