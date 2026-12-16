# 前端镜像：公开站 + 管理后台 + 站点构建器（Node 提供静态文件与 /api 代理，无 Nginx）。
# 构建上下文为 main/ui。
ARG NODE_IMAGE=node:22-alpine

FROM ${NODE_IMAGE} AS build
RUN corepack enable
WORKDIR /repo

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps
COPY scripts ./scripts
RUN pnpm install --frozen-lockfile

# 初始产物：公开站用 mock 数据构建（真实内容由容器启动后的构建器重建进卷）。
ARG PUBLIC_SITE_URL=http://localhost:8080
ARG PUBLIC_RESUME_SLUGS=english
RUN PUBLIC_API_MODE=mock PUBLIC_SITE_URL=${PUBLIC_SITE_URL} PUBLIC_RESUME_SLUGS=${PUBLIC_RESUME_SLUGS} \
    pnpm --filter @dx-hub/public build
# 后台构建使用相对资源路径；入口路径由运行时 ADMIN_PATH 改写 <base href>。
RUN VITE_API_MODE=http pnpm --filter @dx-hub/admin build

FROM ${NODE_IMAGE}
RUN corepack enable
RUN apk add --no-cache rsync
WORKDIR /repo
ENV NODE_ENV=production

# 运行期需要完整的 workspace 与 node_modules 来执行 astro 构建。
COPY --from=build /repo ./
# 初始静态产物放在这里：首次挂载空卷时 Docker 会用它们初始化 dxhub-site。
RUN mkdir -p /srv/site /srv/admin \
    && cp -r /repo/apps/public/dist/. /srv/site/ \
    && cp -r /repo/apps/admin/dist/. /srv/admin/

EXPOSE 80 8790
CMD ["node", "scripts/frontend-server.mjs"]
