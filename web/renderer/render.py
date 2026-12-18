"""Entrypoint for a single isolated job. Inputs contain words and timings, never rendering commands."""
import hashlib
import json
from pathlib import Path
from characters import resolve_cast
import re
import subprocess
import sys
import time
import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent / "vendor"
sys.path.insert(0, str(ROOT))
from produce import ts
import direct


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def run(*args, timeout=90):
    return subprocess.run(args, check=True, timeout=timeout, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, encoding="utf8")


def ff(*args):
    return run("ffmpeg", "-nostdin", "-hide_banner", "-y", "-xerror", *args)


def render():
    start = time.perf_counter()
    elapsed = {}
    def checkpoint(label):
        elapsed[label] = round(time.perf_counter() - start, 3)

    data = json.loads(Path("input.json").read_bytes())
    cast = resolve_cast(data.get("cast"))
    text = data["text"]
    marks = data["words"]
    require(isinstance(text, str) and 0 < len(text) <= 2000 and len(text.split()) <= 130, "text size")
    require(0 < len(marks) <= 160, "word count")
    prev = -1
    for mark in marks:
        require(len(mark["word"]) <= 100 and prev < mark["a"] < mark["b"] <= 30 and mark["a"] >= 0, "timestamps")
        prev = mark["a"]
    info = sf.info("voice.wav")
    require(info.format in ("WAV", "WAVEX") and info.channels in (1, 2)
            and info.samplerate in (48000, 96000) and 29 <= info.duration <= 30
            and marks[-1]["b"] <= info.duration, "voice format")
    ff("-i", "voice.wav", "-af", "aresample=48000,apad=whole_len=1440000",
       "-ar", "48000", "-ac", "1", "-c:a", "pcm_s16le", "speech.wav")
    baseline = sys.argv[1:] == ["--baseline"]
    if baseline:
        plan = direct.direct(text, marks, 30)
    else:
        from story.planner import build
        plan = build(text, marks, story=data.get("storyboard"))
    require(" ".join(x["text"] for x in plan["captions"]) == " ".join(text.split()), "caption text")
    require(all(0 <= x["a"] < x["b"] <= 30 for x in plan["captions"]), "caption timing")
    Path("cast.json").write_text(json.dumps(cast), encoding="utf8")
    Path("timeline.json").write_text(json.dumps(plan, ensure_ascii=False), encoding="utf8")
    Path("captions.srt").write_text("".join(
        f"{n+1}\n{ts(x['a'])} --> {ts(x['b'])}\n{x['text']}\n\n" for n,x in enumerate(plan["captions"])), encoding="utf8")
    if sys.argv[1:] == ["--backdrops"]:
        run("node", str(ROOT / "engine/stage.cjs"), "--inventory", timeout=15)
        return
    checkpoint("plan")
    run(sys.executable, str(ROOT / "engine/audio.py"))
    levels = {}
    for name in ("speech", "music", "foley", "sound"):
        signal, rate = sf.read(name+".wav", dtype="float32")
        level = float(np.sqrt(np.mean(signal ** 2)))
        require(rate == 48000 and len(signal) == 30 * rate and 0.00001 < level < 1, "invalid "+name)
        levels[name] = round(level, 6)
    checkpoint("mix")
    run("node", str(ROOT / ("engine/render.cjs" if baseline else "engine/stage.cjs")), timeout=480)
    checkpoint("encode")
    decode = ff("-progress", "pipe:1", "-i", "film.mp4", "-map", "0:v:0", "-map", "0:a:0",
                "-af", "volumedetect", "-f", "null", "-")
    frames = int(re.findall(r"^frame=(\d+)", decode.stdout, re.M)[-1])
    peak = float(re.findall(r"max_volume: ([-.\d]+) dB", decode.stderr)[-1])
    require(frames == 900 and "1080x1920" in decode.stderr and "30 fps" in decode.stderr
            and "Audio: aac" in decode.stderr and -50 < peak <= 0, "movie QC")
    ff("-ss", "1", "-i", "film.mp4", "-frames:v", "1", "-q:v", "3", "cover.jpg")
    frames_at = [int((s["at"]+s["end"])*15) for s in plan["shots"]]
    choose = "+".join(f"eq(n\\,{frame})" for frame in frames_at)
    ff("-i","film.mp4","-vf",f"select={choose},scale=180:320,tile=5x{(len(frames_at)+4)//5}",
       "-frames:v","1","-q:v","3","shots.jpg")
    checkpoint("qc")
    report = dict(cast=cast, planner=plan.get('planner','legacy'), warnings=plan.get('warnings',[]), frames=frames, shots=len(plan["shots"]), captions=len(plan["captions"]),
                  levels=levels, peakDb=peak, elapsedSeconds=elapsed, seconds=plan["seconds"],
                  sha256=hashlib.sha256(Path("film.mp4").read_bytes()).hexdigest())
    if not baseline:
        stage = json.loads(Path("motion.json").read_bytes())
        rows = stage["byShot"]
        # Expose actual use, including any fallback after the decoder rejects an asset.
        inventory = Path("background-inventory.json")
        if inventory.is_file():
            wanted = json.loads(inventory.read_bytes())["requested"]
            report["missingBackgrounds"] = sorted(set(wanted)-{x["background"] for x in rows})
            if report["missingBackgrounds"]:
                report["warnings"].append(dict(code="background_fallback"))
        director = data.get("storyboard")
        if isinstance(director, dict):
            report["director"] = {k:director[k] for k in ("model","ms","usage") if k in director}
        require(sum(x["frames"] for x in rows) == frames and len(rows) == len(plan["shots"]), "motion coverage")
        report["motion"] = dict(
            version=stage["version"], sets=stage["sets"], views=stage["views"],
            backgrounds=sorted({x["background"] for x in rows}),
            backgroundShots=sum(x["background"] != "built-in" for x in rows),
            joins=sum(x["join"] for x in rows), maxJoinDelta=max(x.get("joinDelta",0) for x in rows),
            inserts=[x["insert"] for x in rows if x["insert"]],
            guestFrames=sum(x["guestFrames"] for x in rows), speakingFrames=sum(x["speaking"] for x in rows),
            handSamples=sum(x["handFrames"] for x in rows), footSamples=sum(x["feet"] for x in rows),
            maxGripError=max(x["maxGripError"] for x in rows),
            maxFloorError=max(x["maxFloorError"] for x in rows),
        )
        for x in rows:
            for issue, condition in (
                ("grip", x["maxGripError"] > 2),
                ("footing", x["maxFloorError"] > 2),
                ("subtitle_area", x["objectBottom"] > 690),
                ("repeated_view", x["repeat"] >= 3),
                ("motion_step", x["maxStep"] > 48 or x.get("joinDelta",0)>5),
            ):
                if condition:
                    report["warnings"].append(dict(shot=x["n"], code=issue, term=x["item"] or x["action"]))
    Path("report.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report))


if __name__ == "__main__":
    render()
