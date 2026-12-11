# syntax=docker/dockerfile:1
# 管理后台：Vite 构建为静态文件，由 Nginx 提供。构建上下文为 main/ui。
FROM node:22-alpine AS build

RUN corepack enable
WORKDIR /repo

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages ./packages
COPY apps/admin ./apps/admin
RUN pnpm install --frozen-lockfile

ARG VITE_API_MODE=http
ARG VITE_API_BASE_URL
ARG VITE_ADMIN_DEFAULT_LAYOUT=sidebar
RUN pnpm --filter @dx-hub/admin build

FROM nginx:1.27-alpine
COPY --from=build /repo/apps/admin/dist /usr/share/nginx/html
