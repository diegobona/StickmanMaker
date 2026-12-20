#!/usr/bin/env bash
# Local development only, Ubuntu 24.04 x86-64. Assets stay outside the repo.
set -euo pipefail
home="${STICKMAN_VISION_HOME:-$HOME/.local/share/stickman-local-5194/c14z13}"
mkdir -p "$home"
cd "$home"
umask 077
fetch_verified() {
  local name="$1" hash="$2" url="$3"
  if [[ ! -f "$name" ]]; then
    curl --proto '=https' --proto-redir '=https' -fsSL --retry 2 -o "$name.temp" "$url"
    echo "$hash  $name.temp" | sha256sum --check --status - || exit 1
    mv -- "$name.temp" "$name"
  fi
  echo "$hash  $name" | sha256sum --check --status - || { echo "Checksum failed for $name" >&2; exit 1; }
}
build=llama-b13546
archive="$build-bin-ubuntu-x64.tar.gz"
base=https://huggingface.co/ggml-org/Qwen3-VL-2B-Instruct-GGUF/resolve/ea6a11058182570be6436b9a2e4ee7f7b49f908d
model=Qwen3-VL-2B-Instruct-Q8_0.gguf
fetch_verified "$model" b7802e29f71a9e5b5e3f83f613df898a2204342dcea71a231ea501d481813c39 "$base/$model"
fetch_verified "mmproj-$model" 69066c8f279ec85ff48ab4059f6ebba0d2932ca57667f2bbdac7d9805bca9e7b "$base/mmproj-$model"
fetch_verified "$archive" 92c586cb9d028ce9e565c8e70c99c6d35677a6f9ce6fdcfa5f9af8dfff47569a "https://github.com/ggml-org/llama.cpp/releases/download/b13546/$archive"
if [[ ! -x "$build/llama-server" ]]; then tar -xzf "$archive"; fi
export LD_LIBRARY_PATH="$PWD/$build:$PWD/libs/usr/lib/x86_64-linux-gnu"
if ldd "$build/llama-server" | grep -q 'libgomp.so.1 => not found'; then
  fetch_verified libgomp.deb cc2ca1193d2c11d7383bdb03dd333cc621d128237b82dafeb8d7f2bd8302f3dd https://archive.ubuntu.com/ubuntu/pool/main/g/gcc-14/libgomp1_14-20240412-0ubuntu1_amd64.deb
  dpkg-deb -x libgomp.deb ./libs
fi
exec "$build/llama-server" -m "$model" --mmproj "mmproj-$model" --alias stickman-portrait-v1 \
  --host 127.0.0.1 --port 53149 -t 6 -np 1 -c 2048 --image-max-tokens 384 \
  --no-webui --no-slots --no-warmup --log-disable

