#!/bin/bash
# Runs several reference segments through swap-segment.mjs with ONE temporary cloudflared quick tunnel (random https address, closed at the end), 3 calls at a time.
# Usage: swap-batch.sh "<file> <seconds> <out-name>" ...      (paid: every call is billed)
HERE="$(cd "$(dirname "$0")" && pwd)"; TMP="$(mktemp -d)"; mkdir -p "$HERE/logs"
JOBS=("$@")
for line in "${JOBS[@]}"; do read -r f s o <<< "$line"; cp "$HERE/ref-segments/$f" "$TMP/$f"; done
python3 -m http.server 8899 --bind 127.0.0.1 --directory "$TMP" >/dev/null 2>&1 & SRV=$!
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8899 >"$TMP/tunnel.log" 2>&1 & TUN=$!
trap 'kill $SRV $TUN 2>/dev/null; rm -rf "$TMP"' EXIT
for i in $(seq 1 40); do URL=$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$TMP/tunnel.log" | head -1); [ -n "$URL" ] && break; sleep 1; done
[ -z "$URL" ] && { echo "no tunnel url"; exit 4; }
f1=$(ls "$TMP" | grep mp4 | head -1); HOST=${URL#https://}
# the check asks Cloudflare's DNS (1.1.1.1) directly: this Mac may remember "address does not exist" for a fresh tunnel name
for i in $(seq 1 30); do
  IP=$(dig +short +time=3 +tries=1 @1.1.1.1 "$HOST" | grep -E '^[0-9.]+$' | head -1)
  [ -n "$IP" ] && CODE=$(curl -s -m 10 --resolve "$HOST:443:$IP" -o /dev/null -w "%{http_code} %{content_type}" "$URL/$f1") || CODE="000 no dns yet"
  case "$CODE" in 200*) break;; esac; sleep 3
done
echo "tunnel check: $CODE"
case "$CODE" in 200*) ;; *) echo "clip not reachable"; exit 5;; esac
export URL HERE DRY
run_one() { [ -n "$DRY" ] && { echo "DRY: file=$1 seconds=$2 out=$3"; return; }; REF_VIDEO_URL="$URL/$1" node "$HERE/swap-segment.mjs" "$1" "$2" "$3" bytedance/seedance-2.0-mini twins > "$HERE/logs/$3.log" 2>&1; echo "$3 finished with exit $? : $(tail -1 "$HERE/logs/$3.log")"; }
export -f run_one
printf '%s\n' "${JOBS[@]}" | xargs -P 3 -L 1 bash -c 'run_one $0 $1 $2'
echo "batch done"
