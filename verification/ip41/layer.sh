#!/bin/bash
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
dest="$d/opt/verification"
mkdir -p "$dest" .tools/ip41
cp verification/ip39/serve.py "$dest/base.py"
cp verification/ip40/serve.py "$dest/transport.py"
cp verification/ip40/recover.py "$dest/session.py"
cp verification/ip39/replay.py verification/ip41/{recover,serve}.py "$dest/"
tar --numeric-owner --sort=name --mtime=@0 -C "$d" -cf .tools/ip41/resume.tar .
sha256sum .tools/ip41/resume.tar | cut -d' ' -f1 > .tools/ip41/resume.diff
gzip -n -fc .tools/ip41/resume.tar > .tools/ip41/resume.gz
