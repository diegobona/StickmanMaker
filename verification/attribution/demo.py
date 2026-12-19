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
from compare import verify_frames

pairs=[
    ('下班前，','Before leaving work'),
    ('我收到同事的短信：','I got a message from my colleague'),
    ('“老板要跟你聊聊。”','The boss wants to talk to you'),
    ('我心想：','I thought'),
    ('“完了，','Oh no'),
    ('这次一定是我犯错了。”','I must have made a mistake'),
    ('我深吸一口气，','I took a deep breath'),
    ('推开办公室的门。','I opened the office door'),
    ('他问：','He asked'),
    ('“知道今天为什么叫你来吗？”','Do you know why I called you in'),
    ('我说：','I said'),
    ('“我可以解释。”','I can explain'),
    ('“解释什么？”','Explain what'),
    ('“昨天的事。”','What happened yesterday'),
    ('他愣了一下，','He paused'),
    ('小声问：','and whispered'),
    ('“昨天又怎么了？','What happened yesterday'),
    ('我只是想问问，','I just wanted to ask'),
    ('你明天能不能替我上班？”','Can you cover my shift tomorrow'),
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
        counts=verify_frames(t,rows,'--GLGLG')
        assert sum(counts)==sum(r['speaking'] for r in rows)
        print('Utterance mouth frames',counts)
        dest.mkdir(parents=True,exist_ok=True)
        for name in ('film.mp4','captions.srt','report.json','input.json','voice.wav','motion.json','timeline.json','shots.jpg'):
            shutil.copyfile(work/name,dest/name)
        print('PASS Mandarin preview',len(t['shots']),'shots')
if __name__=='__main__': main()
