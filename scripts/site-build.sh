#!/usr/bin/env bash
# 读取已发布内容并预渲染公开站。构建失败时不改动已发布版本。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_INTERNAL_URL="${API_INTERNAL_URL:-http://127.0.0.1:8000}"
OUTPUT_ROOT="${OUTPUT_ROOT:-$ROOT/var/site}"
STAMP="$(date -u +%Y%m%d%H%M%S)"
RELEASE="$OUTPUT_ROOT/releases/$STAMP"

if ! curl --fail --silent --retry 30 --retry-delay 1 --retry-connrefused "$API_INTERNAL_URL/api/v1/health" >/dev/null; then
  echo "API 不可用：$API_INTERNAL_URL" >&2
  exit 1
fi

mkdir -p "$RELEASE"
API_INTERNAL_URL="$API_INTERNAL_URL" VITE_API_INTERNAL_URL="$API_INTERNAL_URL" pnpm --dir "$ROOT/main/ui" --filter @dx-hub/web build
cp -a "$ROOT/main/ui/apps/web/build/client/." "$RELEASE/"
mkdir -p "$OUTPUT_ROOT"
ln -sfn "$RELEASE" "$OUTPUT_ROOT/current-next"
mv -Tf "$OUTPUT_ROOT/current-next" "$OUTPUT_ROOT/current"

python3 - <<PY
from pathlib import Path
root = Path(${OUTPUT_ROOT@Q}) / "releases"
releases = sorted(path for path in root.iterdir() if path.is_dir())
for old in releases[:-3]:
    import shutil
    shutil.rmtree(old)
PY
echo "已发布 $RELEASE"
