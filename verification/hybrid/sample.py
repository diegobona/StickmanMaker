"""Decode every frame and keep three samples per shot for timing and actor review."""
import json,subprocess,sys
from pathlib import Path
base=Path(__file__).resolve().parent
for name in json.loads((base/'stories.json').read_bytes()):
    d=base/'runs'/name
    if not (d/'report.json').is_file(): d=base/'recovered'/name
    if not (d/'report.json').is_file() or (d/'sample.jpg').is_file():continue
    plan=json.loads((d/'timeline.json').read_bytes())
    frames=[min(899,int((s['at']+t*(s['end']-s['at']))*30)) for s in plan['shots'] for t in (.17,.5,.83)]
    assert len(set(frames))==len(frames)
    filters="select="+"+".join("eq(n\\,%d)"%k for k in frames)
    filters+=f",scale=108:192,tile=9x{(len(frames)+8)//9}:padding=1:margin=1:color=black"
    progress=subprocess.run(['ffmpeg','-hide_banner','-v','error','-xerror','-i','film.mp4','-map','0:v','-map','0:a','-progress','pipe:1','-f','null','-'],cwd=d,check=True,capture_output=True).stdout
    assert b'frame=900\n' in progress and b'progress=end' in progress
    subprocess.run(['ffmpeg','-y','-hide_banner','-v','error','-xerror','-i','film.mp4','-vf',filters,'-frames:v','1','-q:v','3','sample.jpg'],cwd=d,check=True)
    (d/'decode.log').write_bytes(progress)
    print(name,len(frames),'samples',flush=True)
