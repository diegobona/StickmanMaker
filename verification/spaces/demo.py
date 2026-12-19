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


pairs=[
    ('早上，','In the morning'),
    ('我在健身房里发誓，','I swear inside the gym'),
    ('今天一定要管住嘴。','Today I will control my appetite'),
    ('回家的路上，','On my way home'),
    ('我路过一家面包店。','I walk past a bakery'),
    ('我没进去。','I did not go inside'),
    ('我特意站到了面包店对面。','I stand across the street from the bakery'),
    ('可是闭上眼睛，','But I close my eyes'),
    ('我就想象自己坐在面包店里，','I imagine sitting inside the bakery'),
    ('咬了一大口刚出炉的面包。','I take a big bite of warm bread'),
    ('我睁开眼睛，','I open my eyes'),
    ('人还在马路对面。','I am still across the street'),
    ('我松了口气。','I breathe a sigh of relief'),
    ('后来我还是走进了面包店。','Later I enter the bakery'),
    ('毕竟，','After all'),
    ('想象力也得吃饭呀。','Even my imagination needs food'),
]
def main():
    dest=Path(__file__).resolve().parent/'demo'
    app=Path(sys.argv[1]).resolve()
    cast=resolve_cast(None)
    cast['spec']['dialogue']=False
    text=''.join(t for t,_ in pairs)
    assert 95<=len(HAN.findall(text))<=148
    request=dict(text=text,cast=cast,storyboard=dict(lines=[s for _,s in pairs]))
    with TemporaryDirectory() as td:
        work=Path(td)
        (work/'input.json').write_text(json.dumps(request,ensure_ascii=False),encoding='utf8')
        for script,*flags in [('local_voice.py',),('render.py','--backdrops'),('render.py',)]:
            subprocess.run([sys.executable,str(app/script),*flags],cwd=work,check=True,timeout=600)
        t=json.loads((work/'timeline.json').read_bytes())
        assert not any(t.get(k) for k in ('pov','fixtures','memory','encounter','disguise','conversation','trajectory','support'))
        assert ''.join(c['text'] for c in t['captions'])==text
        rows=json.loads((work/'motion.json').read_bytes())['byShot']
        assert sum(r['frames'] for r in rows)==900
        assert [r['background'] for r in rows if r['site']['plane']=='imagined']==['bakery-day']*2
        restored=next(i for i,r in enumerate(rows) if r['site']['relation']=='restore')
        assert rows[restored]['site']['angle']=='across' and rows[restored]['background']=='built-in'
        assert all('handling' not in s for s in t['shots'][restored:])
        assert rows[-1]['background']=='bakery-day'
        assert all(r['background']=='built-in' for r in rows if r.get('exteriorFrames'))
        assert not json.loads((work/'report.json').read_bytes())['warnings']
        print('Inventory',json.loads((work/'background-inventory.json').read_bytes()))
        print('Locations',[(r.get('site',{}).get('relation'),r.get('site',{}).get('place'),r['background']) for r in rows])
        dest.mkdir(parents=True,exist_ok=True)
        for name in ('film.mp4','captions.srt','report.json','input.json','voice.wav','motion.json','timeline.json','shots.jpg','background-inventory.json'):
            shutil.copyfile(work/name,dest/name)
        print('PASS Mandarin preview',len(t['shots']),'shots')
if __name__=='__main__': main()
