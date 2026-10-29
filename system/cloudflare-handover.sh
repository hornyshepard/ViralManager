#!/bin/sh
# Copies everything the Cloudflare move needs off Dumitru's Mac, without stopping the app.
# Run it on that Mac from anywhere: sh system/cloudflare-handover.sh
# It writes two folders on the Desktop:
#   vetto-handover-<day>/  the data (database copy, files, Hypit, persona media): AirDrop, USB or a private Drive link
#   vetto-secrets-<day>/   the .env files: AirDrop in person or a password manager only; never Drive, mail or chat
# Nothing is deleted or changed in the repository.
set -eu

REPO=$(cd "$(dirname "$0")/.." && pwd)
DATA="$REPO/engine/data"
DAY=$(date +%Y-%m-%d)
OUT="$HOME/Desktop/vetto-handover-$DAY"
SECRETS="$HOME/Desktop/vetto-secrets-$DAY"

[ -f "$DATA/engine.db" ] || { echo "No database at $DATA/engine.db"; exit 1; }
mkdir -p "$OUT/engine-data" "$OUT/hypit" "$SECRETS"

# The database: .backup is safe while the app runs and includes engine.db-wal; a plain copy is not.
sqlite3 "$DATA/engine.db" ".backup '$OUT/engine-data/engine.db'"
CHECK=$(sqlite3 "$OUT/engine-data/engine.db" "PRAGMA integrity_check;")
[ "$CHECK" = "ok" ] || { echo "Integrity check failed: $CHECK"; exit 1; }

# The files beside it. backups/ stays behind: D1 Time Travel replaces it.
for item in uploads radar models knowledge winning-ads.json; do
  [ -e "$DATA/$item" ] && rsync -a "$DATA/$item" "$OUT/engine-data/"
done

# Hypit: the runtime profile, the brand assets, older build results and the engine's productions.
cd "$REPO/production/hypit"
for item in hypit.runtime.json assets .hypit/results productions/engine; do
  [ -e "$item" ] && rsync -aR "$item" "$OUT/hypit/"
done

# Git-ignored media the engine reads at run time (creative/, about 5 GB).
cd "$REPO"
rsync -a --prune-empty-dirs --include='*/' \
  --include='*.png' --include='*.jpg' --include='*.jpeg' --include='*.mp4' --include='*.mov' --include='*.m4a' \
  --exclude='*' creative/ "$OUT/creative-media/"

# Secrets, kept apart from the data.
[ -f engine/.env ] && cp engine/.env "$SECRETS/engine.env"
[ -f production/hypit/.env ] && cp production/hypit/.env "$SECRETS/hypit.env"
chmod -R go-rwx "$SECRETS"

echo
echo "Done. Sizes:"
du -sh "$OUT"/* "$OUT"
echo
echo "Database: $(sqlite3 "$OUT/engine-data/engine.db" "SELECT count(*) FROM sqlite_master WHERE type='table';") tables, integrity ok."
echo "Secrets in $SECRETS: send by AirDrop in person or a password manager, then delete the folder."
