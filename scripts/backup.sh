#!/usr/bin/env bash
# Sao lưu toàn bộ ForgeAI chạy bằng deploy/staging/docker-compose.yml (hoặc COMPOSE_FILE):
#   - MongoDB của Lõi (mongodump --archive --gzip)
#   - PostgreSQL của module Công việc (pg_dump định dạng custom)
#   - file tải lên của Lõi (volume core-uploads)
#   scripts/backup.sh [thư-mục-ra]        mặc định ./backups; giữ BACKUP_KEEP bộ mới nhất (mặc định 14)
# Khôi phục: scripts/restore.sh <thư-mục-bản-sao-lưu> --i-understand-this-replaces-data
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE_FILE="${COMPOSE_FILE:-deploy/staging/docker-compose.yml}"
ENV_FILE="${ENV_FILE:-deploy/staging/.env}"
OUT_ROOT="${1:-backups}"
KEEP="${BACKUP_KEEP:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$OUT_ROOT/forgeai-$STAMP"
dc() { docker compose -f "$COMPOSE_FILE" ${ENV_FILE:+--env-file "$ENV_FILE"} "$@"; }

mkdir -p "$OUT.partial"
echo "• MongoDB (Lõi)…"
dc exec -T mongo mongodump --db forgeai --archive --gzip > "$OUT.partial/core-mongo.archive.gz"
echo "• PostgreSQL (Công việc)…"
dc exec -T postgres pg_dump -U workhub -d workhub --format=custom --compress=6 > "$OUT.partial/work-postgres.dump"
echo "• File tải lên của Lõi…"
dc exec -T core tar -C /app/uploads -czf - . > "$OUT.partial/core-uploads.tar.gz"
{
  echo "created_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "git_commit=$(git rev-parse HEAD 2>/dev/null || echo unknown)"
  ( cd "$OUT.partial" && shasum -a 256 core-mongo.archive.gz work-postgres.dump core-uploads.tar.gz )
} > "$OUT.partial/MANIFEST"
mv "$OUT.partial" "$OUT"
echo "Đã sao lưu: $OUT ($(du -sh "$OUT" | cut -f1))"

# Giữ $KEEP bộ mới nhất; chỉ đụng tới thư mục forgeai-* do chính script này tạo
ls -1dt "$OUT_ROOT"/forgeai-* 2>/dev/null | grep -v '\.partial$' | tail -n +"$((KEEP + 1))" | while read -r old; do
  case "$old" in "$OUT_ROOT"/forgeai-2*) rm -rf -- "$old"; echo "Xoá bản cũ: $old" ;; esac
done
