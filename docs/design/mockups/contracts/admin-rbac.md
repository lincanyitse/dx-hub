# 后台权限模型（RBAC）

与 `contracts/openapi.yaml` 配套。面向本项目规模：多用户预留、单产品、固定模块，不做数据范围与部门。

## 权限码（21 个）

| 分组 | 权限码 | 数量 |
| --- | --- | --- |
| `dashboard` 概览 | `dashboard:read` | 1 |
| `content` 内容 | `work:read` `work:write` `post:read` `post:write` `post:publish` `taxonomy:read` `taxonomy:write` | 7 |
| `resume` 简历 | `resume:read` `resume:write` | 2 |
| `inquiry` 询盘 | `inquiry:read` `inquiry:update` | 2 |
| `system` 系统 | `user:read` `user:manage` `role:read` `role:manage` `menu:read` `menu:manage` `dict:read` `dict:manage` `log:read` | 9 |

## 规则

| 规则 | 说明 |
| --- | --- |
| 并集 | 用户拥有多个角色时，权限取并集；只合并 `enabled` 角色 |
| manage 隐含 read | 鉴权时 `*:manage` 满足对应 `*:read` 检查 |
| 系统角色 | `is_system = true` 运行时拥有全部 21 个权限码，不写 `role_permissions` 快照 |
| 禁用用户 | 登录 401；已登录后被禁用，管理接口 401 |
| 自我保护 | 不能禁用自己；不能禁用最后一个启用的管理员（409） |

## 接口声明

- 每个管理接口（`/api/admin/*`）带 `x-required-permissions: [code, ...]`，数组语义为 AND。
- `GET /api/admin/navigation` 例外：`x-required-permissions: []` 表示仅需登录，后端按用户权限过滤返回菜单树，且**不返回 `hidden` 菜单**。
- 条件权限用 `x-conditional-permissions`：

```yaml
x-required-permissions: [post:write]
x-conditional-permissions:
  - when: "body.status == 'published'"
    permissions: [post:publish]
```

只作用于请求体显式携带 `status = published` 的创建/更新；更新已发布文章的其他字段不触发。

- 缺权限返回 `403`（`ErrorResponse`）；未登录或 token 失效返回 `401`。

## 现有接口映射

| 资源 | 读 | 写 |
| --- | --- | --- |
| works | `work:read` | `work:write` |
| posts | `post:read` | `post:write`（发布另需 `post:publish` 条件权限） |
| categories / tags | `taxonomy:read` | `taxonomy:write` |
| resumes | `resume:read` | `resume:write` |
| inquiries | `inquiry:read` | `inquiry:update` |
| users | `user:read` | `user:manage` |
| roles / permissions | `role:read` | `role:manage` |
| menus | `menu:read` | `menu:manage` |
| dicts | `dict:read` | `dict:manage` |
| logs | `log:read` | — |
| auth | 仅需登录（login 公开） | 同左 |

## 菜单结构（若依式三层）

| 类型 | 作用 | 导航中 |
| --- | --- | --- |
| `directory` | 分组，无路径 | 侧栏可折叠分组 / 顶栏一级项 |
| `menu` | 可跳转页面，带 `path` | 分组子项 / 顶栏二级 |
| `button` | 页面内操作，只提供权限码 | **不出现** |

- 目录下只有一个页面时，前端渲染为扁平链接（如「概览」「询盘管理」「简历管理」）。
- 权限过滤后没有可见子项的目录不返回；`hidden` 节点不返回。
- 按钮节点只用于权限码归属，不参与导航渲染。

## 种子角色

| 角色 | 权限 |
| --- | --- |
| `admin`（系统角色） | 全部 21 条，运行时展开 |
| `editor` | 12 条：除 `system` 组外的全部 |

## 页面所需权限

| 页面 | 进入所需 | 按钮级 |
| --- | --- | --- |
| `users.html` | `user:read` + `role:read` | 新建/编辑需 `user:manage` |
| `user-editor.html` | `user:manage`（隐含 read）+ `role:read` | 重置密码需 `user:manage` |
| `roles.html` | `role:read` | 新建需 `role:manage` |
| `role-editor.html` | `role:read` | 保存权限需 `role:manage` |
| `menus.html` | `menu:read` | 增改删需 `menu:manage` |
| `dict-types.html` | `dict:read` | 增改删需 `dict:manage` |
| `dict-items.html` | `dict:read` | 增改删需 `dict:manage` |
| `logs.html` | `log:read` | — |

## 操作日志动作

见 `contracts/openapi.yaml` 的 `LogAction` 枚举。落点：所有管理端写接口 + `auth.login`；读接口不记录。

`PATCH /users/{id}`：`status` 变化记 `user.change_status`，否则记 `user.update`。
