#!/bin/sh
# The container's first process: writes the Hypit profile for this account, then runs the engine (scripts/up.js
# restarts it if it crashes). The Worker passes the settings and secrets in as environment variables.
set -eu
mkdir -p "$ENGINE_DATA_DIR"
cd /app/production/hypit
sed "s/ACCOUNT_ID/${CLOUDFLARE_ACCOUNT_ID:-missing}/" hypit.runtime.example.json > hypit.runtime.json
hypit runtime use hypit.runtime.json
cd /app/engine
exec node scripts/up.js
