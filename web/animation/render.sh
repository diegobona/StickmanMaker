#!/bin/bash
# Run inside new mount, PID and network namespaces on the local WSL development host.
set -euo pipefail
d="$HOME/.local/share/stickman-local-5194"
j=$(mktemp -d /tmp/stickman-anim.XXXXXXXX)
trap 'umount -l "$j" 2>/dev/null || true; rmdir "$j"' EXIT
mount -t tmpfs -o size=2300m,nosuid,nodev tmpfs "$j"
# Only the private tmpfs needs traversal by the unprivileged rendering UID.
umask 022
mkdir -p "$j"/{usr,proc,etc,dev,tmp,work,venv,zh,voice,speech,bin,nodes,mnt/c/Windows/Fonts}
ln -s usr/lib "$j/lib"; ln -s usr/lib64 "$j/lib64"
cp -r "$d/m16/zh/." "$j/zh/"
chmod -R a+rX "$j/zh"
cp -L "$d"/c10/local-voice/{voices.bin,model.onnx} "$j/work"
cp /mnt/c/Windows/Fonts/msyhbd.ttc "$j/mnt/c/Windows/Fonts"
cp -L "$d"/bin/node "$d"/c09/venv/bin/ffmpeg "$j/bin"
cp -r /etc/fonts "$j/etc/"
cp /etc/{ld.so.cache,passwd,group} "$j/etc/"
chmod 1777 "$j/tmp"
chown 65534:65534 "$j/work"
bind() { mount --bind "$1" "$j/$2"; mount -o remount,bind,ro,nosuid "$j/$2"; }
bind /usr usr; bind "$d/c09/venv" venv; bind "$d/c10/speech-deps" speech; bind "$d/c10/voice-deps" voice; bind "$d/c09/node_modules" nodes
for n in null zero urandom random; do touch "$j/dev/$n"; mount --bind "/dev/$n" "$j/dev/$n"; done
mount -t proc -o nosuid,nodev,noexec proc "$j/proc"
mkdir "$j/dev/shm"; chmod 1777 "$j/dev/shm"
shopt -s nullglob
cp main.py render.cjs script.json ref-*.png "$j/work/"
if [[ -f performance.cjs ]]; then
  cp cast*.cjs world.cjs props.cjs performance.cjs "$j/work/"
fi
if [[ -f stage.cjs ]]; then
  cp stage.cjs mix.py score.py "$j/work/"
fi
chmod a+r "$j"/work/*
(
  ulimit -u 512 -n 512 -t 880 -f 524288
  env -i PATH=/bin:/venv/bin:/usr/bin LC_ALL=C.UTF-8 HOME=/tmp PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/zh:/speech:/voice NODE_PATH=/nodes OMP_NUM_THREADS=4 OPENBLAS_NUM_THREADS=2 \
    /usr/bin/setpriv --no-new-privs /usr/sbin/chroot --userspec=65534:65534 "$j" /usr/bin/bash -ec \
    'cd /work; for m in *.cjs; do node --check "$m"; done; python -u main.py' </dev/null
)
umask 077
for file in movie.mp4 timeline.json; do
  test -f "$j/work/$file" && test ! -L "$j/work/$file" || exit 1
  cp -P "$j/work/$file" .
done
