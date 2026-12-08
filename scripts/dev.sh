#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

if ! command -v docker >/dev/null 2>&1; then
  echo "需要 Docker 才能启动数据库。" >&2
  exit 1
fi

docker compose up -d db

status="starting"
for _ in $(seq 1 30); do
  container_id="$(docker compose ps -q db)"
  status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}starting{{end}}' "$container_id")"
  if [ "$status" = "healthy" ]; then
    break
  fi
  sleep 2
done

if [ "$status" != "healthy" ]; then
  echo "数据库没有在预期时间内就绪。" >&2
  exit 1
fi

(
  cd "$ROOT/main/services/api-fastapi"
  uv run alembic upgrade head
  exec uv run uvicorn app.main:app --reload --port 8000
) &
pid_api=$!

(
  cd "$ROOT/main/ui"
  exec pnpm --filter @dx-hub/web dev
) &
pid_web=$!

(
  cd "$ROOT/main/ui"
  exec pnpm --filter @dx-hub/admin dev
) &
pid_admin=$!

cleanup() {
  kill "$pid_api" "$pid_web" "$pid_admin" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

wait
