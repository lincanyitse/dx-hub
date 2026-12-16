#!/usr/bin/env bash
# 在 API 运行后构建公开站（SSG 需要构建期取数），并把产物放进 web 容器的挂载卷。
set -euo pipefail

SITE_URL="${PUBLIC_SITE_URL:-http://localhost:8080}"
API_BASE="${PUBLIC_API_BASE_URL:-http://127.0.0.1:8000}"
OUT="${1:-var/site}"

cd "$(dirname "$0")/../main/ui"
PUBLIC_API_MODE=http PUBLIC_API_BASE_URL="" PUBLIC_API_SSR_BASE_URL="$API_BASE" PUBLIC_SITE_URL="$SITE_URL" \
  pnpm --filter @dx-hub/public build

rm -rf "$OUT" && mkdir -p "$OUT"
cp -r apps/public/dist/. "$OUT/"
echo "公开站已构建到 $OUT"
echo "容器部署时复制进卷：docker compose cp $OUT/. frontend:/srv/site/"
