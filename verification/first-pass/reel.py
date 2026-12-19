"""Concatenate successful original video streams in submission order for review."""
import json
import subprocess
from pathlib import Path

root=Path(__file__).resolve().parent
rows=json.loads((root/'measured.json').read_bytes())['rows']
assert len(rows)==16
ready=[r for r in rows if r['ready']]
playlist=[]
meta=[';FFMETADATA1']
inputs=[]
filters=[]
for i,r in enumerate(ready,1):
    assert r['id'].isalnum()
    f=f"runs/{r['id']}/film.mp4"
    playlist.extend([f"file '{f}'",'duration 30'])
    inputs.extend(['-i',f])
    filters.append(f'[{i}:a]atrim=duration=30,asetpts=PTS-STARTPTS[a{i}]')
    meta.extend(['[CHAPTER]','TIMEBASE=1/1000',f'START={(i-1)*30000}',f'END={i*30000}',
                 f"title={r['id']} {r['title']}"])
n=len(ready)
filters.append(''.join(f'[a{i}]' for i in range(1,n+1))+f'concat=n={n}:a=1:v=0[a]')
(root/'playlist.txt').write_text('\n'.join(playlist)+'\n',encoding='utf8')
(root/'chapters.txt').write_text('\n'.join(meta)+'\n',encoding='utf8')
def ff(*args):
    return subprocess.run(['ffmpeg','-nostdin','-v','error','-xerror',*args],check=True,
                          cwd=root,stdout=subprocess.PIPE).stdout.decode()
ff('-y','-f','concat','-safe','1','-i','playlist.txt',*inputs,'-f','ffmetadata','-i','chapters.txt',
   '-map_chapters',str(n+1),'-filter_complex',';'.join(filters),'-map','0:v:0','-map','[a]',
   '-c:v','copy','-c:a','aac','-b:a','224k','-movflags','+faststart','-t',str(30*n),'first-pass.mp4')
log=ff('-i','first-pass.mp4','-map','0:v:0','-map','0:a:0','-progress','pipe:1','-f','null','-')
assert f'frame={n*900}\n' in log and 'progress=end' in log
(root/'reel.log').write_text(log,encoding='utf8')
chapters=ff('-i','first-pass.mp4','-f','ffmetadata','-')
assert chapters.count('[CHAPTER]')==n and all(f"title={r['id']} {r['title']}" in chapters for r in ready)
print('Verified',n,'chapters,',n*30,'seconds,',n*900,'frames')
