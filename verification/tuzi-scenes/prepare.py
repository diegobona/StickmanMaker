"""Offline only. Run inside the local renderer with /tests/tuzi-scenes as cwd."""
from pathlib import Path
from characters import catalog
from story.planner import build
import os, json, subprocess, time, shutil

root = Path(__file__).resolve().parent
stories = json.loads((root/'stories.json').read_bytes())
for name,text in stories.items():
    spec = dict(catalog["defaults"], dialogue=True, voice='af_heart')
    value = dict(text=text, cast=dict(version=1, spec=spec))
    folder = root/name
    folder.mkdir(exist_ok=True)
    source = folder/'input.json'
    if not (folder/'voice.wav').exists() or any(json.loads(source.read_bytes()).get(k)!=v for k,v in value.items()):
        source.write_text(json.dumps(value))
        t=time.perf_counter()
        subprocess.run(['python','/app/local_voice.py'], cwd=folder,check=True)
        (folder/'speech-time.json').write_text(json.dumps(round(time.perf_counter()-t,3)))
    data=json.loads(source.read_bytes())
    timeline=build(text,data['words'])
    for mode in ['ai','builtin']:
        d=folder/mode
        d.mkdir(exist_ok=True)
        for f in ('voice.wav','input.json'):
            shutil.copyfile(folder/f,d/f)
        (d/'timeline.json').write_text(json.dumps(timeline))
        (d/'cast.json').write_text(json.dumps(value['cast']))
        for flag in ['--backdrops','--sheet']:
            subprocess.run(['node','/app/vendor/engine/stage.cjs',flag],cwd=d,check=True,
                           env=dict(os.environ,STICKMAN_PREVIEW_LIBRARY=str(int(mode=='ai'))))
    print(name,timeline['warnings'],json.loads((d/'background-plan.json').read_bytes()), flush=True)
