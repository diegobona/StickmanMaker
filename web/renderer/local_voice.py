"""Local speech admission. Persist the actual timed take for both staging and export."""
import json
import math
from pathlib import Path
import re
import subprocess
import sys

import numpy as np
import soundfile as sf

from characters import resolve_cast
from story.delivery import action_marks, parse_script, score, script_runs, voice_map
from story.mandarin import HAN, speak

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'vendor' / 'engine'))
DURATION = 30
TARGET = DURATION - .55
RATE = 24000


def english(tts, words, voices, pace):
    """Keep each contiguous voice in context. Group expanded numbers by input word."""
    parts, marks, offset = [], [], 0
    i = 0
    while i < len(words):
        change = next((k for k in range(i+1,len(words)) if voices[k] != voices[i]), len(words))
        stop = min(change,i+32)
        if stop < change:
            stop = next((k for k in range(stop,i+10,-1) if re.search(r'[.!?;,]["”]?$',words[k-1])),stop)
        chunk = words[i:stop]
        phones = tts.tokenizer.phonemize(" ".join(chunk)).split()
        if len(phones) != len(chunk):
            phones = [tts.tokenizer.phonemize(w) for w in chunk]
        if not all(phones) or sum(map(len,phones)) > 460:
            raise ValueError("pronunciation")
        wave,sr,timings = tts.create_timed(" ".join(phones), voice=voices[i], speed=pace,
                                           is_phonemes=True, continuous=True, trim=False)
        voiced = [p for p in timings if p.phoneme.strip()]
        if sr != RATE or "".join(p.phoneme for p in voiced) != "".join("".join(phones).split()):
            raise ValueError("phone alignment")
        j = 0
        for word, phone in zip(chunk,phones):
            end = j + len("".join(phone.split()))
            marks.append(dict(word=word,a=offset/sr+voiced[j].start,b=offset/sr+voiced[end-1].end))
            j = end
        parts.append(wave)
        offset += len(wave)
        i = stop
        if i < len(words):
            pause = np.zeros(int(sr*(.12 if i == change else .32)),dtype=np.float32)
            parts.append(pause)
            offset += len(pause)
    return parts,marks,offset,RATE


def take(tts, words, runs, zh, pace):
    voices = [r['voice'] for r in runs for _ in range(r['i'], r['j'])]
    if zh:
        turns = [(r['i'],r['j'],r['role']) for r in runs if r['role'] != 'narrator']
        return speak(tts, ''.join(words), voices, turns, pace)
    return english(tts, words, voices, pace)


def action_weight(group):
    """One authored action is one beat. Extra sentences allow a short reaction."""
    stops = sum(bool(re.search('[.!?。！？]', word)) for word in group)
    return 2.0 + min(2, max(0, stops - 1)) * .45


def silent_clock(words, runs, weight_for=action_weight):
    weights = [weight_for(words[r['i']:r['j']]) for r in runs]
    total, used, marks = sum(weights), 0, []
    for r, weight in zip(runs, weights):
        start = .14 + (TARGET - .14) * used / total
        used += weight
        end = .14 + (TARGET - .14) * used / total
        marks.extend(action_marks(words[r['i']:r['j']], start, end))
    return marks


def use_natural_time(seconds):
    global DURATION, TARGET
    DURATION = max(10, math.ceil(seconds + .55))
    if DURATION > 180:
        raise SystemExit(42)
    TARGET = DURATION - .55


def movement_time(group, zh):
    # Allow a longer beat for a sequence of actions within one paragraph.
    return max(action_weight(group), len(group) / (8 if zh else 4))


def dialogue_only(tts, words, runs, zh, pace, *, visual=False, automatic=False):
    """Never send stage directions to TTS. Allocate remaining time to movement
    and turn pauses. Preserve measured phonemes within every take."""
    chunks, weights = [], []
    for k, r in enumerate(runs):
        group = words[r['i']:r['j']]
        if r['voice'] is None:
            chunks.append((group, None))
            weights.append(movement_time(group, zh) if automatic else action_weight(group) if visual else .35 + min(5, len(group)*(.18 if zh else .30)))
            continue
        local = dict(r, i=0, j=len(group))
        parts, marks, _, sr = take(tts, group, [local], zh, pace)
        if sr != RATE:
            raise ValueError('sample rate')
        chunks.append((np.concatenate(parts), marks))
        weights.append(.16 if k+1 < len(runs) and runs[k+1]['voice'] else 0)
    duration = sum(len(wave)/RATE for wave,m in chunks if m)
    # Allocate what remains after measured dialogue. A long description of one
    # movement must not take seconds away from the other visible actions.
    minimum = sum(min(1.15 if visual else .35, w) for w in weights)
    goal = max(duration+minimum, min(TARGET, duration+sum(weights)*(3 if visual else 1.8)))
    if automatic:
        goal = duration + sum(weights)
    room = round(goal*RATE) - sum(len(wave) for wave,m in chunks if m)
    parts, marks, offset = [], [], 0
    for (chunk, spoken), weight in zip(chunks, weights):
        if spoken:
            parts.append(chunk)
            marks.extend(dict(word=m['word'], a=m['a']+offset/RATE, b=m['b']+offset/RATE) for m in spoken)
            offset += len(chunk)
        rest = round(room*weight/sum(weights)) if weight else 0
        if not spoken:
            marks.extend(action_marks(chunk, offset/RATE, (offset+rest)/RATE))
        parts.append(np.zeros(rest, dtype=np.float32))
        offset += rest
    return parts, marks, offset, RATE


def timed_audio(tts, words, runs, zh, mode, fast=False, automatic=False):
    from functools import partial
    visual = fast and any(not r['voice'] for r in runs)
    # A reused timbre must not join two different actors into one utterance.
    ensemble = fast and any(a.get('speakerId') != b.get('speakerId') and a['voice'] == b['voice'] and a['voice']
                            for a,b in zip(runs,runs[1:]))
    record = partial(dialogue_only, visual=visual, automatic=automatic) if ensemble or mode == 'lines' or any(not r['voice'] for r in runs) else take
    pace = .92 if zh else .79
    parts,marks,offset,sr = record(tts,words,runs,zh,pace)
    if automatic:
        use_natural_time(offset / sr)
    rate = 1.0 if automatic else offset/sr/TARGET
    # One bounded native re-take for near misses, never edit or truncate words.
    if .68 <= rate < .83 or (1.08 if visual else 1.19) < rate <= (1.6 if visual else 1.42):
        pace = max(.65 if not zh else .74, min(1.1, pace*rate/(.91 if rate < 1 else 1.09)))
        parts,marks,offset,sr = record(tts,words,runs,zh,pace)
        rate = offset/sr/TARGET
    print("speech seconds",round(offset/sr,3),"rate",round(rate,3))
    if not .83 <= rate <= 1.19:
        raise SystemExit(42)
    sf.write("raw.wav", np.concatenate(parts), sr)
    subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-i","raw.wav","-af",
        f"aresample=48000,atempo={rate:.9f},apad=whole_len={48000*DURATION}",
        "-ac","1","-ar","48000","-c:a","pcm_s16le","take.wav"],check=True,timeout=20)
    for m in marks:
        m['a'] /= rate
        m['b'] /= rate
    return marks


def synthesize():
    global DURATION, TARGET
    source = Path("input.json")
    data = json.loads(source.read_bytes())
    cast = resolve_cast(data.get("cast"))
    text = data['text']
    zh = bool(HAN.search(text))
    mode = data.get('delivery','spoken')
    from story.speech_plan import checked, direct_events, arrange
    size=len(HAN.findall(text)) if zh else len(text.split())
    policy=checked(data,size)
    fast = bool(policy and policy.get('engine') == 'fast')
    automatic = fast and policy.pop('autoDuration', False) is True
    DURATION = policy.get('duration', 30) if fast else 30
    if type(DURATION) is not int or not 10 <= DURATION <= 180:
        raise ValueError('duration')
    TARGET=DURATION-.55
    scale=6 if automatic else DURATION/30
    sparse=mode=='lines' or policy and any(c['role']=='silent' for c in policy['cues'])
    lower = ((18,30) if mode=='action' else (28,45) if sparse else (60,95))[zh]
    if fast and (sparse or mode == 'action'):
        movement = size if mode == 'action' else sum(
            c['j'] - c['i'] for c in policy['cues'] if c['role'] == 'silent')
        spoken = size - movement
        if (spoken > (148 if zh else 85)*scale or movement > (180 if zh else 100)*scale or
                (not automatic and spoken < (45 if zh else 28)*scale and movement < (30 if zh else 18)*scale)):
            raise ValueError('speech or action length')
    elif not (1 if automatic else lower*scale) <= size <= (148 if zh else 85)*scale:
        raise ValueError('length')
    words, events = parse_script(text)
    if policy:
        events = direct_events(events, policy)
        runs = arrange(events,policy,cast,zh)
        if (mode!='action' and not any(r['voice'] for r in runs) or
                policy['preference']=='mixed' and (not any(r['role'] in ('lead','guest','actor') for r in runs)
                or not any(r['role']=='narrator' for r in runs))):
            raise SystemExit(43)
    else:
        runs = script_runs(events, mode, voice_map(cast, zh))
    if mode == 'action':
        if automatic:
            use_natural_time(sum(movement_time(words[r['i']:r['j']], zh) for r in runs))
        marks = silent_clock(words, runs, (lambda group: movement_time(group, zh)) if automatic else action_weight) if fast else action_marks(words, .14, TARGET)
        sf.write('take.wav', np.zeros(48000*DURATION,dtype=np.float32), 48000)
    else:
        if mode == 'lines' and (not any(r['voice'] for r in runs) or any(e.kind == 'unresolved' for e in events)):
            raise SystemExit(43)
        from kokoro_onnx import Kokoro
        library = ROOT / 'local-voice'
        tts = Kokoro(str(library / 'model.onnx'), str(library / 'voices.bin'))
        if not tts.has_timings:
            raise ValueError('missing timings')
        marks = timed_audio(tts, words, runs, zh, mode, fast, automatic)
    if automatic:
        policy['duration'] = DURATION
    if fast:
        from story.fast_timing import measure_speech, mark_phrases
        if mode != 'action':
            samples, sample_rate = sf.read('take.wav', dtype='float32')
            measure_speech(samples, sample_rate, marks, runs)
        mark_phrases(marks, runs, zh)
    if (len(marks) != len(words) or not all(0<=w['a']<w['b']<=DURATION for w in marks)
            or any(a['b'] > b['a']+1e-6 for a,b in zip(marks,marks[1:]))
            or sf.info('take.wav').frames != 48000*DURATION):
        raise ValueError('invalid take')
    data.update(words=marks, delivery=mode, deliveryTrack=score(cast,mode,zh,runs,marks))
    source.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
    Path('take.wav').replace('voice.wav')


if __name__ == "__main__":
    synthesize()
