"""Rebuild the eight fixed, local audition clips with the actual film voices."""
from pathlib import Path
import subprocess

import numpy as np
from kokoro_onnx import Kokoro
from characters import catalog
from local_voice import ROOT, RATE, take
from story.mandarin import VOICES, units


def main(out):
    out.mkdir(exist_ok=True,parents=True)
    library = ROOT / 'local-voice'
    tts = Kokoro(str(library / 'model.onnx'), str(library / 'voices.bin'))
    lines = {'zh': units('窗外的雨停了。我们出去走走吧。'),
             'en': "The rain has stopped. Let's go for a walk.".split()}
    for lang,words in lines.items():
        zh = lang=='zh'
        for key in catalog['voices']:
            speaker=VOICES[key] if zh else key
            runs=[dict(i=0,j=len(words),role='lead',voice=speaker)]
            parts,marks,_,sr=take(tts,words,runs,zh,.92 if zh else .79)
            samples=np.concatenate(parts).astype('<f4')
            if len(marks)!=len(words) or sr!=RATE or not np.isfinite(samples).all() or not .005<samples.std()<1:
                raise ValueError('invalid preview')
            file=out/f'{lang}-{key}.mp3'
            subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-f','f32le','-ar',str(sr),
                            '-ac','1','-i','pipe:0','-af','loudnorm=I=-18:TP=-1.5:LRA=7',
                            '-ar','24000','-b:a','56k','-map_metadata','-1',str(file)],
                            input=samples.tobytes(),check=True)
            print(file.name,speaker,round(len(samples)/sr,2),file.stat().st_size)


if __name__=='__main__':
    main(Path(__file__).resolve().parents[1]/'public'/'stickman-voices')
