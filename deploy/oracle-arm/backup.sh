#!/usr/bin/env bash
# Aster AI — Automated Persistent Backup (PostgreSQL + Uploads Volume)
# Safe to run daily via cron on the Oracle ARM VM.
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/aster-ai}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/aster-ai}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date +%F_%H%M%S)"

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

cd "$APP_DIR"

echo "[Aster Backup] Dumping PostgreSQL database..."
docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U aster aster | gzip > "${BACKUP_DIR}/aster-db-${STAMP}.sql.gz"

echo "[Aster Backup] Archiving persistent uploads volume..."
VOLUME_NAME="$(docker compose -f docker-compose.prod.yml config --format json \
  | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("name","aster-ai") + "_aster_uploads")')"

docker run --rm \
  -v "${VOLUME_NAME}:/data:ro" \
  -v "${BACKUP_DIR}:/backup" \
  alpine:3.20 \
  tar czf "/backup/aster-uploads-${STAMP}.tar.gz" -C /data .

echo "[Aster Backup] Pruning backups older than ${RETENTION_DAYS} days..."
find "$BACKUP_DIR" -type f -name "aster-*.gz" -mtime "+${RETENTION_DAYS}" -delete

echo "[Aster Backup] Complete:"
ls -lh "${BACKUP_DIR}/aster-db-${STAMP}.sql.gz" "${BACKUP_DIR}/aster-uploads-${STAMP}.tar.gz"
