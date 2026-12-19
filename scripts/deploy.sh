#!/usr/bin/env bash
# 本地一键部署到远程 Docker 服务器（内网或公网均可）。
#
# 用法：
#   ./scripts/deploy.sh 192.168.8.2 --wait --prune
#   ./scripts/deploy.sh user@example.com --domain blog.example.com --traefik --traefik-network traefik
#   ./scripts/deploy.sh 192.168.8.2 --rollback
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
HOST=""
REMOTE_DIR="~/dx-hub"
TAG=""
WAIT_CI=false
ROLLBACK=false
PRUNE=false
PASS_ARGS=()

usage() {
  cat <<'EOF'
用法: deploy.sh <ssh-host> [选项]

  --tag <sha|latest>     部署版本（默认当前 git 短 sha）
  --dir <远端目录>       远端安装目录（默认 ~/dx-hub）
  --wait                 部署前等待 GitHub Actions 构建该提交镜像成功
  --rollback             回滚到远端 .env 备份中的上一个镜像版本
  --prune                部署完成后清理远端悬空镜像
  --domain <域名>        透传给远端 install.sh（如 blog.example.com）
  --traefik              透传：启用 Traefik 反代
  --traefik-network <名> 透传：Traefik 外部网络
  --port <端口>          透传：宿主机端口
  --postgres-image <镜像> 透传：Postgres 镜像（如 daocloud 镜像源）
  -h, --help             显示帮助
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --tag) TAG="$2"; shift 2 ;;
    --dir) REMOTE_DIR="$2"; shift 2 ;;
    --wait) WAIT_CI=true; shift ;;
    --rollback) ROLLBACK=true; shift ;;
    --prune) PRUNE=true; shift ;;
    --domain|--url|--bind|--owner-email|--traefik-network|--traefik-entrypoint|--traefik-certresolver|--port|--postgres-image|--ref)
      PASS_ARGS+=("$1" "$2"); shift 2 ;;
    --traefik|--http|--non-interactive)
      PASS_ARGS+=("$1"); shift ;;
    --)
      shift
      PASS_ARGS+=("$@")
      break ;;
    -h|--help) usage; exit 0 ;;
    -*)
      echo "未知参数: $1" >&2; usage >&2; exit 2 ;;
    *)
      if [[ -n "$HOST" ]]; then echo "只能指定一个 ssh-host" >&2; exit 2; fi
      HOST="$1"; shift ;;
  esac
done

[[ -n "$HOST" ]] || { usage >&2; exit 2; }

if [[ -z "$TAG" ]]; then
  TAG="$(git -C "$ROOT" rev-parse --short=7 HEAD)"
  if [[ -n "$(git -C "$ROOT" status --porcelain)" ]]; then
    echo "警告：本地工作区有未提交改动，将按当前 HEAD（${TAG}）部署。" >&2
  fi
fi

ssh -o BatchMode=yes -o ConnectTimeout=10 "$HOST" 'docker compose version >/dev/null' || {
  echo "无法通过 SSH 连接 $HOST 或远端缺少 Docker Compose v2。" >&2
  exit 1
}

PREV_TAG="$(ssh -o BatchMode=yes "$HOST" "grep '^DXHUB_TAG=' $REMOTE_DIR/.env 2>/dev/null | tail -1 | cut -d= -f2-" || true)"

if [[ "$ROLLBACK" == "true" ]]; then
  [[ -n "$PREV_TAG" ]] || { echo "远端没有可回滚的历史版本。" >&2; exit 1; }
  echo "回滚 $HOST：当前 → ${PREV_TAG}"
  ssh -o BatchMode=yes "$HOST" "cd $REMOTE_DIR && cp .env .env.bak-rollback-\$(date +%Y%m%d%H%M%S) && sed -i 's/^DXHUB_TAG=.*/DXHUB_TAG=${PREV_TAG}/' .env && docker compose pull && docker compose up -d"
  echo "已回滚到 ${PREV_TAG}。"
  exit 0
fi

if [[ "$WAIT_CI" == "true" ]]; then
  PY="$(command -v python3 || command -v python)"
  REPO_SLUG="$(git -C "$ROOT" config --get remote.origin.url | sed -E 's#.*github\.com[:/]([^/]+/[^/.]+)(\.git)?$#\1#')"
  echo "等待 GitHub Actions 为 ${TAG} 构建镜像（${REPO_SLUG}）..."
  for i in $(seq 1 60); do
    status_line="$(curl -fsS --max-time 20 "https://api.github.com/repos/${REPO_SLUG}/actions/workflows/images.yml/runs?per_page=5" 2>/dev/null | "$PY" -c "
import sys, json
try: d = json.load(sys.stdin)
except Exception: raise SystemExit(0)
for r in d.get('workflow_runs', []):
    if r.get('head_sha', '').startswith('$TAG'):
        print(r.get('status'), r.get('conclusion') or '')
        break
" 2>/dev/null || true)"
    case "$status_line" in
      "completed success") echo "镜像构建成功。"; break ;;
      "completed "*) echo "镜像构建失败：$status_line" >&2; exit 1 ;;
      *)
        if (( i % 2 == 0 )); then echo "  ... 构建中（已等待 $((i * 15))s）"; fi
        sleep 15 ;;
    esac
  done
fi

echo "[1/3] 同步 compose.yml 与 install.sh 到 ${HOST}:${REMOTE_DIR}..."
ssh -o BatchMode=yes "$HOST" "mkdir -p $REMOTE_DIR/scripts"
scp -q "$ROOT/compose.yml" "$HOST:$REMOTE_DIR/compose.yml"
scp -q "$ROOT/scripts/install.sh" "$HOST:$REMOTE_DIR/scripts/install.sh"

echo "[2/3] 部署 ${TAG} 到 $HOST（当前版本：${PREV_TAG:-未安装}）..."
ssh -o BatchMode=yes "$HOST" "bash $REMOTE_DIR/scripts/install.sh --non-interactive --tag '$TAG' ${PASS_ARGS[*]:-}"

if [[ "$PRUNE" == "true" ]]; then
  ssh -o BatchMode=yes "$HOST" 'docker image prune -f >/dev/null && echo "已清理悬空镜像。"'
fi

echo "[3/3] 部署完成：$HOST 当前运行 ${TAG}。"
[[ -n "$PREV_TAG" && "$PREV_TAG" != "$TAG" ]] && echo "如需回滚：./scripts/deploy.sh $HOST --rollback"
exit 0
