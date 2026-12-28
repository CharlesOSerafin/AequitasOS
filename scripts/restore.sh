#!/bin/bash
# Replaces everything in the database with a backup made by backup.sh.
set -euo pipefail

file="${1:-}"
if [ ! -f "$file" ]; then
  echo "Usage: make restore FILE=backups/<name>.dump"
  exit 1
fi

read -r -p "Replace the current database with $file? Type yes: " answer
[ "$answer" = "yes" ] || { echo "Nothing changed."; exit 1; }

# Unpack the whole backup first, so a damaged file stops here. Then swap the
# contents in one transaction: if any part fails, the database stays as it was.
docker exec -i aequitas-db sh -c '
  set -e
  sql=$(mktemp)
  trap "rm -f $sql" EXIT
  echo "DROP SCHEMA public CASCADE; CREATE SCHEMA public;" > "$sql"
  pg_restore -f - >> "$sql"
  psql -q -1 -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "$sql"
' < "$file" > /dev/null
echo "Restored $file. If it's from before an update, run make migrate next."
