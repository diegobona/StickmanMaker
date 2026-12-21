"""Shared offline dialogue, clock and final mux. Runs only in the render sandbox."""
import json
from pathlib import Path
import re
import subprocess
import numpy as np
import soundfile as sf
from mix import Mixer
import score

SR = Mixer.sr
BANK = ('zm_yunxi','zf_xiaobei','zm_yunjian','zf_xiaoxiao')


def voices(lines):
    from kokoro_onnx import Kokoro
    from misaki.zh import ZHG2P
    tts = Kokoro('model.onnx','voices.bin')
    zh = ZHG2P()
    names = list(dict.fromkeys(l['speaker'] for l in lines if l['speaker']))
    for line in lines:
        name = line['speaker']
        text = line['text']
        if not name or not text:
            yield np.zeros(0,np.float32)
            continue
        voice = getattr(score,'VOICES',{}).get(name)
        if voice not in BANK:
            voice = BANK[names.index(name)%len(BANK)]
        rate = float(np.clip(getattr(score,'SPEED',{}).get(line['line'],1),.85,1.2))
        chunks = []
        for part in re.findall(r'.{1,75}(?:[。？！；，,.!?]|$)|.{1,75}',text):
            if not re.search(r'\w',part):
                continue
            phones = zh(part)[0]
            wav, sr = tts.create(phones,voice=voice,speed=rate,is_phonemes=True)
            if sr != SR or not len(wav):
                raise ValueError('invalid speech')
            chunks.append(wav)
        wave = np.concatenate(chunks) if chunks else np.zeros(0,np.float32)
        if len(wave):
            wave = wave * min(5,.145/max(1e-6,float(np.sqrt(np.mean(wave**2)))))
        yield wave.astype(np.float32)


def fit(wave, factor):
    if factor<=1 or len(wave)<2048:
        return wave
    stream = subprocess.run(['ffmpeg','-v','error','-f','f32le','-ar',str(SR),'-ac','1','-i','-',
                             '-af',f'atempo={factor:.6f}','-f','f32le','-'],
                            input=wave.tobytes(),capture_output=True,check=True)
    return np.frombuffer(stream.stdout,dtype=np.float32)


def timeline(story):
    lines = story['lines']
    waves = list(voices(lines))
    n = story['seconds']*SR
    voice = np.zeros(n,np.float32)
    speaking = np.zeros_like(voice)
    # Share available slack between silent acting, speaker changes and reactions.
    weights = np.array([.28 if len(w) else max(1.5,len(l['text'])/8) for w,l in zip(waves,lines)])
    wanted = sum(map(len,waves))
    slack = min(.3*n, int(SR*(.32+.48*weights.sum())))
    if wanted > n-slack:
        waves = [fit(w,wanted/(n-slack)) for w in waves]
    free = n-sum(map(len,waves))
    if free<0:
        raise ValueError('speech exceeds duration')
    lead = min(int(.16*SR),free//4)
    gaps = np.floor((free-lead)*weights/weights.sum()).astype(int)
    cursor = 0
    for i,(line,wave) in enumerate(zip(lines,waves)):
        a = cursor+(lead if i==0 else 0)
        b = a+len(wave)
        end = b+int(gaps[i]) if i+1<len(lines) else n
        voice[a:b] = wave
        speaking[a:b] = 1
        mouth = []
        if len(wave) and line['speak']:
            buf = np.pad(wave,(0,-len(wave)%800)).reshape(-1,800)
            rms = np.sqrt(np.mean(buf**2,axis=1))
            mouth = np.round(np.clip((rms-.008)*5,0,1),3).astype(float).tolist()
        line.update(start=cursor/SR,end=end/SR,voiceStart=a/SR,voiceEnd=b/SR,mouth=mouth)
        cursor = end
    tl = dict(size=story['size'],seconds=story['seconds'],lines=lines)
    return tl, voice, speaking


def main():
    tl,voice,speaking = timeline(json.loads(Path('script.json').read_text()))
    Path('timeline.json').write_text(json.dumps(tl,ensure_ascii=False,allow_nan=False))
    with subprocess.Popen(['node','render.cjs']) as video:
        try:
            m = Mixer(tl['seconds'])
            score.compose(tl,m)
            sf.write('mix.wav',m.finish(voice,speaking),SR,subtype='PCM_24')
        except Exception:
            video.kill()
            raise
        if video.wait():
            raise ValueError('encoding')
    subprocess.run(['ffmpeg','-y','-v','error','-i','video.mp4','-i','mix.wav','-c:v','copy',
                    '-c:a','aac','-b:a','192k','-movflags','+faststart','movie.mp4'],check=True)


if __name__=='__main__':
    main()
