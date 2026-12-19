from pathlib import Path
import json, subprocess,shutil
base=Path(__file__).resolve().parent
jobs=json.loads((base/'measured.json').read_bytes())
assert len(jobs)==10
ready=[j for j in jobs if 'shots' in j]
files=[j['folder']+'/'+j['id']+'/film.mp4' for j in ready]
Path('playlist.txt').write_text(''.join("file '"+f+"'\n" for f in files))
audio=[]
filters=[]
for i,(file,job) in enumerate(zip(files,ready),1):
    assert job['id'].isalnum()
    audio+=['-i',file]
    filters.append(f'[{i}:a]atrim=duration=30,asetpts=PTS-STARTPTS[a{i}]')
n=len(files)
filters.append(''.join(f'[a{i}]' for i in range(1,n+1))+f'concat=n={n}:v=0:a=1[a]')
subprocess.run(['ffmpeg','-nostdin','-y','-xerror','-v','error','-f','concat','-safe','1','-i','playlist.txt',*audio,
    '-filter_complex',';'.join(filters),'-map','0:v','-map','[a]','-c:v','copy','-c:a','aac','-b:a','192k',
    '-movflags','+faststart','-t',str(n*30),'ten-films.mp4'],check=True)
progress=subprocess.run(['ffmpeg','-v','error','-xerror','-i','ten-films.mp4','-progress','pipe:1','-f','null','-'],check=True,capture_output=True).stdout.decode()
assert f'frame={900*n}\n' in progress and 'progress=end' in progress
Path('reel.log').write_text(progress)
print(n,'reels',n*900,'frames verified')
