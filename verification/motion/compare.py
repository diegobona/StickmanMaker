"""Edit existing synchronized A/B encodes only. No new prompts or stage directions."""
from pathlib import Path
import json,subprocess,tempfile

BASE=Path(__file__).resolve().parent
pairs=[
    ('kitchen',0,4,'Pick up & place'),
    ('phone',4,8,'Room changes'),
    ('desk',4,7,'Drawer contact'),
    ('garden',5,7,'Pouring water'),
    ('bike',4,8,'Riding & steering'),
    ('stage',7,10,'Playing music'),
]
def command(*args):
    subprocess.run(['ffmpeg','-loglevel','error','-hide_banner','-nostdin','-y',*args],check=True)
with tempfile.TemporaryDirectory() as work:
    folder=Path(work)
    parts=[]
    for n,(name,first,end,title) in enumerate(pairs):
        src=BASE/name
        old=BASE.parent/'semantic'/name
        d=json.loads((src/'timeline.json').read_text())
        assert d==json.loads((old/'timeline.json').read_text())
        shots=d['shots']
        start=max(0,round((shots[first]['at']-.09)*30))
        stop=round((shots[end-1]['end']-.09)*30)
        offset=str(start/30)
        duration=(stop-start)/30
        subprocess.run(['node','-e',"""
const {createCanvas,GlobalFonts}=require('/app/node_modules/@napi-rs/canvas')
GlobalFonts.registerFromPath('/app/vendor/engine/assets/Poppins-ExtraBold.ttf','Title')
const board=createCanvas(1152,1120),c=board.getContext('2d')
c.fillStyle='#101927'
c.fillRect(0,0,1152,1120)
c.textAlign='center'
c.textBaseline='middle'
function label(x,y,text,size,color){
 c.fillStyle=color
 c.font=size+'px Title'
 c.fillText(text,x,y)
}
label(294,47,'BEFORE',33,'#f8e4c7')
label(858,47,'AFTER',33,'#71efc2')
label(576,1081,process.argv[2],25,'#ecf1f9')
require('node:fs').writeFileSync(process.argv[1],board.toBuffer('image/png'))
""",str(folder/'board.png'),f'{n+1:02d}   /   {title}'],check=True)
        clip=folder/(name+'.mp4')
        command('-loop','1','-framerate','30','-i',str(folder/'board.png'),
             '-ss',offset,'-t',str(duration),'-i',str(old/'film.mp4'),
             '-ss',offset,'-t',str(duration),'-i',str(src/'film.mp4'),
             '-filter_complex','[1:v]scale=540:960[l];[2:v]scale=540:960[r];[0:v][l]overlay=24:86[first];[first][r]overlay=588:86[out]',
             '-map','[out]','-map','2:a','-af',f'afade=in:d=0.06,afade=out:st={duration-.09}:d=0.08',
             '-c:v','libx264','-preset','veryfast','-threads','5','-crf','17','-pix_fmt','yuv420p',
             '-c:a','aac','-b:a','192k','-t',str(duration),str(clip))
        parts.append(clip)
    (folder/'list.txt').write_text(''.join(f"file '{p}'\n" for p in parts))
    movie=BASE/'compare.mp4'
    command('-f','concat','-safe','0','-i',str(folder/'list.txt'),'-c','copy','-movflags','+faststart',str(movie))
    command('-xerror','-i',str(movie),'-progress','pipe:1','-f','null','-')
    command('-ss','2.3','-i',str(movie),'-frames:v','1','-vf','scale=864:840','-q:v','2',str(BASE/'compare.jpg'))
