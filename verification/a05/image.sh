#!/bin/bash
# Assemble a render-only OCI image. No API client, assets, font or account configuration.
set -euo pipefail
out="$PWD/.tools/a05"
d="$HOME/.local/share/stickman-local-5194"
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
mkdir -p "$out" "$tmp"/{base/{bin,lib/x86_64-linux-gnu,lib64,tmp,work,bench,node_modules/@napi-rs},node/bin,ff/bin}
cp -L /lib64/ld-linux-x86-64.so.2 "$tmp/base/lib64/"
cp -L /lib/x86_64-linux-gnu/lib{c.so.6,stdc++.so.6,m.so.6,gcc_s.so.1,dl.so.2,rt.so.1,pthread.so.0,acl.so.1,selinux.so.1,pcre2-8.so.0} "$tmp/base/lib/x86_64-linux-gnu/"
cp /usr/bin/{tar,gzip} "$tmp/base/bin/"
cp "$d/bin/node" "$tmp/node/bin/"
cp -L "$d/c09/venv/bin/ffmpeg" "$tmp/ff/bin/"
cp -r "$d"/c09/node_modules/@napi-rs/{canvas,canvas-linux-x64-gnu} "$tmp/base/node_modules/@napi-rs/"
cp verification/a05/{server,text}.cjs "$tmp/base/bench/"
python3 - "$out" "$tmp/base/bench/cases.json" <<'PY'
from pathlib import Path
import sys,json,hashlib
out=Path(sys.argv[1])
cases={}
for k in ['a439db20','b9b4b607']:
    src=out/(k+'.tgz')
    meta=json.loads((out/(k+'.json')).read_bytes())
    cases[k]=dict(meta,archive=hashlib.sha256(src.read_bytes()).hexdigest(),bytes=src.stat().st_size)
Path(sys.argv[2]).write_text(json.dumps(cases))
PY
chmod 1777 "$tmp/base/tmp"
chown 65534:65534 "$tmp/base/work"
for layer in node ff base;do
  tar --sort=name --mtime=@0 --numeric-owner -C "$tmp/$layer" -cf "$tmp/$layer.tar" .
  sha256sum "$tmp/$layer.tar" | cut -d' ' -f1 > "$out/$layer.diff"
  gzip -n -3 -c "$tmp/$layer.tar" > "$out/$layer.gz"
done
ls -lh "$out"/*.gz
