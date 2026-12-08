# syntax=docker/dockerfile:1

ARG NODE_VERSION=26

# builder：装好依赖、带上源码，但镜像构建时不构建公开站。
# 公开站在构建时要读取运行中的 API，所以由 compose 的 site-builder 服务在运行时执行。
FROM node:${NODE_VERSION}-bookworm-slim AS builder

RUN npm install -g pnpm@12.26.0
WORKDIR /src

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml .npmrc ./
COPY apps/web/package.json apps/web/package.json
COPY apps/admin/package.json apps/admin/package.json
COPY packages/api-client/package.json packages/api-client/package.json
COPY packages/ui-kit/package.json packages/ui-kit/package.json
COPY packages/config/package.json packages/config/package.json
COPY packages/markdown/package.json packages/markdown/package.json
RUN --mount=type=cache,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

COPY . .

# serve：只提供静态文件，内容来自 dxhub-site 卷里 current 指向的版本。
# 第一次执行 site-builder 之前这个目录是空的，访问会得到 404。
FROM nginx:1.27-alpine AS serve
RUN cat > /etc/nginx/conf.d/default.conf <<'EOF'
server {
    listen 80;
    server_name _;
    root /srv/site/current;
    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;

    # 带哈希的资源可以长期缓存。
    location /assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
        try_files $uri =404;
    }

    # HTML 和 .data 每次都要向服务器确认，重建之后访客马上能看到新页面。
    location / {
        add_header Cache-Control "no-cache";
        try_files $uri $uri/index.html $uri.html =404;
    }

    # 真实的 404 状态码，避免软 404。
    error_page 404 /404/index.html;
}
EOF
EXPOSE 80
