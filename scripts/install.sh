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
TAG="${DXHUB_TAG:-latest}"
DOMAIN=""
SITE_URL_ARG=""
SCHEME="https"
WEB_PORT=""
WEB_BIND=""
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
    --image-prefix) IMAGE_PREFIX="$2"; shift 2 ;;
    --domain) DOMAIN="$2"; shift 2 ;;
    --url) SITE_URL_ARG="$2"; shift 2 ;;
    --http) SCHEME="http"; shift ;;
    --port) WEB_PORT="$2"; shift 2 ;;
    --bind) WEB_BIND="$2"; shift 2 ;;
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

if [[ -t 0 && "$NON_INTERACTIVE" == "false" ]]; then
  if [[ -z "$DOMAIN" && -z "$SITE_URL_ARG" ]]; then
    read -r -p "站点域名（留空则稍后手动配置 SITE_URL）: " DOMAIN || true
  fi
  if [[ -z "$WEB_PORT" ]]; then
    read -r -p "宿主机端口 [8080]: " input_port || true
    WEB_PORT="${input_port:-8080}"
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
  echo "下载 compose.yml（${RAW_BASE}）..."
  curl -fsSL "$RAW_BASE/compose.yml" -o compose.yml
  curl -fsSL "$RAW_BASE/scripts/install.sh" -o scripts/install.sh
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
  cp .env ".env.bak-$(date +%Y%m%d%H%M%S)"
fi

set_env DXHUB_IMAGE_PREFIX "$IMAGE_PREFIX"
set_env DXHUB_TAG "$TAG"
set_env SITE_URL "$SITE_URL"
set_env WEB_PORT "$WEB_PORT"
set_env WEB_BIND "$WEB_BIND"
[[ -n "$POSTGRES_IMAGE_ARG" ]] && set_env POSTGRES_IMAGE "$POSTGRES_IMAGE_ARG"
[[ -n "$OWNER_EMAIL_ARG" ]] && set_env OWNER_EMAIL "$OWNER_EMAIL_ARG"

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

docker compose pull -q
docker compose up -d

echo "等待服务健康检查..."
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${WEB_PORT}/api/health" >/dev/null 2>&1; then
    echo "dx-hub 已启动："
    echo "  公开站：${SITE_URL}（全新部署默认未启用，可在后台「系统 → 公开站」开启）"
    echo "  管理后台：${SITE_URL%/}/admin/"
    exit 0
  fi
  sleep 3
done

echo "服务尚未通过健康检查，请查看日志：cd $INSTALL_DIR && docker compose logs -f" >&2
exit 1
