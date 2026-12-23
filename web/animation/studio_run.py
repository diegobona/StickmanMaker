"""Isolated local execution and read-only reconciliation for archived IP11 workspaces."""
import fcntl
from contextlib import contextmanager
import os
from pathlib import Path
import stat
import subprocess
import sys

from ledger import bounded_timeout, charge, provider, read, summary
from runner import save
from studio_begin import HERE, credential, folder_for


def bill(folder,key):
    rate=None
    for p in sorted((folder/"calls").glob("*.json")):
        target=folder/"charges"/p.name
        if target.exists() or not p.stat().st_size:
            continue
        info=read(p)
        if not info.get("request_id") or "seconds" not in info:
            continue
        if not rate:
            cfg=provider(key,"status")
            rate=cfg["usd_exchange_rate"]/cfg["quota_per_unit"]
        line=charge(key,info["request_id"],rate)
        if line:
            save(target,dict(line,request_id=info["request_id"],label=info["label"]))


def execute(work,command,*,deadline=None):
    # Large programs do not fit Linux's per-argument limit. Mount read-only
    # from outside the model-writable directory, always with a fixed name.
    script=work.parent/"execute.sh"
    script.write_text(command,encoding="utf8")
    args=["unshare","-mnfp","--kill-child","--","bash",str(HERE/"studio.sh"),str(work),"bash /run-film.sh"]
    status=work.parent/"status.json"
    job=read(status) if status.is_file() else {}
    if job.get("pipeline")==6:
        args.append("check-scenes")
    timeout=bounded_timeout(job.get("deadline",deadline),910)
    with subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,stdin=subprocess.DEVNULL) as proc:
        # Drain all output, only return a limited tail. No untrusted process on the host.
        import threading
        tail=bytearray()
        def drain():
            for chunk in iter(lambda:proc.stdout.read(16384),b""):
                tail.extend(chunk)
                del tail[:-32768]
        worker=threading.Thread(target=drain,daemon=True)
        worker.start()
        try:
            code=proc.wait(timeout=timeout)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()
            return "shell timeout"
        worker.join(timeout=3)
        return f"exit {code}\n"+tail.decode("utf8","replace")[-7000:]


@contextmanager
def media_directory(work,directory):
    p=Path(directory)
    if p.is_absolute():
        p=p.relative_to("/work")
    if ".." in p.parts:
        raise ValueError("use a directory under /work")
    flags=os.O_RDONLY|os.O_NOFOLLOW|os.O_DIRECTORY
    fd=os.open(work,flags)
    try:
        for part in p.parts:
            child=os.open(part,flags,dir_fd=fd)
            os.close(fd)
            fd=child
        yield fd
    finally:
        os.close(fd)


def media(work,name,limit,*,prefix=None):
    p=Path(name)
    if not p.name or p.name=="..":
        raise ValueError("use a file under /work")
    with media_directory(work,p.parent) as fd:
        result=os.open(p.name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=fd)
    with os.fdopen(result,"rb") as f:
        s=os.fstat(f.fileno())
        if not stat.S_ISREG(s.st_mode) or not 0<s.st_size<=limit:
            raise ValueError("missing or oversized file")
        return f.read(min(limit+1,prefix) if prefix else limit+1)


def verify_runtime(work):
    """Probe the real, isolated toolchain once per worker, before the first purchase."""
    script=r"""set -e
cd /tmp
which ffmpeg ffprobe node python3 >/dev/null
test -r /tts/model.onnx
test -r /tts/voices.bin
node -e "const c=require('@napi-rs/canvas'); if(!c.GlobalFonts.registerFromPath('/mnt/c/Windows/Fonts/msyhbd.ttc','Check')) process.exit(1)"
for dir in /tmp /work; do
  (cd "$dir" && node --input-type=module -e "import { createCanvas } from '@napi-rs/canvas'; createCanvas(2,2).getContext('2d')")
done
python3 -c "import numpy, scipy, soundfile, PIL, importlib.util as u; assert u.find_spec('kokoro_onnx') and u.find_spec('misaki')"
ffmpeg -nostdin -loglevel error -f lavfi -i color=s=32x32 -f lavfi -i anullsrc -t 0.1 -c:v libx264 -c:a aac check.mp4
ffprobe -v error -show_entries stream=codec_name -of csv=p=0 check.mp4
python3 -c "import zipfile; print('voices='+','.join(n[:-4] for n in zipfile.ZipFile('/tts/voices.bin').namelist() if n.endswith('.npy')))"
"""
    response=execute(work,script)
    if not response.startswith("exit 0\n") or not {"h264","aac"}.issubset(response.splitlines()):
        raise RuntimeError("studio tools failed: "+response[-320:])
    return next((line[7:] for line in response.splitlines() if line.startswith("voices=")), "")


def ensure_runtime(work):
    global _verified, _voices
    if not _verified:
        _voices=verify_runtime(work)
        _verified=True
    return _voices


_verified=False
_voices=""


if __name__=="__main__":
    if len(sys.argv)!=3 or sys.argv[2]!="--bill":
        raise SystemExit("IP11 archived. Only --bill is available.")
    os.umask(0o077)
    folder=folder_for(sys.argv[1])
    with (folder/"lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        bill(folder,credential())
        print(summary(folder,{}))
