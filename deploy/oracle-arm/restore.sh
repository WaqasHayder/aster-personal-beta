#!/usr/bin/env bash
# Aster AI — Restore PostgreSQL Database and/or Uploads Backup
# Usage:
#   ./deploy/oracle-arm/restore.sh /var/backups/aster-ai/aster-db-YYYY-MM-DD_HHMMSS.sql.gz [/var/backups/aster-ai/aster-uploads-YYYY-MM-DD_HHMMSS.tar.gz]
set -euo pipefail

DB_DUMP="${1:-}"
UPLOADS_ARCHIVE="${2:-}"
APP_DIR="${APP_DIR:-/opt/aster-ai}"

if [[ -z "$DB_DUMP" || ! -f "$DB_DUMP" ]]; then
  echo "Usage: $0 <path-to-aster-db-*.sql.gz> [path-to-aster-uploads-*.tar.gz]"
  exit 1
fi

cd "$APP_DIR"

echo "[Aster Restore] Stopping app container to prevent writes during restore..."
docker compose -f docker-compose.prod.yml stop app

echo "[Aster Restore] Restoring PostgreSQL from ${DB_DUMP}..."
docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U aster -d aster -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
gunzip -c "$DB_DUMP" | docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U aster -d aster

if [[ -n "$UPLOADS_ARCHIVE" && -f "$UPLOADS_ARCHIVE" ]]; then
  echo "[Aster Restore] Restoring persistent uploads from ${UPLOADS_ARCHIVE}..."
  VOLUME_NAME="$(docker compose -f docker-compose.prod.yml config --format json \
    | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("name","aster-ai") + "_aster_uploads")')"
  docker run --rm \
    -v "${VOLUME_NAME}:/data" \
    -v "$(dirname "$UPLOADS_ARCHIVE"):/backup:ro" \
    alpine:3.20 \
    sh -c "rm -rf /data/* && tar xzf \"/backup/$(basename "$UPLOADS_ARCHIVE")\" -C /data"
fi

echo "[Aster Restore] Starting app container..."
docker compose -f docker-compose.prod.yml start app

sleep 5
curl -fsS http://127.0.0.1:3000/api/health
echo ""
echo "[Aster Restore] Restore verified."
