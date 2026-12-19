"""Pin both checkouts, voice files and background library. Never read credentials."""
import hashlib, json, sys
from pathlib import Path
from datetime import datetime,timezone
root=Path(sys.argv[3]).resolve() if len(sys.argv)>3 else Path(__file__).resolve().parent
source=root.parents[1]/'web'
runtime=Path(sys.argv[1]).resolve()
def sha(p):
    with p.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()
def snapshot(base):
    items={}
    for directory in ['src/stickman','renderer/story','renderer/vendor','renderer/preview-cache','renderer/local-voice','commerce/migrations']:
        for f in sorted((base/directory).rglob('*')):
            if f.is_file() and not f.name.endswith('.pyc'):
                items[str(f.relative_to(base))]=sha(f)
    for name in ['renderer/*.py','src/starter-combined.ts','src/routes/index.tsx','cloudflare.config.ts','vite.config.ts','pnpm-lock.yaml']:
        for f in sorted(base.glob(name)):
            items[str(f.relative_to(base))]=sha(f)
    return items
a,b=snapshot(source),snapshot(runtime)
assert a.keys()==b.keys(),a.keys()^b.keys()
differences=[n for n in a if a[n]!=b[n]]
assert set(differences)=={'src/stickman/container.ts','cloudflare.config.ts','renderer/server.py'},differences
assert 'renderer/vendor/engine/stage.cjs' in a
files=dict(source=a,runtime=b)
key=hashlib.sha256(json.dumps(files,sort_keys=True).encode()).hexdigest()
path=root/sys.argv[2]/'freeze.json'
if len(sys.argv)>4:
    previous=json.loads(Path(sys.argv[4]).read_bytes())['files']['source']
    lost=[k for k,v in previous.items() if a.get(k)!=v]
    assert not lost,('Previous engine changed',lost)
if not path.exists():
    with path.open('x') as fp:json.dump(dict(utc=datetime.now(timezone.utc).isoformat(),sha=key,files=files),fp,indent=2)
assert json.loads(path.read_bytes())['sha']==key,'Source changed during first pass'
print('Frozen',len(a),'paths per checkout',key,'local infrastructure differences',differences)
