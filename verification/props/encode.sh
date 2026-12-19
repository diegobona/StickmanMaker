#!/bin/sh
# Run in the offline renderer with /tests mounted on the data drive.
set -eu
cd /tests/props
export PYTHONPATH=/app/vendor/engine:/app/vendor:/app
export STICKMAN_PREVIEW_LIBRARY=1
if [ "$#" -eq 0 ]; then set -- w1 s1 s2 k2 p1 w2 g2 g1 p2 k1; fi
python -u replay.py after "$@"
for job in "$@"; do
  (
    cd "after/$job"
    NODE_OPTIONS=--require=/tests/props/audit.cjs python /app/render.py >render.log
    python -c 'import json,sys; r=json.load(open("report.json")); a=json.load(open("labels.json")); assert not a["labels"] and a["calls"]>=900; print(sys.argv[1],r["frames"],r["elapsedSeconds"]["qc"],r["warnings"],a["calls"],flush=True)' "$job"
  )
done
