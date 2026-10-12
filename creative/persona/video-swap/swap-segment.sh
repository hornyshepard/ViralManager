#!/bin/bash
# Serves one reference segment through a temporary cloudflared quick tunnel (random https address, closed at the end), then runs swap-segment.mjs.
# Usage: swap-segment.sh <segment-file-name> <seconds> <out-name> [model] [variant]
HERE="$(cd "$(dirname "$0")" && pwd)"; TMP="$(mktemp -d)"
cp "$HERE/ref-segments/$1" "$TMP/seg.mp4"
python3 -m http.server 8899 --bind 127.0.0.1 --directory "$TMP" >/dev/null 2>&1 & SRV=$!
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8899 >"$TMP/tunnel.log" 2>&1 & TUN=$!
trap 'kill $SRV $TUN 2>/dev/null; rm -rf "$TMP"' EXIT
for i in $(seq 1 40); do URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$TMP/tunnel.log" | head -1); [ -n "$URL" ] && break; sleep 1; done
[ -z "$URL" ] && { echo "no tunnel url"; exit 4; }
sleep 3
CODE=$(curl -s -m 15 -o /dev/null -w "%{http_code} %{content_type} %{size_download}" "$URL/seg.mp4"); echo "tunnel check: $CODE"
case "$CODE" in 200*) ;; *) echo "clip not reachable"; exit 5;; esac
REF_VIDEO_URL="$URL/seg.mp4" node "$HERE/swap-segment.mjs" "$@"
echo "exit $?"
