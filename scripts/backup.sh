#!/bin/bash
# Saves a copy of the database to backups/. `make migrate` runs this first, so
# there is always a copy from just before the database's structure changes.
# The files hold your workouts, password hash, and Concept2 and Garmin
# keys, so only you can read them and Git ignores them.
set -euo pipefail
cd "$(dirname "$0")/.."

umask 077
mkdir -p backups
file="backups/aequitas-$(date +%Y-%m-%d-%H%M%S).dump"
trap 'rm -f "$file.part"' EXIT

docker exec aequitas-db sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$file.part"
# Reading the backup's table of contents catches a file that was cut short.
docker exec -i aequitas-db pg_restore --list < "$file.part" > /dev/null

mv "$file.part" "$file"
echo "Saved $file"
