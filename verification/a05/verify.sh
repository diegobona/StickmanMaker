#!/bin/bash
set -euo pipefail
d="$HOME/.local/share/stickman-local-5194"
ff="$d/c09/venv/bin/ffmpeg"
cd .tools/a05
for case in "$@"; do
  id=$(echo "$case" | cut -d- -f1)
  src=("$d"/animation-jobs/*/"$id"*/movie.mp4)
  dest="$case.mp4"
  probe(){ "$d/bin/ffprobe" -v error -show_entries stream=codec_name,width,height,r_frame_rate,sample_rate,duration,nb_frames -of csv=p=0 "$1"; }
  audio(){ "$ff" -v error -i "$1" -map 0:a -c:a copy -f hash -hash sha256 -; }
  test -s "$dest"
  test "$(probe "$src")" = "$(probe "$dest")"
  probe "$dest"
  test "$(audio "$src")" = "$(audio "$dest")"
  echo "$case AAC identical $(audio "$dest")"
  if cmp -s "$src" "$dest"; then echo "$case MP4 identical"; continue; fi
  "$ff" -nostdin -hide_banner -xerror -nostats -i "$src" -i "$dest" -lavfi "[0:v][1:v]ssim=stats_file=$case.ssim" -an -f null - 2>&1 | grep 'SSIM'
  awk -v name="$case" 'BEGIN {m=2} {split($5,a,":"); if(a[2]<m){m=a[2];f=$1} sum+=a[2]} END {print name,NR,"mean",sum/NR,"min",m,f; if(NR!=1440 && NR!=1800)exit 1}' "$case.ssim"
done
