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
RUN pnpm --filter @dx-hub/web build

FROM nginx:1.27-alpine
COPY --from=build /src/apps/web/build/client /usr/share/nginx/html
RUN cat > /etc/nginx/conf.d/default.conf <<'EOF'
server {
    listen 80;
    server_name _;
    root /usr/share/nginx/html;
    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;
    location / {
        try_files $uri $uri/index.html $uri.html =404;
    }
    error_page 404 /404/index.html;
}
EOF
EXPOSE 80
