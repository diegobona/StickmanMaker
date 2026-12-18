"""Development-only English voice. Timing comes from Kokoro's token duration output."""
import json
from pathlib import Path
from characters import resolve_cast
import re
import subprocess
import sys

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro


def synthesize():
    source = Path("input.json")
    data = json.loads(source.read_bytes())
    cast = resolve_cast(data.get("cast"))
    text = data["text"]
    if not 60 <= len(text.split()) <= 85:
        raise ValueError("length")
    tts = Kokoro("/app/local-voice/model.onnx", "/app/local-voice/voices.bin")
    if not tts.has_timings:
        raise ValueError("missing timings")
    parts, marks, offset = [], [], 0
    words = text.split()
    # Keep context for pronunciation. Rebuild phone groups if eSpeak expands a number.
    while words:
        stop = min(len(words), 32)
        if stop < len(words):
            stop = next((i for i in range(stop, 10, -1) if re.search(r'[.!?;,]["”]?$',words[i-1])),stop)
        chunk,words = words[:stop],words[stop:]
        phones = tts.tokenizer.phonemize(" ".join(chunk)).split()
        if len(phones) != len(chunk):
            phones = [tts.tokenizer.phonemize(w) for w in chunk]
        if not all(phones) or sum(map(len,phones))>460:
            raise ValueError("pronunciation")
        wave, sr, timings = tts.create_timed(" ".join(phones), voice=cast["spec"]["voice"], speed=0.79, is_phonemes=True,
                                            continuous=True, trim=False)
        voiced = [p for p in timings if p.phoneme.strip()]
        if "".join(p.phoneme for p in voiced) != "".join("".join(phones).split()):
            raise ValueError("phone alignment")
        j=0
        for word, phone in zip(chunk, phones):
            end = j + len("".join(phone.split()))
            marks.append(dict(word=word,a=offset/sr+voiced[j].start,b=offset/sr+voiced[end-1].end))
            j=end
        parts.append(wave)
        offset += len(wave)
        if words:
            pause=np.zeros(int(sr*.32),dtype=np.float32)
            parts.append(pause)
            offset+=len(pause)
    rate = offset/sr/29.45
    print("speech seconds",round(offset/sr,3),"rate",round(rate,3))
    if not 0.83 <= rate <= 1.19:
        sys.exit(42)
    sf.write("raw.wav",np.concatenate(parts),sr)
    subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-i","raw.wav","-af",
        f"aresample=48000,atempo={rate:.9f},apad=whole_len=1440000",
        "-ac","1","-ar","48000","-c:a","pcm_s16le","voice.wav"],check=True,timeout=20)
    for m in marks:
        m["a"] /= rate
        m["b"] /= rate
    source.write_text(json.dumps({**data, "words":marks}), encoding="utf8")


if __name__ == "__main__":
    synthesize()
