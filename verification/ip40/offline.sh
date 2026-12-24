#!/bin/bash
# Run from the project root in the IP39 Linux environment.
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
mkdir -p "$d"/{ip15,first,second,checkpoint,film,control}
cp verification/ip15/{bridge,offline}.py "$d/ip15/"
cp verification/ip15/site.py "$d/ip15/site_fixture.py"
cp verification/ip39/replay.py verification/ip40/recover.py verification/a05/text.cjs "$d/"
tar xf .tools/ip39/a439db20.tgz -C "$d/first"
py=$HOME/.local/share/stickman-local-5194/ip15/env/bin/python
cd web/animation
# Compare against uninterrupted rendering on the same host and toolchain.
unshare -n -- "$py" -Bu "$d/replay.py" "$d/first" "$d/control"
unshare -n -- "$py" -Bu "$d/recover.py" "$d/first" "$d/checkpoint"
"$py" -c 'import sys,tarfile;tarfile.open(sys.argv[1]).extractall(sys.argv[2],filter="data")' "$d/checkpoint/checkpoint.tgz" "$d/second"
unshare -n -- "$py" -Bu "$d/recover.py" "$d/second" "$d/film"
sha256sum "$d"/{control,film}/movie.mp4
cmp "$d"/{control,film}/movie.mp4
echo 'IP40 local uninterrupted and recovered MP4 identical'
