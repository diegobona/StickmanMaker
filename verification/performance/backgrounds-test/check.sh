#!/usr/bin/env bash
# Offline regression, run under the renderer with /tests mounted and PYTHONPATH=/app/vendor/engine:/app/vendor:/app.
set -eu
cd /tests/performance
if [ "${1:-}" = "--prepare" ];then
mkdir -p backgrounds-test
cd backgrounds-test
python - <<'PY'
from story.planner import build
import json
text='I entered a museum. I smiled. I went to the gym. I stood in the kitchen.'
w=text.split()
ws=[dict(word=v,a=i*29.6/len(w),b=(i+.91)*29.6/len(w)) for i,v in enumerate(w)]
x=build(text,ws)
print([(s['text'],s['item']) for s in x['shots']])
open('timeline.json','w').write(json.dumps(x))
PY
node /app/vendor/engine/stage.cjs --backdrops
cat background-plan.json
node - <<'JS'
const {createCanvas}=require('/app/node_modules/@napi-rs/canvas')
const C=createCanvas(941,1672),g=C.getContext('2d')
g.fillStyle='#ecc9ab';g.fillRect(0,0,941,1672)
g.fillStyle='#aad9ce';g.fillRect(0,0,941,1087)
g.lineWidth=9;g.strokeStyle='#303d51'
for(let i=0;i<2;i++){
  g.fillStyle='#fff1d8';g.fillRect(83+441*i,229,330,409)
  g.strokeRect(83+441*i,229,330,409)
  g.fillStyle=i?'#508595':'#F49F63';g.beginPath();g.arc(244+441*i,394,117,0,Math.PI*2);g.fill()
}
g.fillStyle='#303d51';g.fillRect(0,1081,941,12)
require('fs').writeFileSync('fixture.png',C.toBuffer('image/png'))
JS
else
cd backgrounds-test
node /app/vendor/engine/stage.cjs --sheet
node /app/vendor/engine/stage.cjs --probe
python - <<'PY'
import json,tempfile,subprocess,pathlib,shutil
from pathlib import Path
def read(wd):return json.loads((wd/'motion.json').read_bytes())['byShot']
a=read(Path('.'))
print([s['background'] for s in a])
assert [s['background'] for s in a]==['museum-day','museum-day','gym-day','built-in']
with tempfile.TemporaryDirectory() as wd:
 d=Path(wd)
 shutil.copy('timeline.json',d)
 (d/'backgrounds').mkdir()
 (d/'backgrounds'/'gym-day.img').write_bytes(b'bad')
 subprocess.run(['node','/app/vendor/engine/stage.cjs','--probe'],cwd=d,check=True)
 b=read(d)
 assert all(s['background']=='built-in' for s in b)
 for s in a+b: del s['background']
 assert a==b
print('PASS missing and corrupt fallback, two consecutive museum shots, indoor switch, kitchen preset, frame/pose and hand metrics unchanged')
PY
cd ..
python - <<'PY'
import subprocess, tempfile,json
from pathlib import Path
for name in ('kitchen','garden','phone','desk','bike','stage','library','duo','solo'):
 with tempfile.TemporaryDirectory() as wd:
  d=Path(wd)
  for f in ('timeline.json','cast.json'):
   (d/f).write_bytes((Path(name)/f).read_bytes())
  subprocess.run(['node','/app/vendor/engine/stage.cjs','--backdrops'],cwd=d,check=True)
  assert json.loads((d/'background-plan.json').read_bytes())==[],name
print('PASS all 9 videos use only their built-in sets. No background requests.')
PY
fi
