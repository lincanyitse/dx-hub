# 接口约定

- 契约文件是 `contracts/openapi.yaml`。先改契约，再改实现。
- JSON 字段使用 camelCase，时间使用 UTC 的 ISO 8601。
- 后台资源用整数 id，公开页面用 slug。slug 匹配 `^[a-z0-9]+(?:-[a-z0-9]+)*$`，并在数据库里唯一。
- 列表返回 `{ items, total, page, pageSize }`。`pageSize` 默认 20，最大 100。
- 错误体是 `{ code, message, details }`。校验错误的 `details` 是 `{ field, message }` 数组。
- 发布内容必须有 slug、标题和 Meta 描述。
