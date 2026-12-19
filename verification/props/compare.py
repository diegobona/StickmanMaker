"""Side by side from the actual movies. Only the edit list is specific to the examples."""
import subprocess, json
from pathlib import Path
from tempfile import TemporaryDirectory

base=Path(__file__).resolve().parent
# One-based inclusive shot numbers, no timing or scene modifications.
cuts=[
    ('w1',1,2,'Machine and controls'),
    ('p1',7,7,'Color and clothing'),
    ('w2',6,6,'Expressing an intention'),
    ('k2',1,3,'Keeping a package in view'),
    ('s1',7,8,'A familiar face'),
    ('s2',9,10,'A missing utensil')
]
def ff(*args):
    return subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-xerror',*args],
        check=True,stdout=subprocess.PIPE).stdout
def read(d):
    return json.loads((d/'timeline.json').read_bytes())['shots']

def compare(base,old_root,cuts,cover=6.8):
    with TemporaryDirectory(dir=base) as work:
        tmp=Path(work)
        parts=[]
        total=0
        for i,(name,a,b,title) in enumerate(cuts):
            new=base/'after'/name
            old=old_root/name
            if not (old/'film.mp4').is_file():
                old=old_root.parent/'recovered'/name
            shots=read(new)
            assert all((x['at'],x['end'],x['text'])==(y['at'],y['end'],y['text']) for x,y in zip(read(old),shots,strict=True))
            start=round(shots[a-1]['at']*30)
            stop=round(shots[b-1]['end']*30)
            offset=str(start/30)
            duration=(stop-start)/30
            total+=stop-start
            board=tmp/'board.png'
            subprocess.run(['node','-e',"""
    const {createCanvas,GlobalFonts}=require((process.env.C09_APP||'/app')+'/node_modules/@napi-rs/canvas')
    GlobalFonts.registerFromPath((process.env.C09_APP||'/app')+'/vendor/engine/assets/Poppins-ExtraBold.ttf','Title')
    const canvas=createCanvas(1152,1120),g=canvas.getContext('2d')
    g.fillStyle='#111a2c';g.fillRect(0,0,1152,1120)
    g.textAlign='center';g.textBaseline='middle'
    g.font='31px Title';g.fillStyle='#ffca81';g.fillText('BEFORE',294,45)
    g.fillStyle='#7ef3ca';g.fillText('AFTER',858,45)
    g.font='25px Title';g.fillStyle='#f1f5ff';g.fillText(process.argv[2],576,1081)
    require('node:fs').writeFileSync(process.argv[1],canvas.toBuffer('image/png'))
    """,board,f'{i+1:02d}   /   {title}'],check=True)
            part=tmp/f'{i}.mkv'
            ff('-loop','1','-framerate','30','-i',board,
                '-ss',offset,'-i',old/'film.mp4','-ss',offset,'-i',new/'film.mp4',
                '-filter_complex','[1:v]scale=540:960[l];[2:v]scale=540:960[r];[0:v][l]overlay=24:86[one];[one][r]overlay=588:86[v]',
                '-map','[v]','-map','2:a','-af',f'afade=in:d=0.035,afade=out:st={duration-.045}:d=0.04',
                '-c:v','libx264','-preset','veryfast','-threads','4','-crf','17','-pix_fmt','yuv420p',
                '-c:a','pcm_s16le','-t',str(duration),part)
            parts.append(part)
        listing=tmp/'list.txt'
        listing.write_text(''.join(f"file '{p.name}'\n" for p in parts))
        movie=base/'compare.mp4'
        ff('-f','concat','-safe','1','-i',listing,'-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',movie)
        decoded=ff('-i',movie,'-map','0:v','-map','0:a','-progress','pipe:1','-f','null','-').decode()
        assert f'frame={total}\n' in decoded and 'progress=end' in decoded,decoded[-240:]
        ff('-ss',str(cover),'-i',movie,'-frames:v','1','-vf','scale=864:840','-q:v','2',base/'compare.jpg')
        print(len(parts),'pairs,',total,'decoded frames,',round(total/30,2),'seconds')

if __name__=='__main__':
    compare(base,base.parent/'hybrid'/'runs',cuts)
