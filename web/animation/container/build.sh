#!/bin/bash
# Local x86_64 OCI image. No registry, pip, apt, Docker socket or live credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
d="$HOME/.local/share/stickman-local-5194"
[[ $HOME == /root && $(uname -m) == x86_64 && -x /usr/bin/python3.12 ]]
out=$(mktemp -d "$HOME/stickman-oci.XXXXXXXX")
root="$out/rootfs"
mkdir -p "$root"
trap 'rm -rf -- "$root"' EXIT
mkdir -p "$root"/{dev,proc,tmp,run,etc,root,usr/{bin,sbin,lib64,lib/x86_64-linux-gnu,share},opt/web/animation,mnt/c/Windows/Fonts}
for dir in bin sbin lib lib64; do ln -s "usr/$dir" "$root/$dir"; done
# Only the system tools used by the studio and renderer. Never copy host /etc or /root.
for tool in bash dash ip unshare mount umount setpriv python3.12 which.debianutils \
  awk sed grep find xargs gzip tar ps ldd; do
  install -m755 "/usr/bin/$tool" "$root/usr/bin/$tool"
done
install -m755 /usr/sbin/chroot "$root/usr/sbin/chroot"
for tool in $(dpkg-query -L coreutils | grep '^/usr/bin/'); do
  [[ ! -f $tool ]] || install -m755 "$tool" "$root/usr/bin/"
done
ln -s dash "$root/usr/bin/sh"
ln -s python3.12 "$root/usr/bin/python3"
ln -s which.debianutils "$root/usr/bin/which"
cp -a /usr/lib64/ld-linux-x86-64.so.2 "$root/usr/lib64/"
cp -a /usr/lib/x86_64-linux-gnu/{ld-linux-x86-64.so.2,lib*.so*} "$root/usr/lib/x86_64-linux-gnu/"
cp -a /usr/lib/{python3.12,locale} "$root/usr/lib/"
cp -a /usr/lib/x86_64-linux-gnu/gconv "$root/usr/lib/x86_64-linux-gnu/"
cp -a /usr/share/{fontconfig,fonts} "$root/usr/share/"
cp -a /etc/fonts "$root/etc/"
printf 'root:x:0:0:root:/root:/bin/bash\nnobody:x:65534:65534:nobody:/tmp:/bin/sh\n' > "$root/etc/passwd"
printf 'root:x:0:\nnogroup:x:65534:\n' > "$root/etc/group"
printf '127.0.0.1 localhost\n::1 localhost\n' > "$root/etc/hosts"
ln -s /proc/mounts "$root/etc/mtab"
ldconfig -r "$root"
# Preserve the studio's dependency paths, including its separate SDK and rendering venvs.
for dir in c09/node_modules c10/voice-deps c10/speech-deps m16/zh ip11-deps; do
  mkdir -p "$root$d/$dir"
  cp -a "$d/$dir/." "$root$d/$dir/"
done
for env in c09/venv ip15/env; do
  mkdir -p "$root$d/$env/bin"
  cp -a "$d/$env"/{pyvenv.cfg,lib} "$root$d/$env/"
  cp -a "$d/$env"/bin/python{,3,3.12} "$root$d/$env/bin/"
done
for file in bin/node bin/ffprobe; do
  install -Dm755 "$d/$file" "$root$d/$file"
done
ln "$root$(realpath "$d/c09/venv/bin/ffmpeg")" "$root$d/c09/venv/bin/ffmpeg"
for file in voices.bin model.onnx; do
  install -Dm644 "$d/c10/local-voice/$file" "$root$d/c10/local-voice/$file"
done
mkdir "$root$d/animation-jobs"
# Include source files only. The WSL font and a disposable offline config are runtime mounts.
cp *.py *.cjs *.sh prompts.json workshop-rates.json brief.txt "$root/opt/web/animation/"
mkdir "$root/opt/web/animation/runtime"
cp runtime/{*.py,*.cjs} "$root/opt/web/animation/runtime/"
# source_check.cjs loads TypeScript relative to the trusted service, outside /work.
ts="$root/opt/web/node_modules/typescript"
mkdir -p "$ts/lib"
cp ../node_modules/typescript/{package.json,LICENSE.txt,ThirdPartyNoticeText.txt} "$ts/"
cp ../node_modules/typescript/lib/typescript.js "$ts/lib/"
sed -i 's/\r$//' "$root"/opt/web/animation/*.sh
find "$root" -type d -name __pycache__ -prune -exec rm -rf -- {} +
chmod -R a+rX "$root"
chmod 1777 "$root/tmp"
mkdir -p "$out/blobs/sha256"
tar --sort=name --owner=0 --group=0 --mtime=@0 -C "$root" -cf "$out/layer.tar" .
python3 -B container/image.py "$out"
