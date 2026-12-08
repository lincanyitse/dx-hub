#!/usr/bin/env bash
# 读取已发布内容并预渲染公开站。
# 构建失败时不会改动已发布的版本；构建并切换成功之后才清理旧版本，只保留最近 3 份。
#
# 切换 current 用软链接加 mv -T，在 Linux 上是原子的。Windows 的 Git Bash 里 ln -s 会退化成复制，
# 功能正常但不是原子切换，仅用于本地开发。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
API_INTERNAL_URL="${API_INTERNAL_URL:-http://127.0.0.1:8000}"
OUTPUT_ROOT="${OUTPUT_ROOT:-$ROOT/var/site}"
KEEP_RELEASES=3
STAMP="$(date -u +%Y%m%d%H%M%S)"
RELEASE="$OUTPUT_ROOT/releases/$STAMP"

if ! curl --fail --silent --retry 30 --retry-delay 1 --retry-connrefused "$API_INTERNAL_URL/api/v1/health" >/dev/null; then
  echo "API 不可用：$API_INTERNAL_URL" >&2
  exit 1
fi

# 先构建。失败时 set -e 会直接退出，下面的发布和清理都不会执行。
API_INTERNAL_URL="$API_INTERNAL_URL" pnpm --dir "$ROOT/main/ui" --filter @dx-hub/web build

mkdir -p "$RELEASE"
cp -a "$ROOT/main/ui/apps/web/build/client/." "$RELEASE/"

# 之前如果在不支持软链接的系统上跑过，current 会是一个普通目录，先挪开才能换成软链接。
if [ -e "$OUTPUT_ROOT/current" ] && [ ! -L "$OUTPUT_ROOT/current" ]; then
  rm -rf -- "$OUTPUT_ROOT/current"
fi
ln -sfn "$RELEASE" "$OUTPUT_ROOT/current-next"
mv -Tf "$OUTPUT_ROOT/current-next" "$OUTPUT_ROOT/current"

# 发布成功之后才清理旧版本。目录名是 UTC 时间戳，按字典序就是时间序。
mapfile -t stale < <(ls -1 "$OUTPUT_ROOT/releases" | grep -E '^[0-9]{14}$' | sort | head -n "-$KEEP_RELEASES")
for name in "${stale[@]}"; do
  rm -rf -- "$OUTPUT_ROOT/releases/$name"
done

echo "已发布 $RELEASE"
