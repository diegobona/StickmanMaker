"""Private container port. Jobs receive a short-lived random directory, never an R2 URL or credential."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
from pathlib import Path
import os
import json
import re
import shutil
import subprocess
import sys
import time

APP = Path(__file__).resolve().parent
ROOT = Path("/tmp/stickman")
ROOT.mkdir(mode=0o700, exist_ok=True)
LIMITS = {"input.json": 524288, "voice.wav": 32 * 1024 * 1024}
FAST_FILES = {"fast.json": 524288, "preview.json": 524288, **{f"clip-{n}.mp4": 33554432 for n in range(27)}}
PLATE_CATALOG = Path(__file__).parent/"story"/"backdrops.json"
OUTPUT = {"film.mp4", "cover.jpg", "timeline.json", "captions.srt", "report.json","shots.jpg"}


PROP_KEY = re.compile(r'prop-[a-z]{3,24}(?:-[a-z]{3,24})?')


def allowed_plate(name):
    # Inventory is produced in a fresh renderer process. Re-read the same
    # trusted catalogue for uploads so a local background edit takes effect.
    if not name.endswith(".img"):
        return False
    return any(name == place.replace(" ", "-")+"-"+light+".img"
               for place in json.loads(PLATE_CATALOG.read_bytes()) for light in ("day","night"))


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"
    timeout = 30
    job_lock = Lock()

    def log_message(self, *_):
        pass

    def end_headers(self):
        self.send_header("Connection", "close")
        self.close_connection = True
        super().end_headers()

    def reply(self, code, value=b""):
        if code == 204:
            code, value = 200, b"ok"
        self.send_response(code)
        self.send_header("Content-Length", str(len(value)))
        self.end_headers()
        self.wfile.write(value)

    def handle_job(self):
        if self.path == "/health" and self.command == "GET":
            return self.reply(204)
        match = re.fullmatch(r"/v1/([a-f0-9]{32})/([a-z.0-9-]+)", self.path)
        if not match:
            return self.reply(404)
        token, name = match.groups()
        job = ROOT / token
        if self.command == "POST" and name == "keepalive":
            if not (job / "voice.wav").is_file():
                return self.reply(404)
            os.utime(job, None)
            return self.reply(204)
        if self.command == "DELETE" and name == "job":
            if job.exists():
                shutil.rmtree(job)
            return self.reply(204)
        if self.command == "PUT" and name == "storyboard.json":
            # Planning comes after the clock check. Merge only the storyboard,
            # leaving the measured take and the versioned cast immutable.
            source = job / "input.json"
            size = int(self.headers.get("Content-Length", "-1"))
            if not 0 < size <= LIMITS["input.json"]:
                return self.reply(413)
            if not (job / "voice.wav").exists() or not source.exists() or (job / "timeline.json").exists():
                return self.reply(409)
            data = json.loads(source.read_bytes())
            if "storyboard" in data:
                return self.reply(409)
            try:
                board = json.loads(self.rfile.read(size))
            except ValueError:
                return self.reply(400)
            if not isinstance(board, dict):
                return self.reply(422)
            data["storyboard"] = board
            raw = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()
            if len(raw) > LIMITS["input.json"]:
                return self.reply(413)
            source.write_bytes(raw)
            return self.reply(204)
        if name=="props.json" and self.command=="PUT":
            size=int(self.headers.get("Content-Length","-1"))
            manifest=job/"background-inventory.json"
            if not 0<size<=4096 or not manifest.is_file() or (job/"report.json").exists():
                return self.reply(403)
            try:
                status=json.loads(self.rfile.read(size))
                keys=json.loads(manifest.read_bytes()).get("props",[])[:6]
                if not isinstance(status,dict) or set(status)!=set(keys) or not all(
                        isinstance(v,str) and re.fullmatch('[a-z_]{2,32}',v) for v in status.values()):
                    return self.reply(422)
                (job/name).write_text(json.dumps(status),encoding='utf8')
            except (OSError,ValueError):
                return self.reply(422)
            return self.reply(204)
        prop=PROP_KEY.fullmatch(name.rsplit('.',1)[0])
        if prop and name.endswith(".check") and self.command=="POST":
            key=prop.group()
            if not (job/"props"/(key+".img")).is_file() or (job/"report.json").exists():
                return self.reply(403)
            try:
                subprocess.run(["node",APP/"story"/"cutout.cjs",key],cwd=job,
                               check=True,timeout=10,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
            except (OSError,subprocess.SubprocessError):
                return self.reply(422)
            return self.reply(204)
        if self.command == "PUT" and name in FAST_FILES:
            if not (job / "voice.wav").is_file() or (job / "fast.json").exists():
                return self.reply(409)
            source = json.loads((job / "input.json").read_bytes())
            if (source.get("speechPlan") or {}).get("engine") != "fast":
                return self.reply(403)
        if self.command == "PUT" and (name in LIMITS or name in FAST_FILES or allowed_plate(name) or prop and name.endswith(".img")):
            for old in ROOT.iterdir():
                if old.stat().st_mtime < time.time() - 900:
                    shutil.rmtree(old)
            size = int(self.headers.get("Content-Length", "-1"))
            offset = int(self.headers.get("X-Offset", "0"))
            if not 0 < size <= 4194304 or not 0 <= offset <= FAST_FILES.get(name, LIMITS.get(name, 8*1024*1024)) - size:
                return self.reply(413)
            job.mkdir(mode=0o700, exist_ok=True)
            file = job / name
            if name not in LIMITS and name not in FAST_FILES:
                manifest = job / "background-inventory.json"
                if not manifest.exists() or name[:-4] not in json.loads(manifest.read_bytes()).get(
                        "props" if prop else "missing",[])[:6]:
                    return self.reply(403)
                folder = job / ("props" if prop else "backgrounds")
                folder.mkdir(exist_ok=True)
                file = folder / name
            if (file.stat().st_size if file.exists() else 0) != offset or (job / "report.json").exists() or (
                    prop and file.with_suffix('.png').exists()):
                return self.reply(409)
            chunk = self.rfile.read(size)
            if len(chunk) != size:
                return self.reply(400)
            if name == "fast.json":
                try:
                    board = json.loads(chunk)
                    shots = board.get("shots") if isinstance(board, dict) else None
                except (ValueError, UnicodeError):
                    return self.reply(422)
                duration = source['speechPlan'].get('duration', 30)
                if type(duration) is not int or not 10 <= duration <= 180:
                    return self.reply(422)
                cap = (duration+4)//5 if duration <= 30 else max(6, (duration*3+19)//20)
                if offset or not isinstance(shots, list) or not 1 <= len(shots) <= cap:
                    return self.reply(422)
                if not all((job / f"clip-{n}.mp4").is_file() for n in range(len(shots))):
                    return self.reply(409)
            if name.endswith(".mp4") and offset == 0 and chunk[4:8] != b"ftyp":
                return self.reply(422)
            with file.open("ab") as dest:
                dest.write(chunk)
            return self.reply(204)
        if self.command == "POST" and name == "speech":
            if (job / "input.json").is_file() and not (job / "voice.wav").exists() and (
                (APP / "local-voice/model.onnx").exists() or
                json.loads((job / "input.json").read_bytes()).get("delivery") == "action"
            ):
                try:
                    voice = subprocess.run([sys.executable, APP / "local_voice.py"], cwd=job, timeout=90,
                                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    if voice.returncode:
                        return self.reply({42: 409, 43: 412}.get(voice.returncode, 422))
                except subprocess.TimeoutExpired:
                    return self.reply(504)
            return self.reply(204 if (job / "voice.wav").is_file() else 422)
        if self.command == "POST" and name == "backdrops":
            if not all((job / n).is_file() for n in LIMITS):
                return self.reply(422)
            manifest = job / "background-inventory.json"
            try:
                if not manifest.exists():
                    subprocess.run([sys.executable, APP / "render.py", "--backdrops"], cwd=job, check=True,
                                   timeout=40, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                return self.reply(200, manifest.read_bytes())
            except (OSError, subprocess.SubprocessError):
                return self.reply(422)
        if self.command == "POST" and name == "preview":
            if not (job/"preview.json").exists() or (job/"fast.json").exists():
                return self.reply(409)
            try:
                subprocess.run([sys.executable,APP/"rehearsal.py"],cwd=job,check=True,timeout=60,
                               stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
                return self.reply(200,(job/"cues.json").read_bytes())
            except (OSError,subprocess.SubprocessError):
                return self.reply(422)
        if self.command == "POST" and name == "render":
            if not all((job / n).is_file() for n in LIMITS):
                return self.reply(422)
            if not (job / "report.json").exists():
                try:
                    subprocess.run([sys.executable, APP / "render.py"], cwd=job, check=True, timeout=630,
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
                    return self.reply(422)
            return self.reply(200, (job / "report.json").read_bytes())
        if self.command == "GET" and ((name in OUTPUT and (job / "report.json").is_file())
                                      or (name in LIMITS and (job / "voice.wav").is_file())
                                      or (name=="preview.mp3" and (job/"cues.json").is_file())):
            file = job / name
            self.send_response(200)
            self.send_header("Content-Length", str(file.stat().st_size))
            self.end_headers()
            with file.open("rb") as payload:
                shutil.copyfileobj(payload, self.wfile)
            return
        self.reply(404)

    def handle_request(self):
        # Serialize access to job files, even when a previous client dropped its connection.
        with self.job_lock:
            self.handle_job()

    do_GET = do_POST = do_PUT = do_DELETE = handle_request


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", 8080), Handler).serve_forever()
