#!/bin/bash
# Overlay for the existing offline renderer. Only public CAs and the private
# transport are new. No test entrypoint, jobs, credentials or .dev.vars.
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
out=.tools/ip37b
mkdir -p "$out" "$d/opt/web/animation" "$d/etc/ssl/certs"
cp web/animation/container/live.py "$d/opt/web/animation/"
cp /etc/ssl/certs/ca-certificates.crt "$d/etc/ssl/certs/"
ln -s /etc/ssl/certs/ca-certificates.crt "$d/etc/ssl/cert.pem"
mkdir -p "$d/usr/lib/ssl"
ln -s /etc/ssl/certs/ca-certificates.crt "$d/usr/lib/ssl/cert.pem"
ln -s /etc/ssl/certs "$d/usr/lib/ssl/certs"
tar --numeric-owner --sort=name --mtime=@0 -C "$d" -cf "$out/live.tar" .
sha256sum "$out/live.tar" | cut -d' ' -f1 > "$out/live.diff"
gzip -n -fc "$out/live.tar" > "$out/live.gz"
