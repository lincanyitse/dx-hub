# 接口约定

- 契约文件是 `contracts/openapi.yaml`。先改契约，再改实现。当前内容类接口还没有完整的响应模型，见 [ADR 0001](../adr/0001-contract-first.md) 的「现状」。
- 公开接口走 `/api/v1/public/*`。除 `POST /api/v1/public/inquiries` 外只读。后台接口走 `/api/v1/admin/*`，必须鉴权。
- JSON 字段使用 camelCase，时间使用 UTC 的 ISO 8601。
- 后台资源用整数 id，公开页面用 slug。slug 匹配 `^[a-z0-9]+(?:-[a-z0-9]+)*$`，并在数据库里唯一。
- 发布内容必须有 slug、标题和 Meta 描述。

## 列表

一次返回全部记录，**不接受** `page` / `pageSize` 查询参数。内容多起来之后再加（`pageSize` 上限 100），并同步改契约。

带 `{ items, total, page, pageSize }` 信封的只有这三个，`page` 固定为 1，`pageSize` 是占位：

| 接口 | 占位 `pageSize` |
| --- | --- |
| `GET /api/v1/public/works` | 100 |
| `GET /api/v1/public/posts` | 20 |
| `GET /api/v1/admin/inquiries` | 20 |

其余列表是 JSON 数组：公开的标签和分类，以及后台的作品、文章、分类、技能、经历、教育、简历文件。首页是单独的对象。

## 可见性

公开的作品和文章只返回 `status = published`，且 `publishedAt` 为空或已经不晚于现在的内容。空的 `publishedAt` 视为立即公开。后台在「发布且没填时间」时会补上当前时间。

草稿、未到发布时间的内容和不存在的 slug 一样返回 404，不暴露它们存在。

公开的标签和分类列表不过滤：只挂在草稿上的标签也会出现。

## 更新

作品和文章的 PUT 按整份资源替换。请求体里没写的字段会用模型默认值（正文空串、`status` 为 `draft`、标签空列表）。只提交 slug 和标题会清空正文并把状态改回草稿。调用方要提交完整对象。后台页面目前是这样做的。

## 限流

计数在进程内存里，重启清零，多进程不共享。键用的是 `request.client.host`，不是 `X-Forwarded-For`。经过 compose 网关时，API 看到的是网关地址，所有访客共用一个额度。

| 接口 | 额度 |
| --- | --- |
| `POST /api/v1/public/inquiries` | 每个对端地址每小时 5 次 |
| `POST /api/v1/admin/auth/login` | 每个「对端地址 + 邮箱」15 分钟 10 次。成功的登录也计入 |

询盘的蜜罐字段是 `website`。非空时返回 201 和 `{ ok: true }`，不入库，也不计入上面的额度。

## 鉴权

后台请求带 `Authorization: Bearer <accessToken>`。访问令牌 15 分钟过期，刷新令牌在 httpOnly Cookie 里，细节和轮换规则见 [ADR 0004](../adr/0004-admin-auth.md)。

## 错误

错误体是 `{ code, message, details }`。校验错误的 `details` 是 `{ field, message }` 数组。前端按 `code` 分支，不要解析 `message`。

| HTTP | `code` | 场景 |
| --- | --- | --- |
| 401 | `auth_required` | 没带令牌、令牌过期或刷新令牌失效 |
| 401 | `auth_invalid_credentials` | 邮箱或密码错误，修改密码时当前密码错误 |
| 404 | `not_found` | 记录不存在，或公开接口访问未发布内容 |
| 409 | `slug_taken` | slug 已被占用。当前实现把保存时的任何 `IntegrityError` 都映射成这个码，不存在的外键也会被说成 slug 冲突 |
| 409 | `email_taken` | 创建管理员时邮箱已存在 |
| 422 | `validation_error` | 字段校验失败、发布缺少必填项、上传文件类型或大小不合法 |
| 429 | `rate_limited` | 登录尝试或询盘提交过于频繁 |
| 500 | `internal_error` | 未预期的服务端错误 |

`GET /api/v1/health` 的 503 例外：它表示数据库不可用，响应体仍是健康检查结构，不走错误体。
