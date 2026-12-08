# ADR 0002：公开站使用 React Router 框架模式预渲染

- 状态：已接受
- 日期：2026-12-08

## 背景

公开站需要可被搜索引擎抓取的 HTML，同时开发体验要留在 Vite。候选包括 Vike、React Router 预渲染，以及自建预渲染脚本。

## 决策

`main/ui/apps/web` 使用 React Router 框架模式，版本取当前最新主版本 v8（实施时为 8.5.3）。

- `react-router.config.ts` 设置 `ssr: false`，再加 `prerender`。
- `prerender` 使用异步函数：先取 `getStaticPaths()` 得到静态路由，再向 `API_INTERNAL_URL` 请求已发布的作品和文章，生成 `/works/:slug`、`/blog/:slug`、`/blog/category/:slug`、`/blog/tag/:slug`。某一类还没有内容时，用占位 slug `_none` 顶上，因为带 `loader` 的路由至少要有一条预渲染路径；这个页面显示「不存在」并带 `noindex`。没设置 `API_INTERNAL_URL`，或 API 不可达，构建失败。
- 静态托管没有运行时服务器，不能响应 `/__manifest`。因此关闭懒路由发现，设置 `routeDiscovery.mode: "initial"`，把路由清单打进构建产物。
- 管理后台 `apps/admin` 不走框架模式，它是 Vite SPA，基路径为 `/admin/`。
- Node 下限跟着 React Router v8，为 `>=22.22.0`。仓库用 `.node-version` 固定主版本 26，CI 和 Docker 跟随它。

选择 v8 而不是仍在维护的 v7，是因为 v8 是 `latest`，并且官方文档里的 `ssr: false` 与异步 `prerender` 仍然可用。

## 后果

- 构建期会预渲染根路由和内容路径，产物在 `build/client`。首页、简历、作品、博客的数据都在这一步从 API 读入 HTML，浏览器不再为这些页面请求公开接口。
- 构建环境必须能访问 API。内容改为已发布，或定时内容到了发布时间，都要等下一次重建才会出现在公开站，见 [ADR 0005](0005-publish-and-rebuild.md)。
- `apps/web` 的目录会不同于普通 Vite SPA：路由在 `app/`，配置在 `react-router.config.ts`，生成的类型在 `.react-router/`。
- 换成 Vike 或自建预渲染，需要重写路由和数据加载，迁移成本不低。
