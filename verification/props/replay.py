"""Replay frozen hybrid inputs, never submit API jobs or change the original movies."""
from pathlib import Path
import json, subprocess, sys, shutil, os
from characters import resolve_cast
from story.planner import build

here = Path(__file__).resolve().parent
engine = Path(os.environ.get('C09_APP','/app'))/'vendor/engine/stage.cjs'
source = here.parent/'hybrid'
def read(path):
    return json.loads(path.read_bytes())

def original(name):
    run = source/'runs'/name
    return run if (run/'film.mp4').is_file() else source/'recovered'/name

def sheet(d, plan, cast):
    (d/'timeline.json').write_text(json.dumps(plan))
    (d/'cast.json').write_text(json.dumps(cast))
    subprocess.run(['node','--require',here/'audit.cjs',engine,'--sheet'],cwd=d,check=True,timeout=30)
    result = read(d/'labels.json')
    assert result['calls'] > 0
    return result['labels']

def replay(mode,names):
    total = shots = 0
    for name in names:
        src = original(name)
        inp = read(src/'input.json')
        d = here/mode/name
        d.mkdir(exist_ok=True,parents=True)
        if mode == 'before':
            plan = read(src/'timeline.json')
        else:
            plan = build(inp['text'],inp['words'],story=inp['storyboard'])
            assert plan['captions'] == read(src/'timeline.json')['captions']
        cast = resolve_cast(inp.get('cast'))
        labels = sheet(d,plan,cast)
        total += len(labels)
        shots += len(plan['shots'])
        print(name, labels, plan['warnings'], flush=True)
        if mode == 'after':
            assert not labels
            for file in ('input.json','voice.wav'):
                shutil.copyfile(src/file,d/file)
            subprocess.run(['node',engine,'--inventory'],cwd=d,check=True,timeout=30)
    print(shots,'shots,',total,'word labels')

if __name__ == '__main__':
    assert sys.argv[1] in ('before','after')
    replay(sys.argv[1],sys.argv[2:] or sorted(p.parent.name for p in (source/'runs').glob('??/input.json')))
