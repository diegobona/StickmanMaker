"""Timed narration for multi-shot films. Run inside an isolated production directory."""
from pathlib import Path
import json
import subprocess
import sys
import numpy as np
import soundfile as sf
from story.mandarin import speak, units
from story.fast import timeline, compose

ROOT = Path(__file__).resolve().parents[1]


def run(*args, timeout=90):
    subprocess.run(args, check=True, timeout=timeout, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL)


def write(name, data):
    Path(name).write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf8')


def allocate(times, total):
    if not 2*len(times) <= total <= 15*len(times) or not all(t > 0 for t in times):
        raise ValueError('duration budget')
    ideals = [total*t/sum(times) for t in times]
    result = [2]*len(times)
    for _ in range(total-sum(result)):
        i = max((k for k,v in enumerate(result) if v<15), key=lambda k: ideals[k]-result[k])
        result[i] += 1
    return result


def record(board):
    from kokoro_onnx import Kokoro
    lib = ROOT / 'local-voice'
    tts = Kokoro(str(lib/'model.onnx'), str(lib/'voices.bin'))
    takes = []
    shots, duration = board['shots'], board['duration']
    pace = .92
    for attempt in range(2):
        takes.clear()
        for shot in shots:
            line = shot['line']
            voice = board.get('voice','zf_xiaoxiao')
            parts,marks,offset,sr = speak(tts, line, [voice]*len(units(line)), [], pace)
            takes.append((np.concatenate(parts),marks,offset/sr,sr))
        factor = sum(x[2] for x in takes)/(duration-.2*len(takes))
        if .9 <= factor <= 1.1 or attempt:
            break
        pace = max(.73,min(1.18,pace*factor))
    times = allocate([x[2]+.2 for x in takes],duration)
    words, track, turns, now = [], [], [], 0
    for s,seconds,(wav,marks,length,sr) in zip(shots,times,takes,strict=True):
        rate = max(.84, length/(seconds-.16))
        if rate>1.30 or length/rate < seconds*.68:
            raise ValueError('narration pacing')
        sf.write('raw.wav',wav,sr)
        run('ffmpeg','-v','error','-y','-i','raw.wav','-af',f'aresample=48000,atempo={rate:.8f}',
            '-ar','48000','-ac','1','-c:a','pcm_s16le','take.wav')
        audio,hz = sf.read('take.wav',dtype='float32')
        pad = seconds*hz-len(audio)
        if pad<0 or hz!=48000:
            raise ValueError('speech overflow')
        lead = min(pad//2,4800)
        track.append(np.pad(audio,(lead,pad-lead)))
        i = len(words)
        start = now+lead/hz
        words.extend(dict(word=x['word'],a=start+x['a']/rate,b=start+x['b']/rate) for x in marks)
        now += seconds
        s.update(at=now-seconds,end=now,i=i,j=len(words),tempo=round(rate,4))
        turns.append(dict(role='narrator',i=i,j=len(words)))
    if any(a['b']>b['a']+1e-6 for a,b in zip(words,words[1:])) or words[-1]['b']>duration:
        raise ValueError('timing')
    sf.write('speech.wav',np.concatenate(track),48000)
    write('fast.json',board)
    data = dict(words=words,text=''.join(s['line'] for s in shots),
                deliveryTrack=dict(mode='narration',unit='glyph',turns=turns))
    plan = timeline(data,True)
    write('timeline.json',plan)
    def stamp(t):
        sec,ms = divmod(round(t*1000),1000)
        return f'00:{sec//60:02}:{sec%60:02},{ms:03}'
    Path('captions.srt').write_text(''.join(
        f"{n+1}\n{stamp(x['a'])} --> {stamp(x['b'])}\n{x['text']}\n\n"
        for n,x in enumerate(plan['captions'])),encoding='utf8')
    run(sys.executable,str(ROOT/'vendor/engine/audio.py'))
    assert sf.info('sound.wav').frames==48000*duration
    print('Timeline',times,'seconds',now,'captions',len(plan['captions']))


if __name__=='__main__':
    if sys.argv[1]=='record':
        record(json.loads(Path('board.json').read_bytes()))
    elif sys.argv[1]=='compose':
        plan=json.loads(Path('timeline.json').read_bytes())
        def quiet(*args,timeout=90):
            if args[0]=='ffmpeg':
                args=('ffmpeg','-v','error',*args[1:])
            run(*args,timeout=timeout)
        compose(plan,quiet)
        qc=subprocess.run(['ffmpeg','-v','error','-xerror','-progress','pipe:1','-i','film.mp4',
                           '-map','0:v:0','-map','0:a:0','-f','null','-'],capture_output=True,check=True,text=True)
        if f"frame={plan['seconds']*30}" not in qc.stdout.splitlines():
            raise ValueError('frame count')
        print('Verified decode',plan['seconds']*30,'frames')
    else:
        raise ValueError('stage')
