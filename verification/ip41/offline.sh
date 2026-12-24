#!/bin/bash
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
mkdir -p "$d"/{first,second,checkpoint,film,control}
tar xf .tools/ip41/resume.tar -C "$d"
base="$d/opt/verification"
mkdir "$base/ip15"
cp verification/ip15/{bridge,offline}.py "$base/ip15/"
cp verification/ip15/site.py "$base/ip15/site_fixture.py"
cp verification/a05/text.cjs "$base/"
tar xf .tools/ip39/a439db20.tgz -C "$d/first"
cp .tools/ip41/offline.json "$d/checkpoint/submission.json"
cp .tools/ip41/offline.json "$d/film/submission.json"
py=$HOME/.local/share/stickman-local-5194/ip15/env/bin/python
cd web/animation
unshare -n -- "$py" -Bu "$base/recover.py" "$d/first" "$d/checkpoint"
"$py" -c 'import sys,tarfile;tarfile.open(sys.argv[1]).extractall(sys.argv[2],filter="data")' "$d/checkpoint/checkpoint.tgz" "$d/second"
unshare -n -- "$py" -Bu "$base/recover.py" "$d/second" "$d/film"
unshare -n -- "$py" -Bu "$base/replay.py" "$d/first" "$d/control"
cmp "$d"/{control,film}/movie.mp4
echo 'IP41 paired control and website replay equal'
