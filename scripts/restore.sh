#!/usr/bin/env bash
# Khôi phục một bộ sao lưu của scripts/backup.sh (THAY dữ liệu hiện có). Dừng Lõi + Công việc trong lúc khôi phục.
#   scripts/restore.sh backups/forgeai-20270101-020000 --i-understand-this-replaces-data
set -euo pipefail
cd "$(dirname "$0")/.."

DIR="${1:?Cần thư mục bản sao lưu}"
[ "${2:-}" = "--i-understand-this-replaces-data" ] || { echo "Thêm --i-understand-this-replaces-data để xác nhận ghi đè dữ liệu."; exit 1; }
COMPOSE_FILE="${COMPOSE_FILE:-deploy/staging/docker-compose.yml}"
ENV_FILE="${ENV_FILE:-deploy/staging/.env}"
dc() { docker compose -f "$COMPOSE_FILE" ${ENV_FILE:+--env-file "$ENV_FILE"} "$@"; }

for f in core-mongo.archive.gz work-postgres.dump core-uploads.tar.gz MANIFEST; do [ -f "$DIR/$f" ] || { echo "Thiếu $DIR/$f"; exit 1; }; done
echo "• Kiểm tra checksum…"
( cd "$DIR" && grep -E '^[0-9a-f]{64} ' MANIFEST | shasum -a 256 -c - )

echo "• Dừng Lõi, Công việc, gateway…"
dc stop gateway core work
echo "• MongoDB…"
dc exec -T mongo mongorestore --drop --archive --gzip < "$DIR/core-mongo.archive.gz"
echo "• PostgreSQL…"
dc exec -T postgres pg_restore -U workhub -d workhub --clean --if-exists --no-owner < "$DIR/work-postgres.dump"
echo "• File tải lên…"
dc start core
dc exec -T core sh -c 'rm -rf /app/uploads/* && tar -C /app/uploads -xzf -' < "$DIR/core-uploads.tar.gz"
dc start work gateway
echo "Đã khôi phục từ $DIR. Kiểm tra /healthz và /api/health."
