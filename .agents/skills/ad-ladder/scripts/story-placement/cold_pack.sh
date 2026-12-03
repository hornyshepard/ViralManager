#!/bin/sh
# The cold viewer test pack of a cut: one frame a second on sheets of 12 (6x2) + the transcript of the sound.
#   bash scripts/story-placement/cold_pack.sh VIDEO.mp4 OUT_DIR
# Needs ffmpeg; the transcript uses whisper-cli with a ggml model (WHISPER_MODEL, default: the engine's ggml-small).
set -e
V="$1"; OUT="$2"
[ -f "$V" ] && [ -n "$OUT" ] || { echo "usage: cold_pack.sh VIDEO.mp4 OUT_DIR"; exit 1; }
MODEL="${WHISPER_MODEL:-/Users/dumitrubabara/Downloads/ViralManager/engine/data/models/ggml-small.bin}"
mkdir -p "$OUT/frames"
ffmpeg -loglevel error -y -i "$V" -vf "fps=1,scale=360:-2" "$OUT/frames/f_%02d.jpg"
ffmpeg -loglevel error -y -i "$OUT/frames/f_%02d.jpg" -vf "tile=6x2" "$OUT/sheet_%d.jpg"
ffmpeg -loglevel error -y -i "$V" -ac 1 -ar 16000 "$OUT/audio.wav"
whisper-cli -m "$MODEL" -f "$OUT/audio.wav" -l en -np 2>/dev/null > "$OUT/audio.txt" || echo "(no transcript)" > "$OUT/audio.txt"
rm -f "$OUT/audio.wav"
ls "$OUT"/sheet_*.jpg "$OUT/audio.txt"
