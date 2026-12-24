#!/bin/bash
# Run from the repository root in WSL2. No Docker daemon or registry required.
set -euo pipefail
if command -v runc >/dev/null; then
  exec python3 -B verification/ip38/bundle.py "$(command -v runc)" "$@"
fi
# Use the locally installed Docker Desktop binary in a private mount namespace.
iso=${DOCKER_DESKTOP_ISO:-}
test -f "$iso" || { echo 'Set DOCKER_DESKTOP_ISO to your local docker-desktop.iso' >&2; exit 1; }
exec unshare --mount --propagation private -- bash -ec '
  p=$(mktemp -d)
  trap "umount \"$p\" && rmdir \"$p\"" EXIT
  mount -t iso9660 -o ro,loop,nosuid,nodev "$1" "$p"
  shift
  python3 -B verification/ip38/bundle.py "$p/usr/bin/runc" "$@"
' ip38 "$iso" "$@"
