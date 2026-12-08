# syntax=docker/dockerfile:1

ARG NODE_VERSION=26
FROM node:${NODE_VERSION}-bookworm-slim AS build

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
RUN pnpm --filter @dx-hub/admin build

FROM nginx:1.27-alpine
COPY --from=build /src/apps/admin/dist /usr/share/nginx/html/admin
RUN cat > /etc/nginx/conf.d/default.conf <<'EOF'
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;
    # 带哈希的资源可以长期缓存；入口 HTML 每次都向服务器确认，发布新版后立刻生效。
    location /admin/assets/ {
        add_header Cache-Control "public, max-age=31536000, immutable";
        try_files $uri =404;
    }

    location /admin/ {
        add_header Cache-Control "no-cache";
        try_files $uri $uri/ /admin/index.html;
    }
}
EOF
EXPOSE 80
