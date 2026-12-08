#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

check=0
if [ "${1:-}" = "--check" ]; then
  check=1
elif [ $# -gt 0 ]; then
  echo "用法: scripts/gen-api-client.sh [--check]" >&2
  exit 2
fi

pnpm --dir main/ui --filter @dx-hub/api-client generate

target="main/ui/packages/api-client/src/schema.d.ts"
if [ "$check" -eq 1 ]; then
  if [ -n "$(git ls-files --others --exclude-standard -- "$target")" ]; then
    echo "$target 还没有纳入 git，无法确认生成结果是否与已提交版本一致。" >&2
    exit 1
  fi
  git diff --exit-code -- "$target"
fi
