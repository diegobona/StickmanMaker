"""Private, single-operation transport for the unmodified studio HTTP handler."""
import hashlib
import hmac
import io
import json
import os
import re
import shutil
import socket
import ssl
import tarfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import local
import pycld2
import sdk_film
import studio_run
from ledger import read, reconcile
from runner import save
from watermark import render_watermark

os.umask(0o077)
local.WRITER_KEY = os.environ.pop("DEEPSEEK_API_KEY", "").encode()
local.KEY = os.environ.pop("STUDIO_KEY").encode()
if not local.KEY:
    raise SystemExit("Missing provider configuration")
os.environ["PATH"] = f"{local.HOME}/c09/venv/bin:{local.HOME}/bin:" + os.environ["PATH"]
sdk_film.check_install()
if not pycld2.detect("The quick brown fox jumps over the lazy dog.", isPlainText=True)[0]:
    raise SystemExit("Language detector unavailable")
local.ENABLED = local.ANTIGRAVITY = True
threading.Thread(target=reconcile, args=(local.STORE, local.KEY), daemon=True).start()
boot = uuid.uuid4().hex
lock = threading.Lock()
state = {"phase": "ready"}
outputs = {}
incoming = Path("/tmp/input")
checkpoint = Path("/tmp/restore")
files = ("draft.json", "calls/writer.json", "charges/writer.json",
         "calls/r1-writer.json", "charges/r1-writer.json")


def owner_path(account):
    return local.STORE / hashlib.sha256(account.encode()).hexdigest()


def invoke(account, route, token, raw):
    stamp = str(int(time.time()*1000))
    prefix = "\n".join(["animation-v1", stamp, account, route, token, ""]).encode()
    signing = hmac.digest(local.KEY, b"animation-local-v1", "sha256").hex().encode()
    handler = object.__new__(local.Handler)
    handler.command, handler.path = ("POST" if raw else "GET"), "/" + route
    handler.connection = type("Connection", (), {"settimeout": lambda *_: None})()
    handler.rfile = io.BytesIO(raw)
    handler.headers = {"x-owner": account, "x-stamp": stamp, "idempotency-key": token,
                       "x-signature": hmac.digest(signing, prefix + raw, "sha256").hex(),
                       "content-length": str(len(raw))}
    result = []
    handler.reply = lambda status, data: result.append((status, data))
    handler.handle_task()
    return result[0]


def artifact(name, path):
    if not path.is_file() or path.is_symlink():
        raise ValueError("missing artifact")
    with path.open("rb") as f:
        sha = hashlib.file_digest(f, "sha256").hexdigest()
    outputs[name] = path
    return {"sha": sha, "bytes": path.stat().st_size}


def restore_workspace(folder):
    with tarfile.open(checkpoint, "r:gz") as tar:
        for item in tar:
            if item.isfile():
                tar.extract(item, folder, filter="data")
    # Checkpoints store regular files only. A preflight failure has no work
    # entries, and the existing script.json makes provision skip its chown.
    work = folder / "work"
    work.mkdir(exist_ok=True)
    os.chown(work, 65534, 65534)
    for path in work.rglob("*"):
        os.chown(path, 65534, 65534, follow_symlinks=False)


def run(account, route, token, job, watermark):
    global state
    try:
        root = owner_path(account)
        folder = root / job
        if route.endswith("/resume"):
            folder.mkdir(parents=True, exist_ok=True)
            restore_workspace(folder)
        code, result = invoke(account, route, token, incoming.read_bytes())
        if code not in (200, 202):
            state = {"phase": "failed", "status": code}
            if route.endswith("/draft"):
                failure = result.get("failedDraft") or {}
                state["failure"] = {k: failure[k] for k in ("reason", "actual") if k in failure}
            return
        if route.endswith("/draft"):
            record = {name: read(folder/name) for name in files if (folder/name).is_file()}
            outputs["receipt"] = Path("/tmp/draft.json")
            save(outputs["receipt"], record)
            state = {"phase": "written"}
            return
        while True:
            status = read(folder/"status.json")
            if status.get("finished"):
                break
            if status.get("movie"):
                state = {"phase": "review"}
            time.sleep(1)
        data = invoke(account, "commerce/jobs", "-", b"")[1]
        row = next(r for r in data["jobs"] if r["id"] == job)
        report = {"phase": "complete", "row": row}
        if row["movie"]:
            report["movie"] = artifact("original", folder/"movie.mp4")
            if watermark:
                marked = folder/"watermarked.mp4"
                render_watermark(folder/"movie.mp4", marked)
                report["watermarked"] = artifact("watermarked", marked)
            if row.get("previous"):
                report["previous"] = artifact("previous", folder/"previous.mp4")
            if row.get("inspected"):
                report["checked"] = artifact("checked", folder/"revised/movie.mp4")
            try:
                cover = invoke(account, "commerce/"+job+"/cover", "-", b"")[1]
                outputs["cover"] = Path("/tmp/cover.jpg")
                outputs["cover"].write_bytes(cover)
            except Exception:
                pass
        elif row.get("recoverable"):
            target = Path("/tmp/recovery.gz")
            with tarfile.open(target, "w:gz", compresslevel=1) as tar:
                for path in folder.rglob("*"):
                    if not path.is_symlink() and path.is_file() and path.resolve().is_relative_to(folder):
                        tar.add(path, arcname=str(path.relative_to(folder)), recursive=False)
            report["checkpoint"] = artifact("checkpoint", target)
        if row.get("reusable"):
            story = invoke(account, "commerce/"+job+"/story", "-", b"")[1]
            outputs["story"] = Path("/tmp/story.json")
            save(outputs["story"], story)
        state = report
    except Exception as exc:
        state = {"phase": "failed", "status": 422, "category": type(exc).__name__}


def probe_renderer():
    # Dedicated readiness container only. Match the real sandbox path and UID.
    folder = owner_path("readiness") / str(uuid.uuid4())
    work = folder / "work"
    work.mkdir(parents=True)
    try:
        os.chown(work, 65534, 65534)
        studio_run.verify_runtime(work)
    finally:
        shutil.rmtree(folder)


class Transport(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send(self, value, code=200):
        raw = json.dumps(value).encode()
        self.send_response(code)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == "/state":
            return self.send(dict(state, boot=boot))
        if self.path == "/health":
            try:
                probe_renderer()
            except Exception:
                return self.send({"ready": False, "renderer": False}, 503)
            # TLS handshake only. No request, credential or prompt sent.
            if not local.WRITER_KEY:
                return self.send({"ready": False, "writer": False}, 503)
            errors = {}
            for service, host in (("studio", "api.tu-zi.com"), ("writer", "api.deepseek.com")):
                try:
                    with socket.create_connection((host, 443), 15) as sock:
                        with ssl.create_default_context().wrap_socket(sock, server_hostname=host):
                            pass
                except OSError as exc:
                    errors[service] = type(exc).__name__
            if errors:
                return self.send({"ready": False, "renderer": True, "tlsErrors": errors}, 503)
            return self.send({"ready": True, "tls": True, "sdk": local.ANTIGRAVITY,
                              "renderer": True, "writer": True})
        path = outputs.get(self.path[1:])
        if not path:
            return self.send({}, 404)
        with path.open("rb") as f:
            self.send_response(200)
            self.send_header("Content-Length", str(path.stat().st_size))
            self.end_headers()
            shutil.copyfileobj(f, self.wfile)

    def do_PUT(self):
        global state
        length = int(self.headers.get("Content-Length", "0"))
        if length < 0 or length > 8*1024*1024 or self.headers.get("X-Boot") != boot:
            return self.send({}, 400)
        data = self.rfile.read(length)
        if len(data) != length:
            return self.send({}, 400)
        with lock:
            if state["phase"] != "ready":
                return self.send(dict(state, boot=boot))
            account = self.headers["X-Owner"]
            if match := re.fullmatch(r"/(input|restore)/(\d+)", self.path):
                file = incoming if match[1] == "input" else checkpoint
                offset = int(match[2])
                if offset > (file.stat().st_size if file.exists() else 0):
                    return self.send({}, 409)
                with file.open("r+b" if file.exists() else "wb") as f:
                    f.seek(offset)
                    f.write(data)
                    f.truncate()
            elif match := re.fullmatch(f"/draft/({local.ID})", self.path):
                folder = owner_path(account)/match[1]
                for name, value in json.loads(data).items():
                    if name not in files:
                        return self.send({}, 400)
                    (folder/name).parent.mkdir(parents=True, exist_ok=True)
                    save(folder/name, value)
            elif self.path == "/begin":
                args = json.loads(data)
                token, job, route = args["token"], args["job"], args["route"]
                if not all(re.fullmatch(local.ID, k) for k in (token, job)) or not re.fullmatch(
                        r"commerce/\d+/(draft|film|resume)", route):
                    return self.send({}, 400)
                if incoming.stat().st_size != args["bytes"]:
                    return self.send({}, 400)
                state = {"phase": "running"}
                # Only the private launch envelope sets delivery policy. The
                # user-controlled input is never consulted for this flag.
                launch = (account, route, token, job, args.get("watermark") is True)
                threading.Thread(target=run, args=launch, daemon=True).start()
            else:
                return self.send({}, 404)
            self.send(dict(state, boot=boot))


ThreadingHTTPServer(("0.0.0.0", 8080), Transport).serve_forever()
