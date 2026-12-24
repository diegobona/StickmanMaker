#!/bin/bash
set -euo pipefail
out=$PWD/.tools/ip39
root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
test -s "$out/FONT-LICENSE"
check=$root/opt/verification
mkdir -p "$check"/{ip15,ip38} "$root"/{opt/web,mnt/c/Windows/Fonts}
cp verification/ip39/{replay,probe,serve}.py "$out/cases.json" verification/a05/text.cjs "$check/"
cp verification/ip15/{bridge,offline}.py "$check/ip15/"
cp verification/ip15/site.py "$check/ip15/site_fixture.py"
cp verification/ip38/check.py "$check/ip38/"
install -Dm644 verification/tuzi/aquarium.png "$check/tuzi/aquarium.png"
# Only for exercising the legacy path in the runtime probe. The films use the original glyph pixels.
cp "$out/NotoSansCJKsc-Bold.otf" "$root/mnt/c/Windows/Fonts/msyhbd.ttc"
cp "$out/FONT-LICENSE" "$root/mnt/c/Windows/Fonts/NotoSansCJKsc-Bold-LICENSE"
echo '["/root/.local/share/stickman-local-5194/ip15/env/bin/python","-Bu","local.py","--antigravity"]' > "$check/entry.json"
echo 'STICKMAN_IMAGE_API_KEY=offline-fixture' > "$root/opt/web/.dev.vars"
chmod 600 "$root/opt/web/.dev.vars"
tar --numeric-owner --sort=name --mtime=@0 -C "$root" -cf "$out/check.tar" .
sha256sum "$out/check.tar" |cut -d' ' -f1 > "$out/check.diff"
gzip -n -3 -fc "$out/check.tar" > "$out/check.gz"
