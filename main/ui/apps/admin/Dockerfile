# 管理后台：Vite 构建为静态文件，由 Nginx 提供。构建上下文为 main/ui。
ARG NODE_IMAGE=node:22-alpine
ARG NGINX_IMAGE=nginx:1.27-alpine
FROM ${NODE_IMAGE} AS build

RUN corepack enable
WORKDIR /repo

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/admin ./apps/admin
RUN pnpm install --frozen-lockfile

ARG VITE_API_MODE=http
ARG VITE_API_BASE_URL
ARG VITE_BASE=/admin/
ARG VITE_ADMIN_DEFAULT_LAYOUT=sidebar
RUN pnpm --filter @dx-hub/admin build

FROM ${NGINX_IMAGE}
COPY --from=build /repo/apps/admin/dist /usr/share/nginx/html
