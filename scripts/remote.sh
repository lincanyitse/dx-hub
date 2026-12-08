#!/usr/bin/env bash
# 把仓库同步到局域网 Docker 测试机并操作 compose。
# 用法：REMOTE_HOST=user@192.168.8.2 bash scripts/remote.sh sync|compose|up|down|site-build
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REMOTE_HOST="${REMOTE_HOST:?请设置 REMOTE_HOST，例如 user@192.168.8.2}"
REMOTE_DIR="${REMOTE_DIR:-~/dx-hub-test}"
PROJECT="dxhub-test"
SSH=(ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new "$REMOTE_HOST")

sync_tree() {
  "${SSH[@]}" "mkdir -p ${REMOTE_DIR}"
  git -C "$ROOT" ls-files -co --exclude-standard -z \
    | tar --null -C "$ROOT" -T - -czf - \
    | "${SSH[@]}" "tar -xzf - -C ${REMOTE_DIR}"
  "${SSH[@]}" "bash -s" <<EOF
set -euo pipefail
cd ${REMOTE_DIR}
if [ ! -f .env ]; then
  secret=\$(python3 -c 'import secrets; print(secrets.token_urlsafe(32))' 2>/dev/null || openssl rand -base64 32)
  dbpass=\$(python3 -c 'import secrets; print(secrets.token_urlsafe(18))' 2>/dev/null || openssl rand -base64 18)
  cat > .env <<ENV
POSTGRES_USER=dxhub
POSTGRES_PASSWORD=\${dbpass}
POSTGRES_DB=dxhub
POSTGRES_PORT=15432
DATABASE_URL=postgresql+psycopg://dxhub:\${dbpass}@db:5432/dxhub
APP_ENV=production
JWT_SECRET=\${secret}
ACCESS_TOKEN_TTL_MINUTES=15
REFRESH_TOKEN_TTL_DAYS=14
UPLOAD_DIR=/data/uploads
SITE_URL=http://192.168.8.2:8080
API_INTERNAL_URL=http://api:8000
LOG_LEVEL=INFO
GATEWAY_PORT=8080
CORS_ORIGINS=
ENV
  echo "已在远端生成 .env（密钥只留在远端）"
fi
EOF
}

compose_cmd() {
  "${SSH[@]}" "cd ${REMOTE_DIR} && docker compose -p ${PROJECT} --env-file .env $*"
}

case "${1:-}" in
  sync) sync_tree ;;
  compose) shift; compose_cmd "$@" ;;
  up) sync_tree; compose_cmd up -d --build ;;
  down) compose_cmd down -v --remove-orphans ;;
  site-build) compose_cmd --profile build run --rm site-builder ;;
  check)
    "${SSH[@]}" "docker --version && docker compose version && docker info >/dev/null && df -h / | tail -n 1"
    ;;
  *)
    echo "用法: REMOTE_HOST=user@host bash scripts/remote.sh sync|check|up|down|site-build|compose ..." >&2
    exit 2
    ;;
esac
