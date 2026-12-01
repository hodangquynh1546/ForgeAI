#!/usr/bin/env bash
# Diễn tập gộp dữ liệu trên BẢN SAO (sprint 5): sao chép hai CSDL thật sang CSDL *_copy, dựng một module Công việc trỏ
# vào bản sao (cổng 8099), chạy gộp + đối soát, KHÔNG chạm dữ liệu thật. Cần mongodump/mongorestore, pg_dump/pg_restore,
# Java 21 và jar WorkHub đã build (WorkHub/backend/target/*.jar).
#
#   MONGO_URI=mongodb://host:27017/smartspec?replicaSet=rs0 \
#   PG_URL=postgres://workhub:***@host:5433/workhub \
#   BRIDGE_DB=../../ForgeBridge/data/bridge.db \
#   ./scripts/migrate/rehearse.sh
#
# Kết quả: migrate-rehearsal/<thời điểm>/ (report.md trước khi gộp, apply-journal.jsonl, reconcile-after.json).
set -euo pipefail
cd "$(dirname "$0")/../.."

: "${MONGO_URI:?đặt MONGO_URI (CSDL Lõi thật, chỉ đọc)}"
: "${PG_URL:?đặt PG_URL (CSDL Công việc thật, chỉ đọc)}"
STAMP=$(date +%Y%m%d-%H%M%S)
OUT="migrate-rehearsal/$STAMP"
WORK_PORT="${WORK_PORT:-8099}"
KEY="rehearsal-$(openssl rand -hex 16)"
mkdir -p "$OUT"

# 1. bản sao Mongo: <db>_copy trên cùng máy chủ
SRC_DB=$(node -e 'console.log(new URL(process.argv[1]).pathname.slice(1) || "test")' "$MONGO_URI")
COPY_URI=$(node -e 'const u=new URL(process.argv[1]); u.pathname="/"+process.argv[2]; console.log(u.toString())' "$MONGO_URI" "${SRC_DB}_copy")
echo "→ sao chép Mongo $SRC_DB → ${SRC_DB}_copy"
mongodump --uri "$MONGO_URI" --archive --quiet | mongorestore --uri "$COPY_URI" --archive --drop --quiet \
  --nsFrom "${SRC_DB}.*" --nsTo "${SRC_DB}_copy.*"

# 2. bản sao PostgreSQL: <db>_copy
PG_COPY=$(node -e 'const u=new URL(process.argv[1]); u.pathname=u.pathname+"_copy"; console.log(u.toString())' "$PG_URL")
PG_ADMIN=$(node -e 'const u=new URL(process.argv[1]); u.pathname="/postgres"; console.log(u.toString())' "$PG_URL")
COPY_NAME=$(node -e 'console.log(new URL(process.argv[1]).pathname.slice(1))' "$PG_COPY")
echo "→ sao chép PostgreSQL → $COPY_NAME"
psql "$PG_ADMIN" -qc "DROP DATABASE IF EXISTS \"$COPY_NAME\"" -c "CREATE DATABASE \"$COPY_NAME\""
pg_dump --format=custom "$PG_URL" | pg_restore --no-owner -d "$PG_COPY"

# 3. module Công việc trên bản sao (migration V26+ chạy ở đây, không ở CSDL thật)
JAR=$(ls ../../WorkHub/backend/target/*.jar | grep -v plain | head -1)
JDBC=$(node -e 'const u=new URL(process.argv[1]); console.log(`jdbc:postgresql://${u.host}${u.pathname}`)' "$PG_COPY")
PGUSER=$(node -e 'console.log(decodeURIComponent(new URL(process.argv[1]).username))' "$PG_URL")
PGPASS=$(node -e 'console.log(decodeURIComponent(new URL(process.argv[1]).password))' "$PG_URL")
SPRING_PROFILES_ACTIVE=postgres SERVER_PORT="$WORK_PORT" DB_URL="$JDBC" DB_USERNAME="$PGUSER" DB_PASSWORD="$PGPASS" \
  INTEGRATION_WEBHOOK_SECRET="$KEY" JWT_SECRET="rehearsal-only-secret-$(openssl rand -hex 16)" \
  java -jar "$JAR" >"$OUT/work.log" 2>&1 &
WORK_PID=$!
trap 'kill $WORK_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do curl -fsS "http://localhost:$WORK_PORT/actuator/health" >/dev/null 2>&1 && break; sleep 2; done

# 4. kế hoạch + gộp + đối soát trên bản sao
WORK_API_URL="http://localhost:$WORK_PORT" INTEGRATION_KEY="$KEY" \
npx ts-node --transpile-only scripts/migrate/run.ts --mongo "$COPY_URI" --pg "$PG_COPY" ${BRIDGE_DB:+--bridge-db "$BRIDGE_DB"} \
  --out "$OUT" --reconcile --apply --i-have-a-backup ${ACCEPT_CONFLICTS:+--accept-conflicts} || STATUS=$?

echo "Kết quả: $OUT (mã ${STATUS:-0}; 0 = khớp, 2 = còn xung đột, 3 = còn lệch sau khi gộp)"
exit "${STATUS:-0}"
