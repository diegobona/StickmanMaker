"""Render the same scripts through the local speech, inventory, motion and film pipeline."""
from pathlib import Path
import sys, subprocess, json, time, shutil, tempfile
from fixtures import pairs
from characters import resolve_cast

base=Path(__file__).resolve().parent
app=Path(sys.argv[1]).resolve()
phase=sys.argv[2]
assert phase in ('before','review','after')
for key in sys.argv[3:] or pairs:
    folder=base/phase/key
    folder.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        work=Path(td)
        def run(*args):
            subprocess.run(args,check=True,cwd=work,timeout=550,stdout=subprocess.DEVNULL)
        start=time.monotonic()
        if phase=='before':
            cast=resolve_cast(None)
            cast['spec'].update(dialogue=True,guestVoice='am_michael')
            lines=pairs[key]
            data=dict(text=''.join(x for x,_ in lines),cast=cast,storyboard=dict(lines=[s for _,s in lines]),delivery='spoken')
            (work/'input.json').write_text(json.dumps(data,ensure_ascii=False),encoding='utf8')
            run(sys.executable,app/'local_voice.py')
        else:
            for file in ('voice.wav','input.json'):
                shutil.copyfile(base/'before'/key/file,work/file)
        timed=time.monotonic()
        run(sys.executable,app/'render.py','--backdrops')
        if phase!='review':
            run(sys.executable,app/'render.py')
        if phase!='after':
            run('node',app/'vendor/engine/stage.cjs','--probe')
            run('node',app/'vendor/engine/stage.cjs','--sheet')
        elapsed=dict(speech=round(timed-start,3),render=round(time.monotonic()-timed,3))
        (folder/'job.json').write_text(json.dumps(elapsed),encoding='utf8')
        for file in ('input.json','voice.wav','timeline.json','cast.json','review.jpg','motion.json','film.mp4','report.json','shots.jpg','captions.srt'):
            if (work/file).exists():shutil.copyfile(work/file,folder/file)
        p=json.loads((folder/'timeline.json').read_bytes())
        report=json.loads((folder/'report.json').read_bytes()) if phase!='review' else p
        print(key,elapsed,len(p['shots']),[v['kind'] for v in p.get('cameraTrack',[])],report.get('warnings'),flush=True)
