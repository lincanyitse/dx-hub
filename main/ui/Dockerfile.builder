# 公开站构建器：常驻 Node 服务，按定时/手动触发重建并写入站点卷。
# 构建上下文为 main/ui（需要完整 workspace）。
ARG NODE_IMAGE=node:22-alpine
FROM ${NODE_IMAGE}

RUN corepack enable
RUN apk add --no-cache rsync
WORKDIR /repo

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY apps/public ./apps/public
COPY scripts ./scripts
RUN pnpm install --frozen-lockfile

ENV NODE_ENV=production
CMD ["node", "scripts/site-builder.mjs"]
