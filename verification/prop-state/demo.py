"""Offline Mandarin playback fixture. Only the visual translation is supplied.
No role markup, scene hints, camera settings, shot times, prompts or network."""
from pathlib import Path
import json
import sys
import subprocess
from tempfile import TemporaryDirectory
import shutil
from story.mandarin import HAN
from characters import resolve_cast
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/"attribution"))
from compare import verify_frames

pairs=[
    ('我从桌上拿起一张白纸，','I pick up a sheet of paper from the table'),
    ('小心地把它对折。','I carefully fold it in half'),
    ('我打开桌上的盒子，','I open the box on the table'),
    ('把纸放了进去，','I put the paper into the box'),
    ('然后盖上盖子。','I close the lid'),
    ('我说：','I say'),
    ('“现在，','Now'),
    ('我要让这张纸消失。”','I will make this paper disappear'),
    ('妹妹打开盒子，','My sister opens the box'),
    ('从盒子里取出那张纸，','She takes the paper out of the box'),
    ('又把它递给了我。','She hands it to me'),
    ('我慢慢把纸展开。','I slowly unfold the paper'),
    ('她问：','She asks'),
    ('“纸还在呀，','The paper is still here'),
    ('那消失的是什么？”','So what disappeared'),
    ('我把纸揉成一团，','I crumple the paper into a ball'),
    ('小声说：','I whisper'),
    ('“我当魔术师的信心。”','My confidence as a magician'),
]
def main():
    dest=Path(__file__).resolve().parent/'demo'
    app=Path(sys.argv[1]).resolve()
    cast=resolve_cast(None)
    cast['spec']['dialogue']=True
    text=''.join(t for t,_ in pairs)
    assert 95<=len(HAN.findall(text))<=148
    request=dict(text=text,cast=cast,storyboard=dict(lines=[s for _,s in pairs]))
    with TemporaryDirectory() as td:
        work=Path(td)
        (work/'input.json').write_text(json.dumps(request,ensure_ascii=False),encoding='utf8')
        for script in ['local_voice.py','render.py']:
            subprocess.run([sys.executable,str(app/script)],cwd=work,check=True,timeout=600)
        t=json.loads((work/'timeline.json').read_bytes())
        assert not any(t.get(k) for k in ('pov','fixtures','memory','encounter','disguise','conversation','trajectory','support'))
        assert ''.join(c['text'] for c in t['captions'])==text
        rows=json.loads((work/'motion.json').read_bytes())['byShot']
        events=[e for s in t['shots'] for e in s.get('handling',{}).get('events',[])]
        assert [e['kind'] for e in events]=='pickup fold open store close open extract transfer unfold crumple'.split()
        assert len({e['key'] for e in events if e['kind'] not in ('open','close')})==1
        assert not json.loads((work/'report.json').read_bytes())['warnings']
        assert sum(r['frames'] for r in rows)==900
        counts=verify_frames(t,rows,'LGL')
        assert sum(counts)==sum(r['speaking'] for r in rows)
        print('Utterance mouth frames',counts)
        dest.mkdir(parents=True,exist_ok=True)
        for name in ('film.mp4','captions.srt','report.json','input.json','voice.wav','motion.json','timeline.json','shots.jpg'):
            shutil.copyfile(work/name,dest/name)
        print('PASS Mandarin preview',len(t['shots']),'shots')
if __name__=='__main__': main()
