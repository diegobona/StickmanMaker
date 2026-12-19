"""Seal the renderer before authoring the follow-up narrations. Never refresh implicitly."""
import hashlib
import json
from datetime import datetime, timezone
from replay import ROOT, APP

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def seal():
    paths = [APP / name for name in ('render.py','local_voice.py','vendor/engine/stage.cjs')]
    paths += [p for d in [APP/'story', APP/'vendor/engine', APP] for p in d.iterdir()
              if p.is_file() and p.suffix in {'.py','.cjs','.json'}]
    files = {str(p.relative_to(APP)):digest(p) for p in paths}
    code = hashlib.sha256(json.dumps(files,sort_keys=True).encode()).hexdigest()
    target = ROOT / 'engine.json'
    if not target.exists():
        with target.open('x') as f:
            json.dump(dict(at=datetime.now(timezone.utc).isoformat(),sha256=code,files=files),f,indent=2)
    saved=json.loads(target.read_bytes())
    if saved['sha256'] != code:
        raise RuntimeError('The local engine differs from the frozen version')
    return saved

if __name__=='__main__':
    result=seal()
    print(result['at'],result['sha256'],len(result['files']),'files')
