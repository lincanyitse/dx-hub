# ADR 0004：后台使用 Bearer JWT

- 状态：已接受
- 日期：2026-12-08

## 决策

访问令牌有效期 15 分钟，只放在浏览器内存里。刷新令牌放在名为 `dxhub_refresh` 的 httpOnly Cookie 中，`Path=/api/v1/admin/auth`，`SameSite=Strict`。设置和清除 Cookie 使用同一组参数。

每次刷新都轮换令牌。旧令牌被再次使用时，吊销整个令牌家族。修改密码会保留当前会话，并吊销其余刷新令牌。

生产环境的 `JWT_SECRET` 至少 32 位，不能使用示例值。
