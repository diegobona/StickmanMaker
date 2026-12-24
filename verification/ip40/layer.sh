#!/bin/bash
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
dest="$d/opt/verification"
mkdir -p "$dest" .tools/ip40
cp verification/ip39/serve.py "$dest/base.py"
cp verification/ip39/replay.py verification/ip40/{recover,serve}.py "$dest/"
tar --numeric-owner --sort=name --mtime=@0 -C "$d" -cf .tools/ip40/resume.tar .
sha256sum .tools/ip40/resume.tar | cut -d' ' -f1 > .tools/ip40/resume.diff
gzip -n -fc .tools/ip40/resume.tar > .tools/ip40/resume.gz
