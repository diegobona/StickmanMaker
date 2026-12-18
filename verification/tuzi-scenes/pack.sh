#!/usr/bin/env bash
set -euo pipefail
printf "file 'courage/compare.mp4'\nfile 'kindness/compare.mp4'\nfile 'mystery/compare.mp4'\n" > playlist.txt
# Compress the three PCM mixes as one stream to avoid AAC priming at the two joins.
ffmpeg -v error -xerror -y -f concat -safe 1 -i playlist.txt -i courage/ai/sound.wav -i kindness/ai/sound.wav -i mystery/ai/sound.wav \
 -filter_complex '[1:a]atrim=duration=30,asetpts=PTS-STARTPTS[x];[2:a]atrim=duration=30,asetpts=PTS-STARTPTS[y];[3:a]atrim=duration=30,asetpts=PTS-STARTPTS[z];[x][y][z]concat=n=3:v=0:a=1[a]' \
 -map 0:v -map '[a]' -c:v copy -c:a aac -b:a 192k -t 90 -movflags +faststart comparison.mp4
ffmpeg -v error -xerror -i comparison.mp4 -progress pipe:1 -f null - >decode.log
tail -n 12 decode.log
grep -qx 'frame=2700' decode.log
grep -qx 'progress=end' decode.log
