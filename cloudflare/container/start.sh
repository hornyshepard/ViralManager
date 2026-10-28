#!/bin/sh
# The container's first process. The disk is wiped on every start, so it:
# 1. mounts the R2 bucket's files/ folder (tigrisfs) and links the engine's lasting folders into it;
# 2. restores the database from R2 (Litestream);
# 3. writes the Hypit profile for this account;
# 4. runs the engine (scripts/up.js restarts it if it crashes) under Litestream, which streams every change to R2.
# On SIGTERM (sleep, deploy) the engine stops, Litestream syncs the last changes, then the mount is closed.
# The Worker passes the settings and secrets in as environment variables (cloudflare/wrangler.jsonc).
set -eu
DATA="$ENGINE_DATA_DIR"
FILES=/mnt/files
HYPIT=/app/production/hypit
mkdir -p "$DATA"

if [ -z "${R2_BUCKET:-}" ]; then
  # Only for a local run without R2: nothing lasts.
  echo "vetto-start: no R2_BUCKET, the data is not kept" >&2
  cd "$HYPIT" && sed "s/ACCOUNT_ID/${CLOUDFLARE_ACCOUNT_ID:-missing}/" hypit.runtime.example.json > hypit.runtime.json
  hypit runtime use hypit.runtime.json
  cd /app/engine && exec node scripts/up.js
fi
: "${R2_ACCOUNT_ID:?}" "${R2_ACCESS_KEY_ID:?R2_ACCESS_KEY_ID is not set (wrangler secret put)}" "${R2_SECRET_ACCESS_KEY:?R2_SECRET_ACCESS_KEY is not set (wrangler secret put)}"

# R2_ENDPOINT is only set for a local test against another S3 server.
export R2_ENDPOINT="${R2_ENDPOINT:-https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com}"

# 1. Files. engine.db, swap-tmp (Replicate's short-lived clips), backups and the knowledge base clone stay on the
# local disk; everything the team makes or uploads lives in R2.
mkdir -p "$FILES"
AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
  tigrisfs --endpoint "$R2_ENDPOINT" --log-file stderr \
  "$R2_BUCKET:files" "$FILES"
for i in $(seq 60); do mountpoint -q "$FILES" && break; sleep 0.5; done
mountpoint -q "$FILES" || { echo "vetto-start: the R2 mount did not come up" >&2; exit 1; }

link() { # link LOCAL_PATH R2_PATH: the local path becomes a link into the mount
  mkdir -p "$(dirname "$1")" "$FILES/$2"
  rm -rf "$1" && ln -s "$FILES/$2" "$1"
}
for dir in uploads radar clean thumbs; do link "$DATA/$dir" "data/$dir"; done
link "$HYPIT/productions/engine" hypit/productions/engine
link "$HYPIT/.hypit/results" hypit/results
# A single file: the link points into the mount whether the file exists there yet or not.
mkdir -p "$FILES/data" && ln -sf "$FILES/data/winning-ads.json" "$DATA/winning-ads.json"

# 2. The database. A first start (empty bucket) begins with a new database, which the engine seeds.
litestream restore -if-db-not-exists -if-replica-exists "$DATA/engine.db"

# 3. Hypit.
cd "$HYPIT"
sed "s/ACCOUNT_ID/${CLOUDFLARE_ACCOUNT_ID:-missing}/" hypit.runtime.example.json > hypit.runtime.json
hypit runtime use hypit.runtime.json

# 4. The engine, under Litestream. A trap forwards SIGTERM, waits for Litestream's last sync, then closes the mount.
cd /app/engine
litestream replicate -exec "node scripts/up.js" &
pid=$!
stopping=0
trap 'stopping=1; kill -TERM "$pid" 2>/dev/null' TERM INT
code=0
wait "$pid" || code=$?
# wait returns early when the trap runs: wait again for Litestream to finish its sync.
while kill -0 "$pid" 2>/dev/null; do wait "$pid" || code=$?; done
sync
fusermount3 -u "$FILES" 2>/dev/null || umount "$FILES" 2>/dev/null || true
# A stop we were asked for is a clean exit; anything else (the engine gave up, Litestream failed) is not.
[ "$stopping" = 1 ] && exit 0
exit "$code"
