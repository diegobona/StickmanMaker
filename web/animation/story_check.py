"""Match a rendered film to the ordered cues of the confirmed script.

The renderer supplies timing and dry voice clips, never the source of truth for
the script. Compare to the final AAC mix, including the end of every utterance.
"""
from io import BytesIO
import json
import math
from pathlib import Path
import re
import subprocess
import sys
import wave

from story_cues import story_cues
from studio_run import media
import visual_guard


RATE = 24000
GUIDE = (
    "【交付前必须通过的完整性检查】以 /work/story-cues.json 的有序数组为准。先按原文合成每句完整人声，"
    "实测配音长度后安排全片，优先为最后一句、结局动作与自然收尾留时间。可让画面与台词同步、"
    "调整镜头和非指定停顿。禁止删改原文、切掉尾音或结尾、加速赶词、截取前 N 秒或补空白伪装完成。"
    "确实放不下就说明原因并停止交付。"
    "每个 speech 的 text 即完整台词，字幕也用原文。按实际混音速度保存整句干声为 voice-{id}.wav"
    "（如 voice-3.wav，单声道 24000Hz PCM_16；多段先拼完整，保存后只调音量，不再变速或裁剪）。"
    "给数组每项保留 id、kind、text，增加实际 start、end 秒数，写入 /work/story-timing.json。"
    "speech 的 start 是该 WAV 第一个采样的混入时刻，end=start+样本数/24000。人声顺序播放、不可重叠，"
    "最后一句后至少留 0.12 秒。visual 标实际表演区间，可与对应台词同步。pause 留足指定静默。"
    "每项都要完整落在片内。先用 shell 保存时间表与配音，工作室会在命令结束时预检。"
    "预检通过后再输出 movie.mp4，登记导出时包含这些依赖。"
    "核对末镜表演、字幕和配音后才交付。"
)


class IncompleteStory(ValueError):
    pass


def prepare_cues(work, story):
    # Regenerate from the trusted snapshot on resume, without following links.
    path = work / "story-cues.json"
    cues = story_cues(story["script"], story.get("characters", []))
    path.unlink(missing_ok=True)
    with path.open("x", encoding="utf8") as output:
        json.dump(cues, output, ensure_ascii=False)
    path.chmod(0o444)


def timeline(work, story, report=None):
    original = story_cues(story["script"], story.get("characters", []))
    try:
        rows = json.loads(media(work, "story-timing.json", 1024 * 1024))
    except (OSError, ValueError, RecursionError) as exc:
        raise IncompleteStory("请按 story-cues.json 逐项填写 story-timing.json 的 start、end 秒数。") from exc
    if not original or not isinstance(rows, list) or len(rows) != len(original):
        raise IncompleteStory(f"时间表需覆盖原稿全部 {len(original)} 项，包括最后一句和结尾动作。")
    seconds = story["seconds"]
    video_end = audio_end = seconds
    if report:
        video_end = min(seconds, report["videoSeconds"] + min(.05, 1 / max(1, report["fps"])))
        audio_end = min(seconds, report["audioSeconds"])
    previous = spoken_end = 0
    for cue, row in zip(original, rows):
        number = cue["id"]
        if (not isinstance(row, dict) or type(row.get("id")) is not int
                or any(row.get(k) != v for k, v in cue.items())):
            raise IncompleteStory(f"第 {number} 项与确认稿不符，请按序完整保留 id、kind、text。")
        start, end = row.get("start"), row.get("end")
        if (any(type(n) not in (int, float) or not 0 <= n <= video_end + .001 for n in (start, end))
                or start < previous - .001 or end - start < .08):
            raise IncompleteStory(f"第 {number} 项时序错误或超出 {seconds:g} 秒。请重新排时，保留完整结尾。")
        previous = start
        if cue["kind"] == "visual":
            continue
        if start < spoken_end - .005:
            raise IncompleteStory(f"第 {number} 项与前一句或停顿重叠。")
        spoken_end = end
        if cue["kind"] == "pause":
            hold = re.search(r"(\d+(?:\.\d+)?)\s*(?:秒|s(?:ec(?:onds?)?)?\b)", cue["text"], re.I)
            if hold and end - start < float(hold[1]) - .01:
                raise IncompleteStory(f"第 {number} 项需要保留指定停顿。")
        elif end > audio_end - .119:
            raise IncompleteStory(f"第 {number} 句太靠近片尾，请为尾音留出至少 0.12 秒。")
    if story.get("timedDraft") and max(rows[-1]["end"], spoken_end) < seconds - 2:
        raise IncompleteStory("片尾有超过 2 秒未安排结局动作或台词，请重新分配自然表演时间，不要补空白。")
    return rows


def dry_voice(work, row):
    name = f"voice-{row['id']}.wav"
    length = row["end"] - row["start"]
    try:
        data = media(work, name, int((length + 1) * RATE * 2))
        with wave.open(BytesIO(data)) as wav:
            if wav.getparams()[:3] != (1, 2, RATE):
                raise ValueError("invalid voice format")
            count = wav.getnframes()
            samples = wav.readframes(count)
    except (OSError, ValueError, wave.Error, EOFError, OverflowError) as exc:
        raise IncompleteStory(f"需要未截断的 {name}，单声道 24000Hz PCM_16。") from exc
    if len(samples) != count * 2 or abs(count / RATE - length) > .01:
        raise IncompleteStory(f"{name} 与时间表长度不符，须按整句干声长度安排，不能裁断。")
    return samples


def preflight(work, story):
    rows = timeline(work, story)
    for row in rows:
        if row["kind"] == "speech":
            dry_voice(work, row)
    return f"原稿 {len(rows)} 项与配音时长预检通过，导出时仍将核对实际成片。"


def match_voice(np, mix, voice, row):
    # Locate a single alignment for the entire line. Allow for codec delay and
    # rounding to a frame, but never search for individual words elsewhere.
    step = RATE // 25
    blocks = np.pad(voice, (0, -len(voice) % step)).reshape(-1, step)
    rms = np.sqrt(np.mean(blocks ** 2, axis=1))
    peak = int(rms.argmax())
    active = np.flatnonzero(rms >= max(30, rms[peak] * .045))
    if not active.size:
        raise IncompleteStory(f"第 {row['id']} 句干声为空。")
    pos = round(row["start"] * RATE)
    offset = max(0, peak - 2) * step
    anchor = voice[offset:offset + 5 * step]
    margin = RATE // 20
    left = max(0, pos + offset - margin)
    segment = mix[left:pos + offset + len(anchor) + margin]
    if len(segment) < len(anchor):
        raise IncompleteStory("实际音轨缺少配音末段。")
    pos = left + int(np.correlate(segment, anchor, "valid").argmax()) - offset
    if pos < -RATE // 100 or pos + len(voice) > len(mix) + RATE // 100:
        raise IncompleteStory(f"第 {row['id']} 句超出实际音轨。")
    # Keep the long windows for quiet speech under background sounds. Also
    # check strong 40 ms blocks and the voiced edges individually: an intact
    # neighbouring word can otherwise mask a missing syllable in a long window.
    intervals = [(i, i + 6) for i in range(0, len(rms), 6) if rms[i:i+6].max() >= rms[peak] * .12]
    for block in active:
        if block in (active[0], active[-1]) or rms[block] >= rms[peak] * .2:
            intervals.append((block, block + 1))
    for a, b in intervals:
        lo, hi = max(a * step, -pos), min(b * step, len(voice), len(mix) - pos)
        x, y = voice[lo:hi], mix[pos+lo:pos+hi]
        power = math.sqrt(float(x @ x) * float(y @ y))
        if not power or float(x @ y) < .18 * power:
            raise IncompleteStory(f"成片 {pos/RATE+lo/RATE:.2f} 秒附近缺少第 {row['id']} 句原声，"
                                  "请核对整句混音、尾音和时间表后重新输出。")


def check_padding(frames, rows):
    # Reuse the decoded, caption-cropped RGB samples. Inspect across cue
    # boundaries: splitting a blank into several short shots cannot hide it.
    fps, size = visual_guard.FPS, visual_guard.FRAME
    holds = []
    for row in rows:
        if row["kind"] != "visual":
            continue
        if re.search(r"片尾(?:字幕|文字|卡)|字幕卡|(?:end|title) card|\bcredits\b|"
                     r"(?:final|on[- ]screen) text", row["text"], re.I):
            holds.append((row["start"], row["end"]))
    run = 0
    for pos in range(0, len(frames), size):
        frame = frames[pos:pos+size]
        t = (pos // size + .5) / fps
        channels = (frame[i::3] for i in range(3))
        if all(max(c) - min(c) <= 6 for c in channels):
            run += 1
            if run >= 2 * fps:
                raise IncompleteStory(f"约 {t:g} 秒附近连续空白或纯色，请补齐实际表演。")
        else:
            run = 0
    # Detect a still tail shorter than the general ten-second freeze check.
    tail = frames[-5*fps*size:]
    frozen = visual_guard.stuck_span(tail, 5)
    end = len(frames) / size / fps
    if frozen and frozen[1] == 5 and not any(a <= end-3 and b >= end-1 for a, b in holds):
        raise IncompleteStory("片尾连续定格，请安排完整的结局动作，不要用静帧补足时长。")


def verify(path, work, story, report, frames):
    rows = timeline(work, story, report)
    if story.get("timedDraft"):
        check_padding(frames, rows)
    # A black pad cannot stand in for a whole shot, even if another shot
    # follows. Allow intentional fades and black screens in the script.
    samples = memoryview(frames)
    for row in rows:
        if row["kind"] != "visual" or row["end"] - row["start"] < 1:
            continue
        first = math.ceil(row["start"] * visual_guard.FPS)
        last = math.floor(row["end"] * visual_guard.FPS)
        if not any(pixel >= 15 for pixel in samples[first*visual_guard.FRAME:last*visual_guard.FRAME]) and not re.search(
                r"黑场|黑屏|全黑|黑幕|黑暗|black|darkness", row["text"], re.I):
            raise IncompleteStory(f"第 {row['id']} 项画面全黑，请检查动作是否完整渲染。")
    speech = [r for r in rows if r["kind"] == "speech"]
    if speech:
        # The offline renderer already ships NumPy in its separate environment.
        packages = str(Path.home()/".local/share/stickman-local-5194/c09/venv/lib/python3.12/site-packages")
        if packages not in sys.path:
            sys.path.append(packages)
        import numpy as np
        data = subprocess.check_output([
            "ffmpeg", "-nostdin", "-v", "error", "-f", "mov", "-i", str(path),
            "-map", "0:a:0", "-ac", "1", "-ar", str(RATE), "-t", str(story["seconds"]),
            "-f", "s16le", "pipe:1"], stderr=subprocess.PIPE, timeout=30)
        mix = np.frombuffer(data, dtype="<i2").astype(np.float32)
        for row in speech:
            voice = np.frombuffer(dry_voice(work, row), dtype="<i2").astype(np.float32)
            match_voice(np, mix, voice, row)
    return dict(cues=len(rows), voices=len(speech), lastEnd=max(row["end"] for row in rows))
