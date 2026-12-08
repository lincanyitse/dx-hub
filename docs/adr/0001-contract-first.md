# ADR 0001：契约优先

- 状态：已接受
- 日期：2026-12-08

## 背景

公开站、管理后台和后端都会换实现。FastAPI 现在提供 API，业务定型后后端迁到 Go，Java 只作为备选。如果接口形状散落在各自的代码里，换实现时两边会对不上。

## 决策

`contracts/openapi.yaml` 是前后端唯一契约。改接口时先改这份文件，再改后端实现和前端调用。

- 前端 `main/ui/packages/api-client` 用 `openapi-typescript` 从这份契约生成类型，生成结果提交入库。
- 后端不从代码反向导出契约。pytest 对比契约和 FastAPI 的 `app.openapi()`，核对路径、方法、operationId、响应码、响应体的顶层字段名/类型/枚举/必填项，以及每个 operation 的 `security`。对不上就失败。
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

契约优先已完整落实：

- 内容类接口（公开站的首页、简历、作品、文章、询盘提交，以及后台的内容管理）都有 Pydantic 响应模型，路由带 `response_model`，契约里对应响应是 `components.schemas` 的 `$ref`。
- `app/schemas/content.py` 存放内容响应模型，`app/schemas/base.py` 提供 camelCase 别名的公共基类。
- 漂移测试覆盖全部响应，并比较每个 operation 的 `security`（逐 operation 比较 scheme 名和 scope；实现省略 security 且契约声明 `security: []` 时视为同一语义）。
- `app/api/v1/admin/content.py` 不再带 `# mypy: ignore-errors`。
- 前端 `schema.d.ts` 由契约生成，`apps/web/app/lib/types.ts` 与 admin 页面都改为从 `@dx-hub/api-client` 导入，不再手写字面量类型。

遗留：分页查询参数、标签管理接口留到第二轮，随实现一起加，避免契约领先实现造成漂移测试红。
