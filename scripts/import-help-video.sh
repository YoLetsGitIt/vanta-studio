#!/usr/bin/env bash
# Adds a narrated how-to video to the Help page.
#   scripts/import-help-video.sh <id> <recording.mov> [start-seconds] [end-seconds]
# <id> is one of the ids in lib/helpVideos.js (e.g. walkins). The recording is a screen
# recording with your voice (QuickTime: File → New Screen Recording, Options → your mic).
# Writes public/help/<id>.mp4 (1280 wide, H.264 + AAC, starts playing before it has fully
# downloaded), public/help/<id>.jpg (poster) and the entry in lib/helpVideoFiles.json.
set -euo pipefail
cd "$(dirname "$0")/.."
id="${1:?id, e.g. walkins}"; src="${2:?the recording}"; start="${3:-0}"; end="${4:-}"
grep -q "id: '$id'" lib/helpVideos.js || { echo "Unknown id '$id'. See lib/helpVideos.js." >&2; exit 1; }
[ -f "$src" ] || { echo "No such file: $src" >&2; exit 1; }
trim=(-ss "$start"); [ -n "$end" ] && trim+=(-to "$end")
out="public/help/$id.mp4"; poster="public/help/$id.jpg"
ffmpeg -y -loglevel error "${trim[@]}" -i "$src" \
  -vf "scale='min(1280,iw)':-2:flags=lanczos,format=yuv420p" -r 30 \
  -c:v libx264 -preset slow -crf 26 -profile:v high \
  -af "highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11" -c:a aac -b:a 128k -ac 1 \
  -movflags +faststart "$out"
ffmpeg -y -loglevel error -ss 1 -i "$out" -frames:v 1 -q:v 4 "$poster"
duration=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$out")
v=$(date +%Y%m%d%H%M)
node -e '
const fs = require("fs"), [id, dur, v] = process.argv.slice(1);
const f = "lib/helpVideoFiles.json", all = JSON.parse(fs.readFileSync(f, "utf8"));
all[id] = { src: `/help/${id}.mp4?v=${v}`, poster: `/help/${id}.jpg?v=${v}`, duration: Math.round(Number(dur)) };
fs.writeFileSync(f, JSON.stringify(all, null, 2) + "\n");
' "$id" "$duration" "$v"
echo "Added $id ($(printf %.0f "$duration")s): $out"
