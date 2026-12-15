#!/bin/sh
# One-command rebuild of the Kortexa intro film. Needs the Lemo-Opuscar library (core tier installed).
set -e
LIB=${LIB:-$HOME/lemo-opuscar}
HERE=$(cd "$(dirname "$0")" && pwd)
export LIB
[ -f "$LIB/core/render/video.mjs" ] || { echo "set LIB to the library folder"; exit 1; }
cd "$LIB"
node core/render/events.mjs "$HERE"
node core/render/readcheck.mjs "$HERE"
"$LIB/.venv/bin/python" "$HERE/mix.py"
node core/render/video.mjs "$HERE" --fps 24 --workers 4 --out "$HERE/out/video.mp4"
sh core/render/mux.sh "$HERE/out/video.mp4" "$HERE/out/mix.wav" "$HERE/kortexa-intro.mp4" 24 0
ffmpeg -y -loglevel error -ss 53 -i "$HERE/kortexa-intro.mp4" -frames:v 1 -q:v 3 "$HERE/poster.jpg"
