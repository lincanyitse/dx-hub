# 公开站：Astro 静态构建后由 Nginx 提供。构建上下文为 main/ui。
ARG NODE_IMAGE=node:22-alpine
ARG NGINX_IMAGE=nginx:1.27-alpine
FROM ${NODE_IMAGE} AS build

RUN corepack enable
WORKDIR /repo

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/public ./apps/public
RUN pnpm install --frozen-lockfile

# SSG 在构建期取数，必须给绝对地址。
ARG PUBLIC_API_MODE=http
ARG PUBLIC_API_BASE_URL
ARG PUBLIC_SITE_URL
ARG PUBLIC_RESUME_SLUGS=english
RUN pnpm --filter @dx-hub/public build

FROM ${NGINX_IMAGE}
COPY --from=build /repo/apps/public/dist /usr/share/nginx/html
