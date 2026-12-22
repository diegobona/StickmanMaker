#!/usr/bin/env bash
# This runner intentionally has no online mode or provider credentials.
set -eu
cd "$(dirname "$0")"
py="${IP15_PYTHON:-$HOME/.local/share/stickman-local-5194/ip15/env/bin/python}"
suite=offline.py
if [[ ${1:-} == site ]]; then suite=site.py; shift; fi
exec unshare --net -- env -i PATH=/usr/sbin:/usr/bin:/bin LANG=C.UTF-8 bash -ec '
  ip link set lo up
  exec timeout 90 "$@"' ip15 "$py" -B "$suite" "$@"
