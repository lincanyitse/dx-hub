#!/usr/bin/env bash
# 一键启动本地开发环境：数据库、API、公开站、管理后台。
# 有 Docker 时用 compose 的 db；没有 Docker 时用嵌入式 PostgreSQL（数据在 var/pg/dev，Windows 也能跑）。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_DIR="$ROOT/main/services/api-fastapi"
UI_DIR="$ROOT/main/ui"
cd "$ROOT"

# 公开站的 loader 在服务端读取这个地址；开发模式和构建一样需要它。
export API_INTERNAL_URL="${API_INTERNAL_URL:-http://127.0.0.1:8000}"

pids=()
cleanup() {
  for pid in "${pids[@]:-}"; do
    [ -n "$pid" ] && kill "$pid" 2>/dev/null || true
  done
}
trap cleanup EXIT INT TERM

start_compose_db() {
  docker compose up -d db

  local status="starting" container_id
  for _ in $(seq 1 30); do
    container_id="$(docker compose ps -q db)"
    status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}starting{{end}}' "$container_id")"
    if [ "$status" = "healthy" ]; then
      return 0
    fi
    sleep 2
  done
  echo "数据库没有在预期时间内就绪。" >&2
  return 1
}

start_embedded_db() {
  local url_file="$ROOT/var/pg/dev/url.txt"
  # 端口每次启动都会变，先删掉旧的连接串，避免读到过期地址。
  rm -f "$url_file"
  (cd "$API_DIR" && exec uv run python -m tools.devdb >/dev/null) &
  pids+=("$!")

  for _ in $(seq 1 60); do
    [ -s "$url_file" ] && break
    sleep 1
  done
  if [ ! -s "$url_file" ]; then
    echo "嵌入式数据库没有在预期时间内就绪。" >&2
    return 1
  fi
  DATABASE_URL="$(cat "$url_file")"
  export DATABASE_URL
}

if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  start_compose_db
else
  echo "没有可用的 Docker，改用嵌入式 PostgreSQL（数据在 var/pg/dev）。"
  start_embedded_db
fi

(
  cd "$API_DIR"
  uv run alembic upgrade head
  # Windows 上保留 --reload：不带它时 uvicorn 的事件循环与 psycopg 异步不兼容。
  exec uv run uvicorn app.main:app --reload --port 8000
) &
pids+=("$!")

(cd "$UI_DIR" && exec pnpm --filter @dx-hub/web dev) &
pids+=("$!")

(cd "$UI_DIR" && exec pnpm --filter @dx-hub/admin dev) &
pids+=("$!")

echo "公开站 http://127.0.0.1:5173   后台 http://127.0.0.1:5174/admin/   API http://127.0.0.1:8000"
echo "首次运行请另开终端创建管理员和演示数据，见 README「快速开始」。"

wait
