"""Offline reproduction of 975fa7a2's review upload, using local media only.

Run from the repository root with the studio's WSL interpreter and -B.
Previous SDK text is represented by equal-length padding. No actual prompts,
request bodies or API credentials are needed in the resulting report.
"""
import base64
from io import BytesIO
import json
from pathlib import Path
import shutil
import ssl
import sys
import tempfile
import time
from unittest.mock import patch
import urllib.error
import urllib.request

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "web/animation"))
import artwork
import sdk_cache
import sdk_previews
from sdk_bridge import HELIUM, digest
from sdk_session import Job
from ledger import read
from runner import save


def offline(event, args):
    if event.startswith("socket."):
        raise AssertionError("Network disabled during replay")


def replay(src, folder, portrait=None):
    original = read(src / "calls/turn-011.json")
    sheet = read(src / "sdk-report.json")["sheet"]
    keys = [versions[0] for versions in read(src / "view-versions.json").values()]
    assert len(keys) == 12
    for name in ("media", "calls", "charges", "work"):
        (folder / name).mkdir()
    for key in [*keys, sheet]:
        shutil.copyfile(src / "media" / (key + ".png"), folder / "media" / (key + ".png"))
    story = read(src / "script.json")
    if portrait:
        story["portraits"] = {"actor": "ref-00.png"}
        story["characters"][1]["portrait"] = "actor"
        (folder / "ref-00.png").write_bytes(portrait)
    save(folder / "script.json", story)
    plan = read(src / "status.json")["budget"]
    save(folder / "status.json", dict(pipeline=7, budget=plan, deadline=time.time() + 470))
    (folder / "movie.mp4").touch()  # Only the availability flag is needed here.
    notices = []
    job = Job(folder, story=story, key=b"offline", notify=lambda _, **kw: notices.append(kw))
    job.checkpoint.pending_sheet = sheet
    tool = dict(role="tool", name="batch_edit_and_preview", tool_call_id="offline",
                content="preview-sha256=" + ",".join(keys))
    raw = dict(model=HELIUM, stream=True, messages=[dict(role="user", content=""), tool])
    transport = sdk_previews.transport

    def equal_length(payload, history, portraits):
        size = original["previewTransfer"]["originalBytes"]
        base = dict(payload, messages=payload["messages"][:-1]) if portraits else payload
        payload["messages"][0]["content"] = "x" * (size - len(sdk_cache.wire(base)))
        return transport(payload, history, portraits)

    attempts = []
    received = []

    def simulate(req, **kwargs):
        length = int(req.get_header("Content-length"))
        assert req.data.tell() == 0
        attempts.append(req.data)
        if len(attempts) == 1:
            assert len(req.data.read(length // 2)) == length // 2
            raise urllib.error.URLError(ssl.SSLEOFError())
        assert len(attempts) == 2 and req.data is not attempts[0]
        body = req.data.read()
        assert len(body) == length
        for message in json.loads(body)["messages"]:
            for part in message["content"] if isinstance(message["content"], list) else ():
                if part["type"] == "image_url":
                    received.append(base64.b64decode(part["image_url"]["url"].split(",")[1]))
        save(folder / "charges/turn-001.json", dict(request_id="offline", state="settled", cny=0))
        response = BytesIO(b'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
        response.status = 200
        response.headers = {"content-type": "text/event-stream", "x-request-id": "offline"}
        return response

    with patch.object(sdk_previews, "transport", equal_length), \
            patch.object(urllib.request.OpenerDirector, "open", side_effect=simulate):
        assert b"ok" in job.model(raw)
    receipt = read(folder / "calls/turn-001.json")
    assert receipt["connect_retries"] == 1 and receipt["done"]
    assert len(list((folder / "calls").glob("*.json"))) == 1
    assert len(list((folder / "charges").glob("*.json"))) == 1
    assert sum(bool(n.get("reviewFramesSent")) for n in notices) == 1
    assert [digest(data) for data in received] == receipt["previews"]
    if portrait:
        assert received.pop() == portrait
    else:
        assert receipt["previews"] == original["previews"]
        assert receipt["bodyBytes"] == original["bodyBytes"]
    image = artwork.pillow()
    sizes = [image.open(BytesIO(data)).size for data in received]
    assert sizes == [(864, 1536)] * 12 + [(720, 960)]
    return dict(originalBytes=receipt["previewTransfer"]["originalBytes"], bodyBytes=receipt["bodyBytes"],
                previews=len(sizes)-1, previewSize=sizes[0], sheetSize=sizes[-1], portraitBytes=len(portrait or b""),
                attempts=len(attempts), completedRequests=1, mockBills=1, reviewFramesSent=True)


if __name__ == "__main__":
    sys.addaudithook(offline)
    jobs = Path.home() / ".local/share/stickman-local-5194/animation-jobs"
    src = next(jobs.glob("*/975fa7a2-*"))
    ref = next(jobs.glob("*/8d5a9f4c-*/work/ref-00.png")).read_bytes()
    output = Path(".tools/ip26")
    output.mkdir(parents=True, exist_ok=True)
    results = {}
    for name, portrait in (("review", None), ("withPortrait", ref)):
        with tempfile.TemporaryDirectory(dir=output) as temp:
            results[name] = replay(src, Path(temp), portrait)
    (output / "replay.json").write_text(json.dumps(results, indent=2))
    print(results)
