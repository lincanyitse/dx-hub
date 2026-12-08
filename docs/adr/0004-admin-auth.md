# ADR 0004：后台使用 Bearer JWT

- 状态：已接受
- 日期：2026-12-08

## 决策

访问令牌是 HS256 JWT，`sub` 为管理员 id，有效期默认 15 分钟（`ACCESS_TOKEN_TTL_MINUTES`）。它只放在前端模块内存里，不进 `localStorage`。刷新页面后内存令牌丢失，后台会请求 `/api/v1/admin/auth/me`，401 时再 `POST /api/v1/admin/auth/refresh`。

刷新令牌是随机串，库里只存它的 SHA-256。Cookie 名为 `dxhub_refresh`，`HttpOnly`，`Path=/api/v1/admin/auth`，`SameSite=Strict`。`Max-Age` 等于 `REFRESH_TOKEN_TTL_DAYS`（默认 14）乘以 86400 秒。`Secure` 仅当 `APP_ENV=production`。设置和清除 Cookie 使用同一组 path、httponly、samesite、secure。

每次登录新建一个 `family_id`。每次刷新都轮换：旧令牌标记吊销，签发同家族的新令牌。已吊销的令牌被再次使用时，吊销整个家族。过期但还没吊销的令牌只返回 401，不连坐。登出只吊销当前这枚，不影响其他设备。

应用内修改密码会保留当前这枚刷新令牌，并吊销该用户其余未吊销的刷新令牌。访问令牌没有服务端吊销名单，改密后最多再活一个访问令牌周期。

生产环境拒绝长度不足 32、包含 `change-me`，或以 `dev-only` 开头的 `JWT_SECRET`。

登录限流在进程内存里：同一「对端地址 + 邮箱」15 分钟内 10 次，超过返回 429。重启即清零，多进程不共享。

## 现状

- `python -m app.cli reset-password` 只更新密码哈希，不吊销已发出的刷新令牌。那些令牌在过期前仍能换访问令牌。要让旧会话失效，用应用内的修改密码，或等刷新令牌过期。
- 轮换是先查出未吊销的行再在内存里改。两个并发的刷新可能都读到同一行并各自写出一枚新令牌，家族吊销不会触发。顺序重放已有测试覆盖。
- 后台 `adminFetch` 对登录和刷新以外的所有 401 都会先刷新再重试。当前密码错误也是 401（`auth_invalid_credentials`），因此一次错误的改密也会轮换刷新 Cookie。另一标签页若还拿着旧 Cookie 去刷新，会触发家族吊销。
- `APP_ENV=production` 且站点是 HTTP 时，浏览器会丢掉 `Secure` Cookie。`scripts/remote.sh` 给测试机写的就是这组配置（`http://192.168.8.2:8080`）。刷新页面后需要重新登录。
