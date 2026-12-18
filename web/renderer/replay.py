"""Offline regression. Copy the narration and word timings only. Do not reuse shot choices."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

def replay(source):
    output = Path("/results") / source.name
    baseline = json.loads((source / "timeline.json").read_bytes())
    with tempfile.TemporaryDirectory(prefix="replay-") as folder:
        work = Path(folder)
        shutil.copyfile(source / "speech.wav", work / "voice.wav")
        data = dict(text=(source / "input.txt").read_text(encoding="utf-8-sig").strip(),
                    words=[dict(word=w["w"], a=w["a"], b=w["b"]) for w in baseline["words"]])
        (work / "input.json").write_text(json.dumps(data))
        subprocess.run([sys.executable, "/app/render.py", "--baseline"], cwd=work, check=True, timeout=620)
        plan = json.loads((work / "timeline.json").read_bytes())
        assert (work / "captions.srt").read_text() == (source / "captions.srt").read_text()
        assert [s["scene"] for s in plan["shots"]] == [s["scene"] for s in baseline["shots"]]
        output.mkdir(exist_ok=True)
        for file in ("report.json","film.mp4","captions.srt","cover.jpg","timeline.json","input.json"):
            shutil.copyfile(work / file, output / file)
        return folder, json.loads((output / "report.json").read_bytes())["sha256"]

sources = sorted(path.parent for path in Path("/fixtures").glob("*/film.mp4"))
assert len(sources) >= 2
with ThreadPoolExecutor(2) as pool:
    results = list(pool.map(replay, sources[:2]))
assert len({item[0] for item in results}) == len({item[1] for item in results}) == 2
print("PASS: concurrent isolated workspaces, independent films, matching subtitles and shot sequence")
