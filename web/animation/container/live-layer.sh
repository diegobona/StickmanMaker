#!/bin/bash
# Overlay for the existing offline renderer. No test entrypoint, jobs,
# credentials or .dev.vars.
set -euo pipefail
d=$(mktemp -d)
trap 'rm -rf -- "$d"' EXIT
out=.tools/ip37b
mkdir -p "$out" "$d/opt/web/animation" "$d/etc/ssl/certs"
# The shared renderer mounts this compatibility path even for English films.
# Ship the same open font as the cloud replay, never the host Windows font.
font=.tools/ip39/NotoSansCJKsc-Bold.otf
license=.tools/ip39/FONT-LICENSE
echo "b5f0d1a190a7f9b43c310a8850630af12553df32c4c050543f9059732d9b4c0a  $font" | sha256sum -c -
echo "6a73f9541c2de74158c0e7cf6b0a58ef774f5a780bf191f2d7ec9cc53efe2bf2  $license" | sha256sum -c -
install -Dm644 "$font" "$d/mnt/c/Windows/Fonts/msyhbd.ttc"
install -Dm644 "$license" "$d/mnt/c/Windows/Fonts/NotoSansCJKsc-Bold-LICENSE"
cp web/animation/container/live.py "$d/opt/web/animation/"
runtime=/root/.local/share/stickman-local-5194
NODE_PATH="$runtime/c09/node_modules" "$runtime/bin/node" web/animation/container/watermark.cjs "$d/opt/web/animation/watermark.png"
cp web/animation/watermark.py "$d/opt/web/animation/"
cp web/animation/{runner,local,studio_begin,sdk_session,sdk_state,studio_api,film_language,batch,story_cues,story_check,animation_account}.py "$d/opt/web/animation/"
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
