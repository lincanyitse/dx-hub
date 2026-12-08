# ADR 0003：后端分层与 Go 迁移边界

- 状态：已接受
- 日期：2026-12-08

## 背景

当前后端是 FastAPI。业务定型后迁到 Go，Java 只作为备选，不主动实现。`main/services/api-go` 现在只占位。

## 决策

`main/services/api-fastapi` 按依赖方向分层：

- `app/api`：HTTP 路由、状态码、依赖注入。
- `app/schemas`：Pydantic 模型，形状与 `contracts/openapi.yaml` 一致。
- `app/services`：用例。health 的数据库探测放在这里。
- `app/db`：SQLAlchemy 引擎和会话。引擎懒创建，没有数据库时进程也能启动。
- `app/core`：配置、日志、全局错误处理。

目标是路由不写 SQL，服务不返回 `JSONResponse`。换 Go 时，契约和 `app/api` 的路径前缀保持不变，替换的是服务和数据库适配器。

数据使用 PostgreSQL。应用访问用 SQLAlchemy 2.0 异步引擎和 psycopg 3，迁移用 Alembic 的同步引擎，两边共用 `DATABASE_URL`。

配置只来自环境变量。开发时可以读取仓库根目录的 `.env`。

## 后果

- 迁移到 Go 时，公开的 URL、operationId 和 schema 不用改，前端 `api-client` 也不用改。
- Java 不建立目录，也不进入交付范围。
- 全局异常处理只接管真正抛出的异常。health 的 503 由路由直接返回，见 ADR 0001。

## 现状（2026-12-08）

分层比上面的清单多了三块：`app/storage`（本地上传）、`app/cli.py`（创建管理员、重置密码、演示数据）、`app/services/notify.py`（询盘通知，目前是空实现）。开发用的嵌入式 PostgreSQL 在 `tools/devdb.py`，不进生产镜像。

作品、文章的查询和删除，以及公开标签、分类的查询，写在 `app/api/v1/admin/content.py` 和 `app/api/v1/public/content.py` 里，没有下沉到 `app/services`。迁 Go 时这些 SQL 也要一起搬。
