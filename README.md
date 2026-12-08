# 独阋（dx-hub）

个人简历 + 博客 + 自由职业作品展示平台。核心链路是 **展示能力 → 建立信任 → 促成合作**。

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.22-339933)](#快速开始)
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
| 博客 | 文章列表、分类 / 标签、Markdown 渲染、代码高亮、目录、阅读时长 | P0 |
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
| 博客管理 | CRUD、Markdown 编辑器、分类标签、草稿 / 发布、定时发布 | P0 |
| 页面管理 | 首页文案、服务页、关于页等静态内容 | P1 |
| 询盘管理 | 列表、详情、状态（新 / 跟进 / 成交 / 关闭）、备注 | P0 |
| 媒体库 | 图片与文件上传、预览、删除、对象存储 | P1 |
| 导航与站点配置 | 导航菜单、社交链接、站点名、SEO 默认值 | P1 |
| 评论 / 留言审核 | 审核、删除、回复 | P2 |
| 数据统计 | 访问量、热门作品 / 文章、询盘转化 | P2 |
| 操作日志 | 后台关键操作审计 | P2 |

### C. 平台基础能力

| 模块 | 能力 | 优先级 |
| --- | --- | --- |
| 认证授权 | 后台鉴权，公开接口与后台接口隔离 | P0 |
| 文件存储 | 图片与附件上传，走对象存储 | P1 |
| 邮件通知 | 询盘通知站长，自动回复客户 | P1 |
| SEO | 每页独立 Title / Meta、Sitemap、RSS、结构化数据 | P1 |
| 内容契约 | OpenAPI 统一前后端接口 | P0 |
| 部署与监控 | Docker 部署、健康检查、基础日志 | P1 |
| 备份 | 数据库与媒体备份 | P2 |

## 技术栈

| 层 | 选型 |
| --- | --- |
| 公开站 | Vite、React、TypeScript。React Router v8 框架模式，`ssr: false` 加预渲染（见 [ADR 0002](docs/adr/0002-public-site-ssg.md)） |
| 管理后台 | Vite、React、TypeScript，SPA |
| 前端工程 | pnpm workspace（`main/ui`）：`apps` 放应用，`packages` 放 `api-client`、`ui-kit`、`config` |
| SEO | 每页 Meta、Sitemap、RSS、结构化数据 |
| 接口契约 | OpenAPI，唯一契约文件为 `contracts/openapi.yaml`，前端 `api-client` 由它生成 |
| 后端 | FastAPI（Python），依赖用 uv 管理，数据库迁移用 Alembic |
| 后端演进 | 业务定型后迁移到 Go（`main/services/api-go` 仅作预留，不主动实现）。Java 仅为备选，同样不主动实现 |
| 部署 | Docker、Docker Compose、Nginx |

密钥与环境相关配置走环境变量，仓库只提交示例文件。

## 版本路线图

### MVP（P0）

先跑通「展示 → 信任 → 合作」闭环。功能已在本地跑通并用浏览器验收过，部署链路还没有实测。

- [x] 公开站：首页、简历页、作品列表 / 详情、博客列表 / 详情、联系表单、全局导航与 SEO 基础
- [x] 管理后台：登录、简历管理、作品管理、博客管理、询盘管理
- [x] 后台鉴权：JWT 访问令牌 + httpOnly 刷新令牌，详见 [ADR 0004](docs/adr/0004-admin-auth.md)
- [ ] OpenAPI 契约覆盖全部接口：内容类接口还没有响应模型，见 [ADR 0001](docs/adr/0001-contract-first.md) 的「现状」
- [ ] 容器部署实测：`compose.yml`、网关和 `site-builder` 目前只做过静态检查，没有在 Docker 里跑过
- [ ] 体验收尾：封面图上传、作品链接编辑、标签管理、列表分页、Markdown 代码高亮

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

- 作品和文章有 **草稿** 与 **发布** 两种状态。公开接口只返回已发布、且 `publishedAt` 为空或已经到期的内容。草稿和未到时间的详情返回 404。
- 询盘提交后只写入数据库，状态为 `new`。后台可以改状态和备注。邮件通知和自动回复是 P1，当前不会发信。蜜罐字段 `website` 有内容时接口仍返回成功，但不入库。
- 简历 PDF 由后台上传，公开页提供当前版本的下载。没有在服务端生成 PDF。
- 博客正文使用 Markdown。公开站渲染成 HTML，链接只允许 `http`、`https`、`mailto`。代码块按语言白名单加上 class，还没有语法高亮。后台是文本框加预览。
- 公开接口除 `POST /api/v1/public/inquiries` 外只读。后台接口必须鉴权，两类路径分开。
- 发布作品或文章必须有 slug、标题和 Meta 描述。slug 只能是小写字母、数字和连字符。

## 已知限制

这些是当前代码的行为，不是目标。细节分别在 [接口约定](docs/api/conventions.md) 和 ADR 0004、0005。

- 询盘和登录的限流按 TCP 对端计数，并且只在本进程内存里。compose 里 API 看到的是网关地址，访客共用一个额度。uvicorn 没有打开 `--proxy-headers`。
- `reset-password` 只改密码哈希，已发出的刷新令牌在过期前仍能换访问令牌。应用内修改密码会吊销其他刷新令牌。
- 作品和文章的 PUT 会把省略的字段写成默认值，只提交 slug 和标题会清空正文并改回草稿。后台页面提交的是完整对象。
- `seed-demo` 可以重复执行，但会覆盖演示用的资料，以及 `sample-work`、`draft-work`、`hello-post`、`future-post`。定时文章的发布时间会被重置为现在起两天。
- 标签 slug 走同一条小写英文规则。后台输入框的说明还接受中文，保存时接口会 422。
- 后台作品、文章和简历列表在加载失败时可能显示成「还没有内容」。那是界面把错误当成了空列表，数据还在。
- Windows 的 Git Bash 里，`site-build.sh` 的 `current` 不是软链接。下一次成功发布会先删掉这个目录再换上新版本，`releases/` 里的副本还在。中途中断时，对外目录会有一段空窗。
- `APP_ENV=production` 时刷新 Cookie 带 `Secure`。`remote.sh` 把测试机写成 production，站点却是 `http://192.168.8.2:8080`，浏览器不会保存这个 Cookie，刷新页面后需要重新登录。
- API 镜像以 uid 10001 运行，上传目录是命名卷。新建卷的属主一般是 root，第一次上传可能因权限失败。这条还没有在 Docker 里跑过。

## 非功能需求

- 响应式布局，移动端可完整浏览和提交询盘。
- 首屏加载保持可接受，图片懒加载。
- 后台操作给出明确的成功或失败反馈。
- 密钥不写入代码，配置走环境变量。
- 后端当前使用 FastAPI。契约与分层边界保持稳定，业务定型后迁移到 Go（Java 仅为备选）。

## 项目结构

```text
dx-hub/
├── .github/
│   └── workflows/
│       └── ci.yml
├── .gitignore
├── .gitattributes
├── .editorconfig
├── .node-version
├── README.md
├── LICENSE
├── .env.example
├── Makefile
├── compose.yml
│
├── contracts/
│   └── openapi.yaml              # 前后端唯一契约
│
├── docs/
│   ├── PRD.md
│   ├── adr/                      # 0001 契约优先 … 0005 发布与重建
│   └── api/
│       └── conventions.md        # 接口约定：错误、分页、时间、鉴权
│
├── infra/
│   ├── docker/
│   │   ├── web.Dockerfile        # builder（构建公开站）+ serve（nginx）
│   │   ├── admin.Dockerfile
│   │   └── api-fastapi.Dockerfile
│   └── nginx/
│       └── default.conf          # 网关：/api、/uploads、/admin、公开站
│
├── scripts/
│   ├── dev.sh                    # 一键本地开发（有无 Docker 都行）
│   ├── gen-api-client.sh         # 契约 → 前端类型，--check 用于 CI
│   ├── site-build.sh             # 重建公开站并原子切换版本
│   ├── preview-gateway.mjs       # 本机预览网关：公开站 + 后台 + /api 同源
│   └── remote.sh                 # 局域网 Docker 测试机同步与启停
│
├── var/                          # 本地运行数据，已忽略（开发数据库、站点版本）
│
└── main/                         # 应用代码根，只放 ui 和 services
    ├── ui/                       # 前端 workspace 根（pnpm）
    │   ├── package.json
    │   ├── pnpm-workspace.yaml
    │   ├── pnpm-lock.yaml
    │   ├── apps/
    │   │   ├── web/              # 公开展示站，构建期预渲染成静态文件
    │   │   └── admin/            # 管理后台，SPA
    │   └── packages/
    │       ├── api-client/       # OpenAPI 生成的类型 + 鉴权请求封装
    │       ├── markdown/         # Markdown → 消毒后的 HTML、目录、阅读时长
    │       ├── ui-kit/           # 设计变量（含深色主题）
    │       └── config/           # eslint / tsconfig
    └── services/
        ├── api-fastapi/          # 当前后端
        │   ├── .python-version
        │   ├── pyproject.toml
        │   ├── uv.lock
        │   ├── alembic.ini
        │   ├── app/              # api / core / db / schemas / services / storage / cli.py
        │   ├── migrations/
        │   ├── tests/
        │   └── tools/            # 嵌入式 PostgreSQL（开发与测试用）
        └── api-go/               # 未来预留，不主动实现
```

约定：

- `contracts/openapi.yaml` 是前后端唯一契约，先改契约，再改实现。
- `main/ui` 是前端 workspace 根，`main/services` 下每个子目录是一个独立后端实现。
- Dockerfile 和 Nginx 配置集中在 `infra/`，本地编排用根目录 `compose.yml`。

## 快速开始

### 前置要求

- Node.js 22.22 或更高版本。仓库根目录 `.node-version` 固定主版本 26，CI 和 Docker 跟随它。
- pnpm 12.26.0。前端 workspace 配置在 `main/ui/pnpm-workspace.yaml`。
- Python 3.12，以及 [uv](https://docs.astral.sh/uv/) 0.13.13。`uv` 需要在 `PATH` 里。
- Docker 与 Docker Compose 是可选的，本地开发不强制。没有 Docker 时，开发脚本会改用嵌入式 PostgreSQL 16（数据在 `var/pg/dev`）；容器编排和部署才需要 Docker。
- 脚本是 bash，Windows 下请在 Git Bash 或 WSL 中运行。

### 本地开发

安装依赖，然后一键启动数据库、API、公开站和管理后台（工作目录：仓库根）：

```bash
make install            # pnpm install + uv sync
bash scripts/dev.sh     # 等价于 make dev，没有 make 时直接用这条
```

`dev.sh` 会迁移数据库并拉起所有服务。有 Docker 时用 `compose.yml` 的 `db`，没有时用嵌入式 PostgreSQL。

| 服务 | 地址 |
| --- | --- |
| 公开站 | http://127.0.0.1:5173 |
| 管理后台 | http://127.0.0.1:5174/admin/ |
| API | http://127.0.0.1:8000（文档在 `/docs`） |

首次运行后，另开一个终端创建管理员和演示数据（工作目录：`main/services/api-fastapi`）：

```bash
# 用嵌入式数据库时，先指向它的连接串（端口每次启动都会变）；用 Docker 数据库则不需要这一行
export DATABASE_URL="$(cat ../../../var/pg/dev/url.txt)"

uv run python -m app.cli create-admin --email you@example.com --password "a-long-password"
uv run python -m app.cli seed-demo      # 可重复执行，但会覆盖同名的演示资料、作品和文章
```

不想用一键脚本时，可以分别启动：

```bash
# 数据库，二选一
docker compose up -d db
(cd main/services/api-fastapi && uv run python -m tools.devdb)   # 没有 Docker：保持这个终端运行

# API（工作目录：main/services/api-fastapi）
uv run alembic upgrade head
uv run uvicorn app.main:app --reload --port 8000   # Windows 上必须带 --reload，否则 psycopg 异步不能工作

# 前端（工作目录：main/ui）。公开站在服务端读取 API，所以要告诉它地址，且 API 必须在线
API_INTERNAL_URL=http://127.0.0.1:8000 pnpm --filter @dx-hub/web dev
pnpm --filter @dx-hub/admin dev
```

两个前端的开发服务器都会把 `/api` 代理到 `127.0.0.1:8000`。包名是 `@dx-hub/web`、`@dx-hub/admin`。

契约变更后重新生成前端 API 客户端：`make gen-api`（或 `bash scripts/gen-api-client.sh`）。

### 构建与预览公开站

公开站在构建时从 API 取数据并预渲染成静态文件，所以**构建需要 API 在线**，API 不可用时构建失败。

```bash
# 构建并发布一个版本：var/site/releases/<UTC 时间戳>，current 指向最新版本，保留最近 3 个
VITE_SITE_URL=https://example.com bash scripts/site-build.sh   # VITE_SITE_URL 用于 canonical 和 Open Graph 链接

# 在本机同源预览生产构建：公开站 + /admin/ + /api
# HTML 和 .data 为 no-cache，路径里含 assets 的文件缓存一年。/uploads/ 是转发给 API，没有网关那条一天缓存
# 前提：上面的 site-build.sh 已经构建过公开站，API 在运行
pnpm --dir main/ui build           # 构建后台等不依赖 API 的包（不含公开站）
node scripts/preview-gateway.mjs   # http://127.0.0.1:4173
```

`pnpm build` 不包含公开站；单独构建公开站用 `pnpm build:web`，同样需要 `API_INTERNAL_URL`。

发布流程：后台里把内容设为已发布，再重新执行 `scripts/site-build.sh` 才会出现在公开站。定时发布是「已发布且发布时间在未来」，最晚在下一次重建时生效，例如用 cron 每 30 分钟执行一次。构建失败不会替换当前版本。详见 [ADR 0005](docs/adr/0005-publish-and-rebuild.md)。

Windows 的 Git Bash 里 `ln -s` 会退化成复制，`current` 变成普通目录。下一次发布会先删掉它再换上新版本，只适合本地。Linux 上是原子切换。详见 [ADR 0005](docs/adr/0005-publish-and-rebuild.md)。

### 容器编排与测试机

完整容器编排（工作目录：仓库根）。**这条链路目前只做过静态检查，没有在 Docker 里实测过**：

```bash
docker compose up --build -d     # api 启动时会先执行数据库迁移
docker compose exec api /app/.venv/bin/python -m app.cli create-admin --email you@example.com --password "a-long-password"
docker compose --profile build run --rm site-builder    # 构建并发布公开站，之前 web 会返回 404
```

网关的 `/admin/` 不匹配不带尾斜杠的 `/admin`，那个地址会落到公开站并返回 404。后台入口用 `http://<主机>:8080/admin/`。上传目录的属主问题见上面的「已知限制」。

局域网 Docker 测试机：

```bash
REMOTE_HOST=user@192.168.8.2 bash scripts/remote.sh check
REMOTE_HOST=user@192.168.8.2 bash scripts/remote.sh up
```

`remote.sh` 在远端生成的 `.env` 把 `APP_ENV` 设为 `production`，站点地址却是 HTTP。刷新令牌 Cookie 因此带 `Secure`，浏览器不会保存，后台刷新页面后需要重新登录。要在这台机器上保持登录，把远端 `APP_ENV` 改成 `development`，或给站点配 HTTPS。

### 环境变量

复制 `.env.example` 为仓库根目录的 `.env`。`.env` 不进入版本库。`compose.yml` 里的数据库账号、库名和网关端口也来自同一份文件，缺省值与示例一致。本地用嵌入式数据库时可以不建 `.env`，缺省值已够用。

| 变量 | 作用 |
| --- | --- |
| `DATABASE_URL` | 后端数据库连接串 |
| `APP_ENV` | `development`、`test` 或 `production`。`production` 下 `JWT_SECRET` 太短或仍是占位值会拒绝启动，刷新令牌 Cookie 带 `Secure` |
| `JWT_SECRET` | 访问令牌签名密钥，生产环境必须换成至少 32 位的随机字符串 |
| `ACCESS_TOKEN_TTL_MINUTES` / `REFRESH_TOKEN_TTL_DAYS` | 令牌有效期，缺省 15 分钟 / 14 天 |
| `UPLOAD_DIR` | 上传文件目录。留空时，只有进程能找到仓库里的 `contracts/openapi.yaml` 才用 `var/uploads`；容器里必须设置，compose 已设为 `/data/uploads`。网关通过 `/uploads/` 对外提供 |
| `CORS_ORIGINS` | 允许跨域的来源，留空表示关闭（同源由网关转发） |
| `API_INTERNAL_URL` | **构建和开发公开站时**服务端读取的 API 地址。`dev.sh` 和 `site-build.sh` 不读取 `.env`，没导出时用 `http://127.0.0.1:8000`。compose 的 `site-builder` 固定为 `http://api:8000` |
| `SITE_URL` / `VITE_SITE_URL` | 公开站的绝对地址，用于 canonical 和 Open Graph。`compose.yml` 会把 `SITE_URL` 传给构建；手动构建时设 `VITE_SITE_URL` |

本地开发不需要 `VITE_API_BASE_URL`，请求走 Vite 代理。以后前端要直连 API 时，再取消 `.env.example` 里这一行的注释。

创建管理员和重置密码用 CLI：`uv run python -m app.cli create-admin|reset-password|seed-demo`（工作目录 `main/services/api-fastapi`）。

## 文档

- [项目需求文档](docs/PRD.md)
- [ADR 0001：契约优先](docs/adr/0001-contract-first.md)
- [ADR 0002：公开站预渲染](docs/adr/0002-public-site-ssg.md)
- [ADR 0003：后端分层](docs/adr/0003-backend-layering.md)
- [ADR 0004：后台认证](docs/adr/0004-admin-auth.md)
- [ADR 0005：发布与重建](docs/adr/0005-publish-and-rebuild.md)
- [接口约定](docs/api/conventions.md)

## 贡献

1. 从主分支拉出功能分支。
2. 保持改动聚焦。涉及接口时先改 `contracts/openapi.yaml`，再改前后端实现。
3. 提交 Pull Request，说明动机、影响范围和验证方式。

## 许可证

本项目采用 [MIT License](LICENSE)。
