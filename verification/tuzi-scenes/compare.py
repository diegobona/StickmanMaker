"""Same narration and choreography, two separate local renders. No API access."""
from pathlib import Path
import hashlib, json, subprocess, tempfile, sys
import soundfile as sf
import numpy as np

root=Path(__file__).resolve().parent
jobs={
    'courage': (['classroom-day']*2+['gym-day']*8, 'CLASSROOM    /    GYM'),
    'kindness': (['bakery-day']*6+['hospital-day']*4, 'BAKERY    /    HOSPITAL'),
    'mystery': (['train-station-night']*5+['castle-night']*4+['train-station-night']*2, 'TRAIN STATION    /    CASTLE'),
}
plates,title=jobs[sys.argv[1]]
root=root/sys.argv[1]
def data(path):return json.loads(path.read_bytes())
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def run(*args):
    return subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-nostdin',*args],check=True,capture_output=True)

before=root/'builtin'
after=root/'ai'
for name in ('input.json','voice.wav','speech.wav','music.wav','foley.wav','cast.json','timeline.json','captions.srt'):
    assert sha(before/name)==sha(after/name),name
assert np.array_equal(sf.read(before/'sound.wav')[0],sf.read(after/'sound.wav')[0])
assert sha(before/'film.mp4')!=sha(after/'film.mp4')
movie=root/'compare.mp4'
summary={}
for path in (before,after):
    report=data(path/'report.json')
    rows=data(path/'motion.json')['byShot']
    assert report['frames']==sum(x['frames'] for x in rows)==900
    assert report['seconds']==30
    assert report['sha256']==sha(path/'film.mp4')
    assert not report['warnings'],report['warnings']
    assert min(report['levels'].values())>0
    expected=['built-in']*len(rows)
    if path==after:
        expected=plates
    assert [r['background'] for r in rows]==expected
    assert report['motion']['backgroundShots']==sum(id!='built-in' for id in expected)
    assert all(r['maxGripError']<=2 and r['maxFloorError']<=2 for r in rows)
    for r in rows: del r['background']
    if path==before:ref=rows
    else:assert rows==ref
    summary[path.name]=dict(elapsed=report['elapsedSeconds']['qc'],shots=len(rows),frames=900,sha256=report['sha256'])
with tempfile.TemporaryDirectory() as tmp:
    board=Path(tmp)/'board.png'
    subprocess.run(['node','-e',"""
const {createCanvas,GlobalFonts}=require('/app/node_modules/@napi-rs/canvas')
GlobalFonts.registerFromPath('/app/vendor/engine/assets/Poppins-ExtraBold.ttf','Title')
GlobalFonts.registerFromPath('/app/vendor/engine/assets/Poppins-SemiBold.ttf','Body')
const C=createCanvas(1152,1104),g=C.getContext('2d')
g.fillStyle='#101c2b';g.fillRect(0,0,1152,1104)
g.textAlign='center';g.textBaseline='middle'
function label(x,s,c){g.fillStyle=c;g.font='28px Title';g.fillText(s,x,43)}
label(296,'BUILT-IN', '#ffdb9a')
label(856,'AI BACKGROUND', '#85f6de')
g.font='20px Body';g.fillStyle='#e1eafa'
g.fillText('SAME SCRIPT    ·    SAME AUDIO    ·    '+process.argv[2]+'',576,1072)
require('fs').writeFileSync(process.argv[1],C.toBuffer('image/png'))
""",str(board),title],check=True)
    run('-loop','1','-framerate','30','-i',str(board),'-i',str(before/'film.mp4'),'-i',str(after/'film.mp4'),
        '-filter_complex','[1:v]scale=540:960:flags=lanczos[l];[2:v]scale=540:960:flags=lanczos[r];[0:v][l]overlay=26:78:shortest=1[a];[a][r]overlay=586:78:shortest=1[v]',
        '-map','[v]','-map','2:a','-c:v','libx264','-preset','veryfast','-crf','16','-threads','5',
        '-pix_fmt','yuv420p','-c:a','copy','-movflags','+faststart','-t','30',str(movie))
    run('-ss','11.3','-i',str(movie),'-frames:v','1','-vf','scale=864:828','-q:v','2',str(root/'compare.jpg'))
    progress=run('-xerror','-i',str(movie),'-progress','pipe:1','-f','null','-').stdout.decode()
    assert 'frame=900\n' in progress and 'progress=end' in progress
summary['comparison']=dict(frames=900,sha256=sha(movie),sameAudio=True,sameTimeline=True,sameMotion=True)
print(json.dumps(summary,indent=2))
(root/'verified.json').write_text(json.dumps(summary,indent=2))
