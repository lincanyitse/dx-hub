#!/usr/bin/env bash
# dx-hub 一键安装 / 升级脚本（无需克隆源码，直接拉取 GHCR 镜像）。
#
# 远程执行：
#   curl -fsSL https://raw.githubusercontent.com/lincanyitse/dx-hub/prod/scripts/install.sh | bash -s -- --domain blog.example.com
# 本地执行：
#   bash scripts/install.sh --tag latest --port 8080
set -euo pipefail

REPO="${DXHUB_REPO:-lincanyitse/dx-hub}"
REF="${DXHUB_REF:-prod}"
INSTALL_DIR="${DXHUB_HOME:-$HOME/dx-hub}"
IMAGE_PREFIX="${DXHUB_IMAGE_PREFIX:-ghcr.io/lincanyitse/dx-hub}"
PREFIX_SET=false
[[ -n "${DXHUB_IMAGE_PREFIX+x}" ]] && PREFIX_SET=true
TAG="${DXHUB_TAG:-latest}"
DOMAIN=""
SITE_URL_ARG=""
URL_SET=false
SCHEME="https"
WEB_PORT=""
PORT_SET=false
WEB_BIND=""
BIND_SET=false
POSTGRES_IMAGE_ARG=""
OWNER_EMAIL_ARG=""
TRAEFIK=false
TRAEFIK_NETWORK=""
TRAEFIK_ENTRYPOINT="websecure"
TRAEFIK_CERTRESOLVER=""
NON_INTERACTIVE=false
NO_START=false

usage() {
  cat <<'EOF'
用法: install.sh [选项]

  --tag <sha|latest>              镜像版本（默认 latest）
  --image-prefix <前缀>           镜像仓库前缀（默认 ghcr.io/lincanyitse/dx-hub）
  --domain <域名>                 站点域名，如 blog.example.com（配合 https 作为 SITE_URL）
  --url <完整地址>                直接指定 SITE_URL（如 http://192.168.1.10:8080）
  --http                          使用 http 而非 https（需配合 --domain）
  --port <端口>                   宿主机映射端口（默认 8080）
  --bind <IP>                     宿主机绑定地址（默认 0.0.0.0；本机反代可填 127.0.0.1）
  --owner-email <邮箱>            站长邮箱（询盘通知）
  --postgres-image <镜像>         Postgres 镜像（默认 postgres:16-alpine）
  --traefik                       生成 Traefik 反代配置（需配合 --domain）
  --traefik-network <网络名>      Traefik 所在的外部 Docker 网络
  --traefik-entrypoint <名称>     Traefik HTTPS 入口（默认 websecure）
  --traefik-certresolver <名称>   Traefik 证书解析器（如 letsencrypt）
  --ref <分支|sha>                下载 compose.yml 的分支或提交（默认 prod）
  --non-interactive               不交互提问，直接使用参数/默认值
  --no-start                      只生成配置，不拉取和启动容器
  -h, --help                      显示帮助
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --tag) TAG="$2"; shift 2 ;;
    --image-prefix) IMAGE_PREFIX="$2"; PREFIX_SET=true; shift 2 ;;
    --domain) DOMAIN="$2"; URL_SET=true; shift 2 ;;
    --url) SITE_URL_ARG="$2"; URL_SET=true; shift 2 ;;
    --http) SCHEME="http"; URL_SET=true; shift ;;
    --port) WEB_PORT="$2"; PORT_SET=true; shift 2 ;;
    --bind) WEB_BIND="$2"; BIND_SET=true; shift 2 ;;
    --owner-email) OWNER_EMAIL_ARG="$2"; shift 2 ;;
    --postgres-image) POSTGRES_IMAGE_ARG="$2"; shift 2 ;;
    --traefik) TRAEFIK=true; shift ;;
    --traefik-network) TRAEFIK_NETWORK="$2"; shift 2 ;;
    --traefik-entrypoint) TRAEFIK_ENTRYPOINT="$2"; shift 2 ;;
    --traefik-certresolver) TRAEFIK_CERTRESOLVER="$2"; shift 2 ;;
    --ref) REF="$2"; shift 2 ;;
    --non-interactive) NON_INTERACTIVE=true; shift ;;
    --no-start) NO_START=true; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "未知参数: $1" >&2; usage >&2; exit 2 ;;
  esac
done

if [[ -t 0 && "$NON_INTERACTIVE" == "false" && ! -f "$INSTALL_DIR/.env" ]]; then
  if [[ -z "$DOMAIN" && -z "$SITE_URL_ARG" ]]; then
    read -r -p "站点域名（留空则稍后手动配置 SITE_URL）: " DOMAIN || true
    [[ -n "$DOMAIN" ]] && URL_SET=true
  fi
  if [[ -z "$WEB_PORT" ]]; then
    read -r -p "宿主机端口 [8080]: " input_port || true
    WEB_PORT="${input_port:-8080}"
    PORT_SET=true
  fi
  if [[ -z "$OWNER_EMAIL_ARG" ]]; then
    read -r -p "站长邮箱（可选）: " OWNER_EMAIL_ARG || true
  fi
fi

WEB_PORT="${WEB_PORT:-8080}"
WEB_BIND="${WEB_BIND:-0.0.0.0}"

if [[ "$TRAEFIK" == "true" && -z "$DOMAIN" ]]; then
  echo "使用 --traefik 时必须通过 --domain 指定域名" >&2
  exit 2
fi
if [[ -n "$SITE_URL_ARG" ]]; then
  SITE_URL="$SITE_URL_ARG"
elif [[ -n "$DOMAIN" ]]; then
  SITE_URL="${SCHEME}://${DOMAIN}"
else
  SITE_URL="http://localhost:${WEB_PORT}"
fi

mkdir -p "$INSTALL_DIR/scripts"

SCRIPT_SELF="${BASH_SOURCE[0]:-}"
LOCAL_ROOT=""
if [[ -n "$SCRIPT_SELF" && -f "$SCRIPT_SELF" ]]; then
  LOCAL_ROOT="$(cd "$(dirname "$SCRIPT_SELF")/.." && pwd)"
fi
INSTALL_DIR="$(cd "$INSTALL_DIR" && pwd)"
cd "$INSTALL_DIR"

if [[ -n "$LOCAL_ROOT" ]]; then
  if [[ "$LOCAL_ROOT" != "$INSTALL_DIR" ]]; then
    cp "$LOCAL_ROOT/compose.yml" "$INSTALL_DIR/compose.yml"
    cp "$LOCAL_ROOT/scripts/install.sh" "$INSTALL_DIR/scripts/install.sh"
  fi
else
  RAW_BASE="https://raw.githubusercontent.com/${REPO}/${REF}"
  CURL_OPTS=(--connect-timeout 10 --max-time 60 --retry 3 --retry-delay 2)
  echo "下载 compose.yml（${RAW_BASE}）..."
  curl -fsSL "${CURL_OPTS[@]}" "$RAW_BASE/compose.yml" -o compose.yml
  curl -fsSL "${CURL_OPTS[@]}" "$RAW_BASE/scripts/install.sh" -o scripts/install.sh
  chmod +x scripts/install.sh
fi

rand_hex() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  else
    od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
  fi
}

# 仅更新指定键，不打印任何密钥值。
set_env() {
  local key="$1" value="$2" file=".env"
  if grep -q "^${key}=" "$file" 2>/dev/null; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$file"
  else
    printf '%s=%s\n' "$key" "$value" >> "$file"
  fi
}

if [[ ! -f .env ]]; then
  ENV_EXISTS=false
  cat > .env <<EOF
JWT_SECRET=$(rand_hex)
POSTGRES_USER=dxhub
POSTGRES_PASSWORD=$(rand_hex)
POSTGRES_DB=dxhub
BUILDER_TOKEN=$(rand_hex)
EOF
  chmod 600 .env
  echo "已生成新的 .env 与随机密钥。"
else
  ENV_EXISTS=true
  cp .env ".env.bak-$(date +%Y%m%d%H%M%S)"
fi

get_env() {
  grep "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- || true
}

[[ "$ENV_EXISTS" == "false" || "$PREFIX_SET" == "true" ]] && set_env DXHUB_IMAGE_PREFIX "$IMAGE_PREFIX"
set_env DXHUB_TAG "$TAG"
if [[ "$ENV_EXISTS" == "false" || "$URL_SET" == "true" ]]; then
  set_env SITE_URL "$SITE_URL"
fi
if [[ "$ENV_EXISTS" == "false" || "$PORT_SET" == "true" ]]; then
  set_env WEB_PORT "$WEB_PORT"
fi
if [[ "$ENV_EXISTS" == "false" || "$BIND_SET" == "true" ]]; then
  set_env WEB_BIND "$WEB_BIND"
fi
[[ -n "$POSTGRES_IMAGE_ARG" ]] && set_env POSTGRES_IMAGE "$POSTGRES_IMAGE_ARG"
[[ -n "$OWNER_EMAIL_ARG" ]] && set_env OWNER_EMAIL "$OWNER_EMAIL_ARG"

# 未显式指定时沿用 .env 中的实际值（用于健康检查与输出）。
WEB_PORT="$(get_env WEB_PORT)"
SITE_URL="$(get_env SITE_URL)"

if [[ "$TRAEFIK" == "true" ]]; then
  NETWORK="${TRAEFIK_NETWORK:-traefik}"
  cat > compose.override.yml <<EOF
services:
  frontend:
    ports: !override []
    networks:
      - default
      - ${NETWORK}
    labels:
      traefik.enable: "true"
      traefik.docker.network: "${NETWORK}"
      traefik.http.routers.dx-hub.rule: "Host(\`${DOMAIN}\`)"
      traefik.http.routers.dx-hub.entrypoints: "${TRAEFIK_ENTRYPOINT}"
      traefik.http.routers.dx-hub.tls: "true"
      traefik.http.services.dx-hub.loadbalancer.server.port: "80"
$([[ -n "$TRAEFIK_CERTRESOLVER" ]] && echo "      traefik.http.routers.dx-hub.tls.certresolver: \"${TRAEFIK_CERTRESOLVER}\"")
networks:
  ${NETWORK}:
    external: true
EOF
  echo "已生成 compose.override.yml（Traefik 路由 ${DOMAIN}）。"
fi

echo "配置目录：$INSTALL_DIR（版本 ${TAG}）"
if [[ "$NO_START" == "true" ]]; then
  echo "已按 --no-start 跳过启动，可执行：cd $INSTALL_DIR && docker compose up -d"
  exit 0
fi

command -v docker >/dev/null 2>&1 || { echo "未安装 Docker，请先安装 Docker 与 Docker Compose v2。" >&2; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "未检测到 Docker Compose v2（docker compose）。" >&2; exit 1; }

echo "[1/4] 拉取镜像（版本 ${TAG}）..."
PULLED=false
for attempt in 1 2 3; do
  [[ "$attempt" -gt 1 ]] && echo "  第 ${attempt}/3 次拉取（自动续传已下载分层）..."
  docker compose pull -q &
  PULL_PID=$!
  START_TS=$(date +%s)
  while kill -0 "$PULL_PID" 2>/dev/null; do
    sleep 15
    kill -0 "$PULL_PID" 2>/dev/null || break
    ELAPSED=$(( $(date +%s) - START_TS ))
    STATUSES=""
    for img in $(docker compose config --images 2>/dev/null); do
      short="${img##*/}"
      if docker image inspect "$img" >/dev/null 2>&1; then
        STATUSES="${STATUSES}${short}:就绪  "
      else
        STATUSES="${STATUSES}${short}:拉取中  "
      fi
    done
    echo "  ... 已等待 ${ELAPSED}s | ${STATUSES}"
  done
  if wait "$PULL_PID"; then
    PULLED=true
    break
  fi
  echo "  本次拉取未完成（可能是镜像源连接重置），5s 后重试..."
  sleep 5
done
if [[ "$PULLED" != "true" ]]; then
  echo "镜像拉取失败，请检查网络或镜像加速配置后重试。" >&2
  exit 1
fi

echo "[2/4] 启动 / 更新容器..."
docker compose up -d

echo "[3/4] 等待服务健康检查..."
service_healthy() {
  local cid state
  cid="$(docker compose ps -q "$1" 2>/dev/null)"
  [[ -n "$cid" ]] || return 1
  state="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null)"
  [[ "$state" == "healthy" ]]
}

for i in $(seq 1 30); do
  if service_healthy api && service_healthy frontend; then
    if [[ "$TRAEFIK" == "true" ]] || curl -fsS "http://127.0.0.1:${WEB_PORT}/api/health" >/dev/null 2>&1; then
      echo "[4/4] dx-hub 已启动（容器健康检查通过）："
      echo "  公开站：${SITE_URL}（全新部署默认未启用，可在后台「系统 → 公开站」开启）"
      echo "  管理后台：${SITE_URL%/}/admin/"
      if [[ "$TRAEFIK" == "true" ]]; then
        echo "  提示：若域名首次申请 HTTPS 证书，稍等数秒后即可通过 https:// 访问。"
      fi
      exit 0
    fi
  fi
  if (( i % 3 == 0 )); then
    echo "  ... 健康检查等待中（$((i * 3))s）"
  fi
  sleep 3
done

echo "服务尚未通过健康检查，请查看日志：cd $INSTALL_DIR && docker compose logs -f" >&2
exit 1
