# ADR 0001：契约优先

- 状态：已接受
- 日期：2026-12-08

## 背景

公开站、管理后台和后端都会换实现。FastAPI 现在提供 API，业务定型后后端迁到 Go，Java 只作为备选。如果接口形状散落在各自的代码里，换实现时两边会对不上。

## 决策

`contracts/openapi.yaml` 是前后端唯一契约。改接口时先改这份文件，再改后端实现和前端调用。

- 前端 `main/ui/packages/api-client` 用 `openapi-typescript` 从这份契约生成类型，生成结果提交入库。
- 后端不从代码反向导出契约。pytest 对比契约和 FastAPI 的 `app.openapi()`，只核对路径、方法、operationId、响应码，以及响应体的顶层字段名、类型、枚举和必填项。对不上就失败。
- CI 会重新生成前端客户端，并用 `git diff --exit-code` 确认没有漂移。

接口约定：

- 公开接口走 `/api/v1/public/*`，只读。
- 后台接口走 `/api/v1/admin/*`，必须鉴权。
- `GET /api/v1/health` 是基础设施端点，不属于 public / admin 业务命名空间。
- health 的 503 表示数据库不可用，响应体仍是 `HealthResponse`。这是业务状态，不走 `ErrorResponse`。后端直接返回 `JSONResponse`，不抛 `HTTPException`，因此不会被全局错误处理改写。
- 其余错误由全局异常处理统一输出 `ErrorResponse`。
- operationId 用小驼峰动词加资源名，例如 `getHealth`。MVP 阶段靠评审和漂移测试保证，不在 Redocly 里加自定义命名规则。

## 后果

- 契约里多写的字段不会自动出现在实现里，漂移测试会把漏实现的路径拦下来。
- FastAPI 自动补上的 `title`、`description`、`example`、`default`、`format` 不参与对比，避免误报。
- 自定义 operationId 命名检查留到 V1。

## 现状（2026-12-08）

上面的决策只完整落实在 health 和认证接口上。MVP 的内容类接口（公开站的首页、简历、作品、文章、询盘提交，以及后台的内容管理）没有按契约优先来做：

- 这些接口的响应还没有 Pydantic 响应模型，返回 `dict[str, object]`。
- 它们在 `contracts/openapi.yaml` 里的条目，是跑通闭环之后从运行中的应用导出再合并进去的，也就是代码先行。这违背了「后端不从代码反向导出契约」。
- 结果是 `schema.d.ts` 里这些响应没有字段类型：公开站在 `apps/web/app/lib/types.ts` 里手写了类型，管理后台在 `apps/admin/src/pages/*.tsx` 里各自手写。字段改名时漂移测试拦不住。
- `app/api/v1/admin/content.py` 顶部带着 `# mypy: ignore-errors`，是同一个欠账的另一面。
- 漂移测试不比较 `security`。根级 `bearerAuth` 和各操作上的 `security: []` 改错时，契约测试不会失败。运行时的 401 测试只保证后台路由拒绝未登录请求。

偿还方式：先在契约里写出这些响应的结构，再补 Pydantic 响应模型，让漂移测试覆盖它们，最后移除 `ignore-errors`。在这之前，改内容类接口的字段要同时手动检查两个前端应用。
