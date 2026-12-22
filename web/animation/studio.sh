#!/bin/bash
# Local pilot only. Invoked under unshare with a private PID, mount and network namespace.
set -euo pipefail
d="$HOME/.local/share/stickman-local-5194"
work=$(realpath -e "$1")
[[ ! -L "$1" && "$work" =~ ^"$d"/animation-jobs/[0-9a-f]{64}/[0-9a-f-]{36}/work$ ]]
j=$(mktemp -d /tmp/stickman-studio.XXXXXXXX)
trap 'umount -l "$j" 2>/dev/null || true; rmdir "$j"' EXIT
mount -t tmpfs -o size=1400m,nosuid,nodev tmpfs "$j"
umask 022
install -m 0444 "$(dirname "$work")/execute.sh" "$j/run-film.sh"
mkdir -p "$j"/{usr,proc,etc,dev,tmp,work,venv,zh,voice,speech,bin,nodes,extras,mnt/c/Windows/Fonts,tts}
ln -s usr/lib "$j/lib"; ln -s usr/lib64 "$j/lib64"
cp -r "$d/m16/zh/." "$j/zh/"
chmod -R a+rX "$j/zh"
# Bind only the named dependencies. Never mount the parent data directory.
bind() { mount --bind "$1" "$j/$2"; mount -o remount,bind,ro,nosuid,nodev "$j/$2"; }
readonly_file() {
  touch "$j/$2"
  bind "$(realpath -e "$1")" "$2"
}
readonly_file "$d/c10/local-voice/voices.bin" tts/voices.bin
readonly_file "$d/c10/local-voice/model.onnx" tts/model.onnx
readonly_file "$d/bin/node" bin/node
readonly_file "$d/c09/venv/bin/ffmpeg" bin/ffmpeg
# Inspect the on-disk entry point after the model's writes, even if the
# same shell call both creates the files and launches the renderer.
toolpath=/bin:/venv/bin:/usr/bin
if [[ ${3:-} == check-scenes ]]; then
  install -m 0444 "$(dirname "$0")/scene_guard.py" "$j/scene_guard.py"
  install -m 0444 "$(dirname "$0")/scene_probe.cjs" "$j/scene_probe.cjs"
  mkdir "$j/checked"
  cat > "$j/checked/launch" <<'EOF'
#!/usr/bin/bash
case "${1:-}" in
  *.py|*.mjs|*.cjs|*.js|*.ts)
    /usr/bin/python3 -I -S /scene_guard.py "$1" || exit $? ;;
esac
case "${0##*/}" in
  node) exec /bin/node "$@" ;;
  *) exec "/venv/bin/${0##*/}" "$@" ;;
esac
EOF
  chmod 0555 "$j/checked/launch"
  for name in node python python3; do ln -s launch "$j/checked/$name"; done
  toolpath=/checked:$toolpath
fi
if [[ -x "$d/bin/ffprobe" ]]; then readonly_file "$d/bin/ffprobe" bin/ffprobe; fi
readonly_file /mnt/c/Windows/Fonts/msyhbd.ttc mnt/c/Windows/Fonts/msyhbd.ttc
# Debian's which points through /etc/alternatives, absent from the minimal root.
cp -L /usr/bin/which "$j/bin/which"
ln -s /usr/bin/sh "$j/bin/sh"
ln -s /usr/bin/bash "$j/bin/bash"
cp -r /etc/fonts "$j/etc/"
cp /etc/{ld.so.cache,passwd,group} "$j/etc/"
chmod 1777 "$j/tmp"
bind /usr usr; bind "$d/c09/venv" venv; bind "$d/c10/speech-deps" speech; bind "$d/c10/voice-deps" voice; bind "$d/c09/node_modules" nodes
# ESM ignores NODE_PATH. A read-only ancestor works for both /work and /tmp,
# including native packages loaded by other packages under /nodes.
ln -s /nodes "$j/node_modules"
bind "$d/ip11-deps" extras
mount --bind "$work" "$j/work"
mount -o remount,bind,rw,nodev,nosuid "$j/work"
for n in null zero urandom random; do touch "$j/dev/$n"; mount --bind "/dev/$n" "$j/dev/$n"; done
mount -t proc -o nosuid,nodev,noexec proc "$j/proc"
mkdir "$j/dev/shm"; chmod 1777 "$j/dev/shm"
ulimit -u 512 -n 512 -t 900 -f 524288 -v 12582912
env -i PATH="$toolpath" LC_ALL=C.UTF-8 HOME=/tmp PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=/zh:/speech:/voice:/extras NODE_PATH=/nodes OMP_NUM_THREADS=4 OPENBLAS_NUM_THREADS=2 \
    /usr/bin/setpriv --no-new-privs /usr/sbin/chroot --userspec=65534:65534 "$j" /usr/bin/bash -c \
    'cd /work && exec bash -c "$1"' -- "$2" </dev/null
