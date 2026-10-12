#!/bin/bash
# Serves ONE file through a temporary cloudflared quick tunnel (random https address, closed at the end) and runs matte_video.py on it.
# Usage: matte_via_tunnel.sh IN.mp4 OUT.mov
HERE="$(cd "$(dirname "$0")" && pwd)"; TMP="$(mktemp -d)"; cp "$1" "$TMP/in.mp4"
python3 -m http.server 8899 --bind 127.0.0.1 --directory "$TMP" >/dev/null 2>&1 & SRV=$!
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8899 >"$TMP/tunnel.log" 2>&1 & TUN=$!
trap 'kill $SRV $TUN 2>/dev/null; rm -rf "$TMP"' EXIT
for i in $(seq 1 40); do URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$TMP/tunnel.log" | head -1); [ -n "$URL" ] && break; sleep 1; done
[ -z "$URL" ] && { echo "no tunnel url"; exit 4; }
HOST=${URL#https://}
for i in $(seq 1 30); do
  IP=$(dig +short +time=3 +tries=1 @1.1.1.1 "$HOST" | grep -E '^[0-9.]+$' | head -1)
  [ -n "$IP" ] && CODE=$(curl -s -m 10 --resolve "$HOST:443:$IP" -o /dev/null -w "%{http_code} %{content_type}" "$URL/in.mp4") || CODE="000 no dns yet"
  case "$CODE" in 200*) break;; esac; sleep 3
done
echo "tunnel check: $CODE"; case "$CODE" in 200*) ;; *) echo "clip not reachable"; exit 5;; esac
python3 "$HERE/matte_video.py" "$1" "$2" --url "$URL/in.mp4"; echo "exit $?"
