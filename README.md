# dx-hub

个人简历 + 博客 + 自由职业作品展示平台。核心链路是 **展示能力 → 建立信任 → 促成合作**。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-339933)](#快速开始)
[![Python](https://img.shields.io/badge/python-%3E%3D3.12-3776AB)](#快速开始)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](#贡献)

## 目录

- [项目简介](#项目简介)
- [功能特性](#功能特性)
- [技术栈](#技术栈)
- [版本路线图](#版本路线图)
- [关键业务规则](#关键业务规则)
- [非功能需求](#非功能需求)
- [项目结构](#项目结构)
- [快速开始](#快速开始)
- [文档](#文档)
- [贡献](#贡献)
- [许可证](#许可证)

## 项目简介

公开站负责把能力、经历和作品讲清楚；管理后台负责维护内容和处理询盘。访客看完简历、作品和文章后，可以通过联系表单发起合作。

| 角色 | 说明 |
| --- | --- |
| 访客 / 潜在客户 | 浏览简历、作品、博客，发起询盘 |
| 站长 | 管理内容、查看询盘、维护站点 |
| 管理员（可选） | 多人协作时使用，MVP 可只有站长一人 |

## 功能特性

### A. 公开展示站

| 模块 | 能力 | 优先级 |
| --- | --- | --- |
| 首页 | 个人简介、核心技能、精选作品、最新文章、合作 CTA | P0 |
| 简历页 | 结构化简历、技能栈、工作经历时间线、教育背景、PDF 下载 | P0 |
| 作品集 | 作品列表、筛选 / 标签、作品详情（角色、技术、过程、成果、外链） | P0 |
| 博客 | 文章列表、分类 / 标签、Markdown 渲染、代码高亮、目录 | P0 |
| 服务与定价 | 服务类型、合作流程、参考报价 / 套餐 | P1 |
| 联系 / 询盘 | 姓名、邮箱、项目类型、预算、需求，以及提交反馈 | P0 |
| 关于 / 动态 | 个人故事、生活动态、照片墙、碎片笔记 | P2 |
| 全局 | 导航、页脚、明暗主题、响应式、404、SEO Meta | P0 |
| 搜索 | 站内搜索文章与作品 | P1 |
| RSS | 文章 RSS 订阅 | P1 |
| 留言 / 评论 | 留言板或轻量评论，支持审核 | P2 |

### B. 管理后台

| 模块 | 能力 | 优先级 |
| --- | --- | --- |
| 认证 | 登录、登出、会话 / Token 管理、密码修改 | P0 |
| 仪表盘 | 内容统计、最近询盘、快捷入口 | P1 |
| 简历管理 | 个人资料、技能、经历、教育、PDF 版本 | P0 |
| 作品管理 | CRUD、封面、标签、排序、发布 / 草稿、外链 | P0 |
| 博客管理 | CRUD、Markdown 编辑器、分类标签、草稿 / 发布、定时发布、专栏一对多批量关联与章节正序 / 序号调整 | P0 |
| 页面模板与公开站导航 | 三层管理「模板管理（表格/多套复制与设为当前使用）」「栏目管理（模板侧边栏 + 子栏目表格）」「内容管理（栏目侧边栏 + 按类型严格关联的内容表格与一键专栏章节/最新文章导入）」，以及「导航管理」（关联内容模板或自定义链接，公开站顶部全站统一平铺）；每套模板有独立地址 `/pages/<code>/`，变更后自动重建公开站 | P1 |
| 页面管理 | 首页文案、服务页、关于页等静态内容 | P1 |
| 询盘管理 | 列表、详情、状态（新 / 跟进 / 成交 / 关闭）、备注 | P0 |
| 媒体库 | 图片与 PDF 上传、网格预览、复制链接 / Markdown、引用检查、删除、编辑器选图插入 | P1 |
| 导航与站点配置 | 导航菜单、社交链接、站点名、SEO 默认值 | P1 |
| 评论 / 留言审核 | 审核、删除、回复 | P2 |
| 数据统计 | 访问量、热门作品 / 文章、询盘转化 | P2 |
| 操作日志 | 后台关键操作审计 | P2 |

### C. 平台基础能力

| 模块 | 能力 | 优先级 |
| --- | --- | --- |
| 认证授权 | 后台鉴权，公开接口与后台接口隔离 | P0 |
| 文件存储 | 本地卷与 S3 兼容对象存储可切换，历史文件按各自后端访问，备份含媒体 | P1 |
| 邮件通知 | 询盘邮件通知站长（不自动回复客户，避免被滥用为邮件中继） | P1 |
| SEO | 每页独立 Title / Meta、Sitemap、RSS、结构化数据 | P1 |
| 内容契约 | OpenAPI 统一前后端接口 | P0 |
| 部署与监控 | Docker 部署、健康检查、基础日志 | P1 |
| 备份 | 数据库与媒体备份 | P2 |

## 技术栈

| 层 | 选型 |
| --- | --- |
| 公开站 | Astro、TypeScript，SSG（静态输出） |
| 管理后台 | Vite、React、TypeScript，SPA |
| 前端工程 | pnpm workspace（`main/ui`）：`apps/public`、`apps/admin`，`packages/api`（API client + 类型）、`packages/shared`（工具函数、常量、校验） |
| 样式 | UnoCSS `presetWind3`（Tailwind 兼容写法），workspace 共享配置 |
| 代码格式化 | Prettier + `prettier-plugin-astro` |
| SEO | 每页 Meta、Sitemap、RSS、结构化数据 |
| 接口契约 | OpenAPI，唯一契约文件为 `contracts/openapi.yaml`，`packages/api` 承载生成的客户端与类型 |
| 后端 | FastAPI（Python，`main/backend`），依赖用 uv 管理，数据库迁移用 Alembic，PostgreSQL 16 |
| 后端演进 | 业务定型后视情况迁移到 Go（预留，不主动实现）。Java 仅为备选，同样不主动实现 |
| 部署 | Docker、Docker Compose、GitHub Actions |

密钥与环境相关配置走环境变量，仓库只提交示例文件。

## 版本路线图

### MVP（P0）

先跑通「展示 → 信任 → 合作」闭环。

- [ ] 公开站：首页、简历页、作品列表 / 详情、博客列表 / 详情、联系表单、全局导航与 SEO 基础
- [ ] 管理后台：登录、简历管理、作品管理、博客管理、询盘管理
- [ ] 平台：后台鉴权、OpenAPI 契约

### V1（P1）

补齐商业化与日常运营。

- [ ] 服务与定价、站内搜索、RSS
- [ ] 仪表盘、页面管理、媒体库、导航与站点配置
- [ ] 邮件通知、完整 SEO、部署与监控

### V2（P2）

增强体验与数据能力。

- [ ] 关于 / 动态、留言评论
- [ ] 数据统计、操作日志、备份

## 关键业务规则

- 作品和文章有 **草稿** 与 **发布** 两种状态，公开站只展示已发布内容。
- 询盘提交后写入数据库（每 IP 限流默认 3 次/分钟、20 次/小时，可用 `INQUIRY_RATE_LIMIT_PER_MINUTE` / `INQUIRY_RATE_LIMIT_PER_HOUR` 调整；表单含隐藏蜜罐字段拦截机器人）；配置 `SMTP_HOST` 等变量后在线程池发送邮件通知站长，**不自动回复客户**以避免邮件中继滥用（发送失败只记日志，不影响落库）。后台可以改状态和备注。
- 简历 PDF 由后台生成或上传，公开页提供下载。
- 博客正文使用 Markdown。公开站负责渲染，后台提供编辑器与预览。
- 公开接口以只读为主，后台接口必须鉴权，两类接口路径分离。
- 文章和作品必须有独立 slug、Title 和 Meta 描述。

## 非功能需求

- 响应式布局，移动端可完整浏览和提交询盘。
- 首屏加载保持可接受，图片懒加载。
- 后台操作给出明确的成功或失败反馈。
- 密钥不写入代码，配置走环境变量。
- 后端当前使用 FastAPI。契约与分层边界保持稳定，业务定型后迁移到 Go（Java 仅为备选）。

## 项目结构

前端 workspace 已落地（骨架），`services`、`contracts`、`infra`、`scripts` 尚为规划。

```text
dx-hub/
├── .github/
│   └── workflows/
├── .gitignore
├── .editorconfig
├── README.md
├── LICENSE
├── .env.example
├── Makefile
│
├── contracts/
│   └── openapi.yaml              # 前后端唯一契约
│
├── docs/
│   ├── PRD.md
│   ├── adr/
│   └── api/
│
├── compose.yml                    # db + api + frontend
├── .env.example                   # 部署变量模板
│
├── scripts/
│   ├── gen-api-client.sh
│   └── dev.sh
│
└── main/                         # 应用代码根
    ├── ui/                       # 前端 workspace 根（pnpm）
    │   ├── package.json
    │   ├── pnpm-workspace.yaml
    │   ├── pnpm-lock.yaml
    │   ├── uno.config.ts         # UnoCSS presetWind3，workspace 共享
    │   ├── .prettierrc.json      # Prettier + prettier-plugin-astro，workspace 共享
    │   ├── apps/
    │   │   ├── public/           # 公开展示站，Astro SSG
    │   │   │   ├── astro.config.mjs
    │   │   │   ├── src/pages/
    │   │   │   └── package.json
    │   │   └── admin/            # 管理后台，Vite + React SPA
    │   │       ├── vite.config.ts
    │   │       ├── src/
    │   │       └── package.json
    │   └── packages/
    │       ├── api/              # API client + 请求/响应类型
    │       └── shared/           # 纯工具函数、常量、校验逻辑
    └── backend/                  # 当前后端（FastAPI）
        ├── pyproject.toml
        ├── uv.lock
        ├── alembic.ini
        ├── app/                  # api / core / db / schemas / services
        ├── migrations/
        ├── tools/devdb.py        # 嵌入式 PostgreSQL
        └── tests/
```

约定：

- `contracts/openapi.yaml` 是前后端唯一契约，先改契约，再改实现。
- `main/ui` 是前端 workspace 根，`main/backend` 是后端实现根。
- 两个镜像：`main/backend/Dockerfile`（后端）与 `main/ui/Dockerfile`（前端：公开站 + 管理后台 + 站点构建器，Node 监听 80 端口直接提供静态文件并转发 `/api` 到 `API_UPSTREAM`）；编排用根目录 `compose.yml`。

## 快速开始

前端 workspace 与后端都已落地；两个应用默认以 `http` 模式对接真实接口，`mock` 模式用于离线演示。

### 前置要求

- Node.js 22 或更高版本
- pnpm（前端 workspace 配置在 `main/ui/pnpm-workspace.yaml`）
- Python 3.12 或更高版本，以及 [uv](https://docs.astral.sh/uv/)（后端落地后需要）
- Docker 与 Docker Compose（部署与本地依赖服务）

### 安装与运行

```bash
# 前端（工作目录：main/ui）
cd main/ui
pnpm install

# 同时启动两个应用（public:4321 / admin:5173）
pnpm dev

# 或分别启动
pnpm dev:public   # http://localhost:4321
pnpm dev:admin    # http://localhost:5173
```

开发时访问 `http://localhost:4321` 即可；`/admin` 会被 public 的 dev server 代理到 admin 应用（`http://localhost:4321/admin/`）。

```bash
# 构建、类型检查、格式化（工作目录：main/ui）
pnpm build
pnpm typecheck
pnpm format        # prettier --write .
pnpm format:check  # prettier --check .
```

公开站与管理后台默认都走 `http` 模式：复制各自的 `.env.example` 为 `.env` 即可（公开站需要 `PUBLIC_API_BASE_URL` 指向后端，后台需要 `VITE_API_BASE_URL`）。离线演示时把模式改为 `mock`，数据来自 `packages/api` 的 fixture，不发任何网络请求。开发态请求也可走 dev server 的 `/api` 代理（`PUBLIC_API_PROXY_TARGET`，默认 `http://localhost:8000`）。

```bash
# 公开站验收（需要已开启 --remote-debugging-port=9222 的 Chrome，且 dev server 在 4321）
cd apps/public
pnpm verify

# 接口切换证明：另起一个 stub API，再用 http 模式启动
node scripts/stub-public-api.mjs 8787
PUBLIC_API_MODE=http PUBLIC_API_PROXY_TARGET=http://localhost:8787 pnpm dev
```

```bash
# 后端（工作目录：main/backend）
cd main/backend
python -m venv .bootstrap && .bootstrap/Scripts/pip install uv   # 本机没有 uv 时的引导
UV_CACHE_DIR=.uv-cache .bootstrap/Scripts/uv sync
UV_CACHE_DIR=.uv-cache .bootstrap/Scripts/uv run python -m tools.devdb   # 另开终端：嵌入式 PostgreSQL，写入 var/pg/dev/url.txt
UV_CACHE_DIR=.uv-cache .bootstrap/Scripts/uv run alembic upgrade head
UV_CACHE_DIR=.uv-cache .bootstrap/Scripts/uv run python -m app.cli seed
UV_CACHE_DIR=.uv-cache .bootstrap/Scripts/uv run python -m app.run --port 8000
```

有外部 PostgreSQL 时设置 `DATABASE_URL=postgresql+psycopg://...`，跳过 `tools.devdb`，其余命令相同。

`seed` 只写入权限、角色、菜单、字典与演示内容，**不创建管理员**：打开后台会进入「创建管理员」初始化页。需要演示账号时加 `--with-demo-users`（`admin@example.com` / `editor@example.com` / `assistant@example.com`，密码取 `SEED_PASSWORD`，默认 `dxhub-dev-2026`）。无浏览器场景可用 `python -m app.cli create-admin --email ... --password ...`。

后台页面内的操作按钮（新建、发布、撤回、删除、保存等）由菜单树里的按钮节点驱动：导航接口返回当前用户可见的 `menu_type=button` 节点，前端按按钮节点的存在与否决定按钮显示。在「系统 → 菜单」里可以查看和修改每个按钮的权限码、隐藏与排序，无需改代码。

Windows 下必须用 `python -m app.run` 启动（Selector 事件循环），直接 `uvicorn` 会因 psycopg 异步驱动与 ProactorEventLoop 不兼容而连不上数据库。

`apps/public` 和 `apps/admin` 的 `package.json` 中 `name` 分别为 `@dx-hub/public`、`@dx-hub/admin`。两个应用都配置了 `@/*` 指向各自 `src/` 的路径别名。

工具选型：格式化用 Prettier（`prettier-plugin-astro` 覆盖 `.astro` 文件；oxfmt 目前仍为 0.x 且不处理 `.astro`）。CSS 用 UnoCSS 的 `presetWind3`（Tailwind 兼容写法），admin 用 `main/ui/uno.config.ts`，public 用 `apps/public/uno.config.ts`（就近解析，互不影响）。

### 环境变量

复制 `.env.example` 为 `.env`，按本地环境填写。`.env` 不进入版本库。常用配置包括站点地址、邮件、会话密钥与媒体存储：

- `STORAGE_BACKEND=local`（默认）：媒体写入 `dxhub-uploads` 卷，通过 `/uploads/` 访问。
- `STORAGE_BACKEND=s3`：媒体写入 S3 兼容对象存储，需配置 `S3_BUCKET`、`S3_ACCESS_KEY`、`S3_SECRET_KEY`，可选 `S3_ENDPOINT`（MinIO/R2/OSS）、`S3_PREFIX`、`S3_PUBLIC_URL`（CDN 或公开域名）、`S3_FORCE_PATH_STYLE`。也可在后台「系统 → 存储设置」直接切换后端、修改配置并测试连接（数据库配置优先于 `.env`，保存即生效；密钥脱敏存储且不进入备份）。
  - **公开模式（默认）**：媒体使用固定公开链接（桶/前缀需允许公开读取，或套 CDN），SEO、RSS 与缓存友好。
  - **私有模式**：S3 桶保持完全私有，媒体 URL 返回站内 `/api/public/media/{id}`，访问时实时签发短效预签名 URL 并 302 跳转，无需靠定时重建刷新链接。
  - 切换到 S3 后，此前上传的本地媒体仍按 `local` 后端正常访问、删除与备份。

## 部署

```bash
cp .env.example .env   # 至少填 JWT_SECRET
docker compose up --build
```

- 公开站：<http://localhost:8080>（前端容器 80 端口；**全新部署默认不启用公开站**，显示占位页，可在后台「系统 → 公开站」或初始化管理员时开启）
- 管理后台：<http://localhost:8080/admin/>；全新数据库首次打开会进入「创建管理员」页，可同时填写站点名称、联系邮箱并选择是否启用公开站，创建后初始化入口永久关闭
- 前端容器通过 `API_UPSTREAM`（默认 `http://api:8000`）转发 `/api` 与 `/uploads`，接外部 API 时改该环境变量即可
- 管理后台入口路径由 `ADMIN_PATH` 配置（默认 `/admin/`，可改为如 `/console/`），改后重启 frontend（以及 api，用于邮件里的后台链接）容器即可
- API 健康检查：`/api/health`；容器启动时自动执行数据库迁移与 `install-reference-data`（幂等安装权限/菜单/字典/系统变量，**不会写入演示文章或作品**）

### 一键安装（独立脚本，无需克隆源码）

在任意装有 Docker 与 Docker Compose v2 的服务器上执行：

```bash
# 直接通过 HTTP 端口访问
curl -fsSL https://raw.githubusercontent.com/lincanyitse/dx-hub/prod/scripts/install.sh | bash -s -- --url http://服务器IP:8080

# 配置域名并接入服务器已有的 Traefik（自动申请/使用 TLS，不占用宿主机 80/443 端口）
curl -fsSL https://raw.githubusercontent.com/lincanyitse/dx-hub/prod/scripts/install.sh | bash -s -- \
  --domain blog.example.com \
  --traefik --traefik-network traefik --traefik-certresolver letsencrypt
```

- 默认安装到 `~/dx-hub`（可用 `DXHUB_HOME` 修改），自动生成 `JWT_SECRET`、`POSTGRES_PASSWORD`、`BUILDER_TOKEN`，已有 `.env` 不会被覆盖密钥。
- 常用参数：`--tag <短sha|latest>`、`--port 8080`、`--bind 127.0.0.1`（本机 Nginx 反代）、`--postgres-image docker.m.daocloud.io/library/postgres:16-alpine`（Docker Hub 镜像加速）、`--non-interactive`。
- 完整参数见 `bash scripts/install.sh --help`。

### 本地一键远程部署与回滚

开发机配置好目标服务器的 SSH 免密登录后，在仓库根目录执行：

```bash
# 部署当前 HEAD（自动等待 GitHub Actions 镜像构建完成，部署后清理悬空镜像）
./scripts/deploy.sh 192.168.8.2 --wait --prune

# 部署指定版本 / 带域名与 Traefik 参数首次部署线上机
./scripts/deploy.sh user@example.com --tag a1b2c3d --domain blog.example.com --traefik --traefik-network traefik

# 回滚到远端上一次部署的镜像版本
./scripts/deploy.sh 192.168.8.2 --rollback
```

脚本只向远端同步 `compose.yml` 与 `scripts/install.sh`，更新 `.env` 中的 `DXHUB_TAG` 后拉取镜像并等待健康检查，不会改动远端仓库的源码文件。

### 使用 GitHub Actions 构建的镜像

push 到 `main` / `prod` 时 `.github/workflows/images.yml` 会构建并推送 `api` 与 `frontend` 两个镜像到 GitHub Container Registry（`ghcr.io/<owner>/dx-hub-<service>`），`prod` 分支额外打 `latest`，每个提交都有短 sha 标签（如 `:a1b2c3d`）便于回滚。部署端不需要克隆源码和本地构建：

```bash
# .env
DXHUB_IMAGE_PREFIX=ghcr.io/<owner>/dx-hub
DXHUB_TAG=latest        # 或某个短 sha

docker compose pull
docker compose up -d
```

需要 `docker compose` 所在的机器能访问 ghcr.io；私有仓库镜像还需 `docker login ghcr.io`。留在默认 `DXHUB_IMAGE_PREFIX` 时行为与之前一致，走本地 `docker compose build`。`frontend` 镜像内置 mock 构建产物，真实内容由容器内的构建器在启动后写入 `dxhub-site` 卷。

公开站是 SSG，页面在构建时取数，而 `docker compose build` 阶段 API 还没启动。因此：

```bash
docker compose up -d --build          # 先跑起来（公开站是 mock 数据）
bash scripts/build-site.sh            # API 就绪后按真实内容重建
docker compose cp var/site/. frontend:/srv/site/
```

若公开站连的是外部 API，设置 `API_UPSTREAM=https://...` 后重启前端容器即可（公开站构建与 `/api` 转发都走这个地址）。

部署后由 `frontend` 容器内的构建器自动重建：容器启动时先构建一次并写入 `dxhub-site` 卷，之后可在后台「系统 → 公开站」手动重建，或启用定时重建（间隔可改、立即生效）。此外公开可见内容发生变更（含专栏、标签关联、分类/标签改名、删除等，纯草稿保存除外）会在约 20 秒防抖后自动触发重建，定时内容到点也会自动解锁重建；「启用定时重建」开关与时段仅控制周期性兜底重建。构建历史也在该页面查看。升级后参考数据（新菜单、权限、系统变量）会随 API 启动自动安装，无需手动执行 `seed`。

## 文档

- [项目需求文档](docs/PRD.md)
- [数据模型](docs/api/data-model.md)（MVP P0）
- [接口契约](contracts/openapi.yaml)：唯一来源，先改契约再改实现
- [布局视觉稿](docs/design/mockups/)：public 与 admin 可点击稿，页面数据来自 mock fixture
- `docs/adr/`：架构决策记录（规划）

## 贡献

1. 从主分支拉出功能分支。
2. 保持改动聚焦。涉及接口时先改 `contracts/openapi.yaml`，再改前后端实现。
3. 提交 Pull Request，说明动机、影响范围和验证方式。

## 许可证

本项目采用 [MIT License](LICENSE)。
