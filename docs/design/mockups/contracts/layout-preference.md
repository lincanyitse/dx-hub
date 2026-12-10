# 布局偏好契约

管理后台外壳（`sidebar` / `topnav`）偏好的读取与保存约定。视觉稿按此实现，落地到 FastAPI + React 时照搬。

## 构建时默认值

```text
VITE_ADMIN_DEFAULT_LAYOUT = sidebar | topnav
```

缺省或非法值按 `sidebar` 处理，并在构建时给出警告。

## 接口

```http
GET /api/admin/preferences/layout
Authorization: Bearer <token>

200 {"layout": "sidebar"}
404  未设置（视为「没有服务端偏好」）
401  未登录
```

```http
PUT /api/admin/preferences/layout
Authorization: Bearer <token>
Content-Type: application/json

{"layout": "topnav"}

200 {"layout": "topnav"}
422 {"detail": [{"loc": ["body", "layout"], "msg": "..."}]}
```

偏好为**用户级**；多管理员各自独立。

## 三阶段

| 阶段 | 时机 | 规则 |
| --- | --- | --- |
| **PAINT** | `<head>` 内联脚本，样式绘制前 | `?layout` > `localStorage['dxh.ui.layout.<userId>']` > 构建默认值；不访问服务端 |
| **RECON** | 登录后执行一次 | 无 `?layout` 时：GET 200 → 覆盖并写回 localStorage；404 / 401 / 网络失败 → 保留本地值 |
| **TOGGLE** | 用户点击切换器 | 立即应用并写 localStorage；PUT 防抖 300ms；失败保留本地值并置 dirty，下次启动重试 |

补充：

- localStorage key 带用户区分：`dxh.ui.layout.<userId>`；未登录阶段用 `dxh.ui.layout.guest`。
- `?layout` 仅用于 QA：生效但不写 localStorage，且 RECON 不覆盖它。
- 登录页不应用布局偏好，不渲染布局切换器。

## 主题（相关契约）

```text
KEY    localStorage['dxh.ui.theme'] = 'light' | 'dark'（public 与 admin 共用）
PAINT  ?theme > localStorage > prefers-color-scheme，在 <head> 内联执行，防 FOUC
覆盖   ?theme=light|dark 仅本次生效，不写存储
```

## 视觉稿中的模拟

`assets/admin-config.js`：

```js
MOCK_LAYOUT_API: 'unset' // 'ok' | 'unset' | 'fail' | 'off'
MOCK_REMOTE_LAYOUT: 'topnav'
```

- `ok`：GET 返回 200，值为 `MOCK_REMOTE_LAYOUT`。
- `unset`：GET 返回 404。
- `fail`：抛网络错误。
- `off`：跳过 RECON。

在视觉稿右下角浮动条的 RECON 下拉里逐项切换，可复现上表每一种分支。
