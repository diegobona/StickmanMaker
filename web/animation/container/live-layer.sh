#!/bin/bash
# Overlay for the existing offline renderer. No test entrypoint, jobs,
# credentials or .dev.vars.
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
out=.tools/ip37b
mkdir -p "$out" "$d/opt/web/animation" "$d/etc/ssl/certs"
cp web/animation/container/live.py "$d/opt/web/animation/"
cp web/animation/{runner,local,studio_begin,sdk_session,studio_api,film_language}.py "$d/opt/web/animation/"
wheel=.tools/ip42/pycld2-0.42-cp312-cp312-manylinux_2_17_x86_64.manylinux2014_x86_64.whl
echo "1dc9bb56e2c44b3c55857442b3975cca0398c0c31b6ad9138c6f6ab7a2a36f49  $wheel" | sha256sum -c -
python3 -m zipfile -e "$wheel" "$d/opt/web/animation/"
cp /etc/ssl/certs/ca-certificates.crt "$d/etc/ssl/certs/"
ln -s /etc/ssl/certs/ca-certificates.crt "$d/etc/ssl/cert.pem"
mkdir -p "$d/usr/lib/ssl"
ln -s /etc/ssl/certs/ca-certificates.crt "$d/usr/lib/ssl/cert.pem"
ln -s /etc/ssl/certs "$d/usr/lib/ssl/certs"
tar --numeric-owner --sort=name --mtime=@0 -C "$d" -cf "$out/live.tar" .
sha256sum "$out/live.tar" | cut -d' ' -f1 > "$out/live.diff"
gzip -n -fc "$out/live.tar" > "$out/live.gz"
