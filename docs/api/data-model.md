# dx-hub 数据模型（MVP / P0）

与 `contracts/openapi.yaml` 配套。字段名统一 **snake_case**，时间统一 UTC（API 输出 RFC3339）。

## 约定

| 项 | 规则 |
| --- | --- |
| slug | `^[a-z0-9]+(?:-[a-z0-9]+)*$`，2–80 字符，表内唯一；由客户端提供 |
| 列表响应 | `{ "items": [], "total": 0, "page": 1, "size": 20 }` |
| 单资源 | 直接返回对象；错误统一 `{ "detail": ... }` |
| 公开可见 | `status = 'published' AND published_at <= now()` |
| 定时发布 | 不存第三态；`scheduled` 是派生值（`published_at > now()`） |

## 枚举

```text
ContentStatus  draft | published            -- works, posts
InquiryStatus  new | following | won | closed
ResumeLanguage zh-CN | en
```

## 表

### admin_users

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| email | text | NOT NULL, UNIQUE, 小写存储 |
| password_hash | text | NOT NULL |
| display_name | text | NOT NULL |
| last_login_at | timestamptz | NULL |
| created_at / updated_at | timestamptz | NOT NULL |

### works

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| slug | text | NOT NULL, UNIQUE |
| title | text | NOT NULL |
| summary | text | NULL（一句话摘要） |
| body_md | text | NULL |
| cover_url | text | NULL |
| year | smallint | NULL |
| role | text | NULL（我的角色，public 详情用） |
| tech_stack | jsonb | NOT NULL DEFAULT `[]`（字符串数组） |
| gallery | json | NOT NULL DEFAULT `[]`（截图画廊：`[{url, alt}]`，最多 20 张；纳入媒体引用检查与公开转私有链接重写） |
| period | text | NULL（如「2026 年 3–5 月」） |
| external_url | text | NULL |
| status | ContentStatus | NOT NULL DEFAULT draft |
| sort_order | integer | NOT NULL DEFAULT 0 |
| published_at | timestamptz | NULL |
| seo_title | text | NULL（≤70 字） |
| seo_description | text | NULL（≤160 字） |
| created_at / updated_at | timestamptz | NOT NULL |

索引：`UNIQUE(slug)`、`(status, published_at DESC)`、`(sort_order, id)`。

### posts

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| slug | text | NOT NULL, UNIQUE |
| title | text | NOT NULL |
| body_md | text | NULL |
| cover_url | text | NULL |
| category_id | bigint | NULL, FK → categories(id) ON DELETE RESTRICT |
| series_id | int | NULL, FK → post_series(id) ON DELETE SET NULL（所属专栏） |
| series_order | int | NULL（专栏内章节序号，空值排最后） |
| status | ContentStatus | NOT NULL DEFAULT draft |
| published_at | timestamptz | NULL |
| seo_title / seo_description | text | NULL |
| created_at / updated_at | timestamptz | NOT NULL |

索引：`UNIQUE(slug)`、`(status, published_at DESC)`、`(category_id)`、`(series_id)`。
规则：`status = published` 时 `category_id` 必填，且 `published_at` 必填。普通文章公开详情按发布时间正序给上下篇（左旧右新）；专栏文章按 `(COALESCE(series_order, 2147483647), published_at, id)` 正序给上一章/下一章与完整目录。

### post_series

博客专栏 / 小说连载（后台「博客 → 专栏管理」维护，随备份按 `slug` 导出/恢复）。

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | int identity | PK |
| slug | varchar(80) | NOT NULL, UNIQUE |
| title | varchar(120) | NOT NULL |
| summary | text | NULL（专栏/小说简介） |
| cover_url | text | NULL（封面图，可从媒体库选择） |
| status | varchar(16) | `ongoing`（连载中）/ `completed`（已完结），默认 `ongoing` |
| sort_order | int | NOT NULL DEFAULT 0 |
| created_at / updated_at | timestamptz | NOT NULL |

### categories

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| slug | text | NOT NULL, UNIQUE |
| name | text | NOT NULL, UNIQUE |
| sort_order | integer | NOT NULL DEFAULT 0 |
| created_at | timestamptz | NOT NULL |

被文章引用时删除返回 409。

### tags

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| slug | text | NOT NULL, UNIQUE |
| name | text | NOT NULL, UNIQUE |
| color | char(7) | NULL（`#rrggbb`） |
| created_at | timestamptz | NOT NULL |

### work_tags / post_tags

| 列 | 类型 | 约束 |
| --- | --- | --- |
| work_id / post_id | bigint | FK ON DELETE CASCADE |
| tag_id | bigint | FK ON DELETE CASCADE |

`PRIMARY KEY(work_id, tag_id)`、`INDEX(tag_id)`；文章表同理。

### resumes

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| slug | text | NOT NULL, UNIQUE |
| name | text | NOT NULL（内部名，如「主简历 · 中文」） |
| full_name | text | NOT NULL |
| headline | text | NOT NULL |
| language | ResumeLanguage | NOT NULL |
| email | text | NOT NULL |
| location | text | NULL |
| summary | text | NULL |
| content | jsonb | NOT NULL DEFAULT `{}`（见下） |
| pdf_url | text | NULL |
| is_default | boolean | NOT NULL DEFAULT false |
| created_at / updated_at | timestamptz | NOT NULL |

索引：`UNIQUE(slug)`、`UNIQUE(is_default) WHERE is_default`、`(updated_at DESC)`。

`content` 结构（数组顺序即展示顺序）：

```json
{
  "experiences": [
    { "period": "2022 — 现在", "role": "独立开发者", "org": "自由职业 · 远程", "highlights": ["…"] }
  ],
  "education": [
    { "period": "2013 — 2017", "degree": "计算机科学 学士", "school": "某大学" }
  ],
  "skills": ["TypeScript", "React", "FastAPI"]
}
```

规则：

- 同时只有一份 `is_default = true`，由部分唯一索引保证。
- 创建第一份简历时自动设为默认。
- 切换默认只走 `POST /api/admin/resumes/{id}/default`（事务内先清后设）。
- 删除默认简历：若还有其他简历返回 409，否则允许。

### inquiries

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| name | text | NOT NULL |
| email | text | NOT NULL |
| project_type | text | NOT NULL（P0 为展示字符串） |
| budget | text | NOT NULL（P0 为展示字符串） |
| message | text | NOT NULL |
| status | InquiryStatus | NOT NULL DEFAULT new |
| created_at / updated_at | timestamptz | NOT NULL |

索引：`(status, created_at DESC)`、`(lower(email))`。

### inquiry_notes

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| inquiry_id | bigint | NOT NULL, FK ON DELETE CASCADE |
| body | text | NOT NULL |
| created_at | timestamptz | NOT NULL |

索引：`(inquiry_id, created_at DESC)`。

## 后台基建

### admin_users（扩展）

新增 `status EntityStatus NOT NULL DEFAULT 'enabled'`，索引 `(status)`。email 创建后不可修改。

### roles

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| code | text | NOT NULL, UNIQUE，`^[a-z][a-z0-9_-]{1,30}$`，创建后不可改 |
| name | text | NOT NULL |
| description | text | NULL |
| is_system | boolean | NOT NULL DEFAULT false |
| status | EntityStatus | NOT NULL DEFAULT enabled |
| created_at / updated_at | timestamptz | NOT NULL |

### user_roles

| 列 | 类型 | 约束 |
| --- | --- | --- |
| user_id | bigint | FK admin_users ON DELETE CASCADE |
| role_id | bigint | FK roles ON DELETE RESTRICT |

`PK(user_id, role_id)`、`INDEX(role_id)`。

### permissions（种子数据，无 CRUD）

| 列 | 类型 | 约束 |
| --- | --- | --- |
| code | text | PK |
| name | text | NOT NULL |
| group_code | text | NOT NULL |
| group_name | text | NOT NULL |
| sort_order | integer | NOT NULL DEFAULT 0 |

共 31 条，分组为 dashboard(1) / content(7) / resume(2) / inquiry(2) / system(19)。

### role_permissions

| 列 | 类型 | 约束 |
| --- | --- | --- |
| role_id | bigint | FK roles ON DELETE CASCADE |
| permission_code | text | FK permissions ON DELETE CASCADE |

`PK(role_id, permission_code)`。

**不落快照**：`is_system = true` 的角色运行时展开为全部权限码，不写 `role_permissions`，避免新增权限码后漏同步。`editor` 等普通角色存显式快照；新增非 system 权限码时由迁移脚本决定是否授予。

### menus

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| parent_id | bigint | NULL, FK menus(id) ON DELETE RESTRICT |
| code | text | NOT NULL, UNIQUE |
| menu_type | MenuType | NOT NULL（`module` / `group` / `service` / `button`） |
| label | text | NOT NULL |
| path | text | NULL（`service` 类型必填） |
| icon | text | NULL |
| sort_order | integer | NOT NULL DEFAULT 0 |
| permission_code | text | NULL, FK permissions(code) |
| hidden | boolean | NOT NULL DEFAULT false |
| created_at / updated_at | timestamptz | NOT NULL |

四层结构（模块 → 分组 → 服务 → 按钮）：

- `module` 模块：一级节点（`parent_id` 为 NULL），无 `path`，只包含分组；顶栏模式下作为顶栏模块导航，侧栏模式下不显示模块层。
- `group` 分组：父节点必须是 `module`，无 `path`，只包含服务；侧栏模式下侧边栏直接展示全部分组及各分组下的服务。
- `service` 服务：父节点必须是 `group`，必须有 `path`，对应具体功能页面路由，可挂 `button` 子项。
- `button` 按钮：页面内操作，只提供权限码，**不出现在导航链接中**（保留在 `/api/admin/navigation` 服务节点的 `children` 中供权限点判断）。

规则：`parent_id` 不得指向自身或后代；存在子节点时删除返回 409；`hidden` 节点不出现在 `/api/admin/navigation`；权限过滤后为空的模块/分组不返回。

### dict_types / dict_items

| 表 | 列 | 约束 |
| --- | --- | --- |
| dict_types | id, code UNIQUE（`^[a-z][a-z0-9_]{1,50}$`）, name, description, is_system, status, timestamps | `is_system` 类型不可删除、code 不可改 |
| dict_items | id, type_id FK CASCADE, value, label, sort_order, is_default, status, timestamps | `UNIQUE(type_id, value)`；`UNIQUE(type_id) WHERE is_default` |

本轮仅提供能力与页面，**不接入**询盘等业务字段。

### system_vars

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | int identity | PK |
| code | varchar(80) | UNIQUE，`^[a-z][a-z0-9_.]{1,79}$`，如 `site.name` |
| name | varchar(100) | 显示名 |
| value | text | 统一存字符串（默认 `""`） |
| value_type | varchar(16) | `text` / `textarea` / `url` / `email` / `number` / `boolean`（后台表单与校验提示） |
| group_code | varchar(32) | 分组：`site` / `nav` / `home` / `works` / `blog` / `resume` / `contact` / `footer` / `admin` |
| description | varchar(255) | NULL |
| is_public | bool | 默认 true；`false` 不通过 `/api/public/system-vars` 暴露 |
| is_system | bool | 预置变量：`code` 不可改、不可删 |
| status | varchar(16) | `enabled` / `disabled` |
| sort_order | int | 排序 |
| created_at / updated_at | timestamptz | NOT NULL |

预置变量由 `install_reference_data` 按 `code` 幂等补种（不覆盖已有值）；后台与询盘邮件实时读取，`GET /api/public/system-vars` 仅输出启用且公开的键值，公开站随下次重建生效。

### site_builder_settings

单行配置表（首次访问「系统 → 公开站」或 `/init` 时创建）：

| 列 | 类型 | 说明 |
| --- | --- | --- |
| id | int identity | PK |
| site_enabled | bool | 默认 `false`（全新部署不启用公开站，公开路径显示占位页；迁移将存量行置为 `true`） |
| schedule_enabled | bool | 是否启用定时重建（新建默认 `false`） |
| interval_minutes / skip_unchanged / max_retries / build_timeout_minutes | int / bool | 定时间隔（1–1440）、无变化跳过、失败重试次数（0–5）、单次超时（1–60 分钟） |
| schedule_days / schedule_start / schedule_end / timezone | json / varchar | 星期（0=周一…6=周日，空为每天）、时段 HH:MM、IANA 时区 |
| updated_at | timestamptz | NOT NULL |

API 启动时自动执行 `install-reference-data`（幂等安装权限/角色/菜单/字典/系统变量，不写演示内容）；`GET /api/public/site-info` 返回 `{site_enabled}` 供前端容器决定是否执行启动构建。

### page_views

公开站文章/作品的浏览事件，仅用于后台仪表盘统计（不进入备份导出/恢复）。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| id | int identity | PK |
| target_type | varchar(16) | `post` / `work` |
| target_id | int | 内容 id（不设外键，内容删除后保留统计） |
| slug / title | varchar | 内容快照，便于展示 |
| path | varchar(255) | 公开路径，如 `/blog/why-astro/` |
| source | varchar(80) | 归一化来源标识：`direct` / `xiaohongshu` / `wechat` / `github` / 搜索引擎或外部域名，默认 `direct` |
| referrer | varchar(512) | 外部来源 origin（仅 `scheme://host`，不存路径与 query；同源或空来源为 NULL） |
| created_at | timestamptz | 记录时间（UTC 按日聚合） |

索引：`(target_type, target_id, created_at)`、`(created_at)`、`(source, created_at)`。`POST /api/public/pageviews` 仅记录已发布内容，同 IP 同内容 60 秒内去重；草稿/不存在的内容静默忽略（204）。写入统计不修改内容行，也不触发公开站重建。

来源归一化规则：优先采用请求体中的 `utm_source`（小写、限 `^[a-z0-9][a-z0-9_-]{0,39}$`，别名如 `xhs` → `xiaohongshu`、`weixin`/`gzh` → `wechat`）；否则解析请求体中的 `document.referrer`（同源或空归为 `direct`，已知平台按域名后缀映射，未知外部站点取去 `www.` 的域名）。公开站脚本在全站页面将 UTM 或跨站 `document.referrer` 存入 `sessionStorage`（`dxh.source`），同标签页内跳转到无参数章节时仍沿用该会话来源。

### media

后台媒体库（「内容 → 媒体库」），支持本地磁盘与 S3 兼容对象存储。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| id | int identity | PK |
| stored_name | varchar(80) | UNIQUE，随机 32 位 hex + 白名单后缀（PNG/JPEG/WebP/GIF/PDF） |
| original_name | varchar(255) | 上传时的原始文件名 |
| mime_type | varchar(80) | MIME 类型 |
| size_bytes | int | 字节数（上限 `MAX_UPLOAD_MB`，默认 10MB） |
| storage | varchar(16) | `local` / `s3`，记录该文件实际存储后端（存量行默认 `local`） |
| created_at | timestamptz | 上传时间 |

URL 按 `storage` 动态解析：历史 `local` 资产在切换 S3 后仍指向 `/uploads/<stored_name>`；S3 资产按 `storage_settings.access_policy` 生成链接——`public` 模式拼接 `s3_public_url`（或 endpoint/bucket）固定公开地址，`private` 模式返回站内 `/api/public/media/{id}`（访问时实时签发 `presign_ttl_seconds` 短效预签名 URL 并 302 跳转，桶可保持完全私有）。备份导出/恢复通过存储抽象读取与写入媒体内容（含 S3），`GET /api/admin/media/{id}` 会扫描文章/作品封面与正文、简历 PDF 返回引用列表。

### storage_settings

单行存储配置表（「系统 → 存储设置」），首次读取时从环境变量（`STORAGE_BACKEND`、`MAX_UPLOAD_MB`、`S3_*`）初始化，之后以数据库为准、保存即生效。

| 列 | 类型 | 说明 |
| --- | --- | --- |
| id | int identity | PK（单行） |
| backend | varchar(16) | `local` / `s3` |
| max_upload_mb | int | 上传大小上限（1–1024 MB） |
| s3_endpoint / s3_bucket / s3_region | varchar | S3 兼容服务地址、桶名、区域（默认 `auto`） |
| s3_access_key / s3_secret_key | varchar | 凭证；`s3_secret_key` 接口只返回掩码 `********`，留空/掩码保存不覆盖 |
| s3_prefix | varchar(128) | 对象 key 前缀（默认 `uploads`） |
| s3_public_url | varchar(512) | 公开访问基址 / CDN 域名（`public` 策略使用） |
| s3_force_path_style | bool | Path-style 寻址（MinIO 等场景） |
| access_policy | varchar(16) | `public`（固定公开链接）/ `private`（302 实时签名跳转） |
| presign_ttl_seconds | int | 私有模式预签名有效期（60–3600 秒，默认 300） |
| created_at / updated_at | timestamptz | NOT NULL；变更纳入公开站构建指纹 |

**不进入备份导出/恢复**：存储凭证属于部署环境配置，避免备份泄露密钥或测试机备份覆盖线上桶配置。

### operation_logs

| 列 | 类型 | 约束 |
| --- | --- | --- |
| id | bigint identity | PK |
| user_id | bigint | NULL, FK admin_users ON DELETE SET NULL |
| user_email | text | NOT NULL（快照） |
| action | LogAction | NOT NULL |
| target_type | text | NULL |
| target_id | text | NULL |
| summary | text | NOT NULL |
| ip | inet | NULL |
| user_agent | text | NULL |
| created_at | timestamptz | NOT NULL |

索引：`(created_at DESC)`、`(user_id, created_at DESC)`、`(action, created_at DESC)`。只记录写操作与 `auth.login`。

## 权限与鉴权规则

- 多角色权限取**并集**，只合并 `status = enabled` 的角色。
- `*:manage` 隐含对应的 `*:read`（鉴权时 manage 满足 read 检查）。
- 系统角色（`is_system`）运行时拥有全部 31 个权限码。
- 用户 `disabled`：登录返回 401；已登录后调用管理接口返回 401。
- 删除/禁用保护：不能禁用自己，不能禁用最后一个启用的管理员。

## 与视觉稿的字段对应

| 页面 | 使用字段 |
| --- | --- |
| admin 作品表 | title, tags[].name, status, sort_order, updated_at |
| admin 作品编辑 | title, slug, year, summary, cover_url, body_md, tags, external_url, status, sort_order, published_at, seo_* |
| admin 文章表 | title, category.name, status, published_at |
| admin 文章编辑 | title, slug, published_at, body_md, category, tags, cover_url, seo_* |
| admin 简历列表 | name, language, headline, is_default, updated_at |
| admin 简历编辑 | name, full_name, headline, language, slug, summary, content.* |
| admin 询盘 | name, email, project_type, budget, status, created_at, message, notes[] |
| public 作品列表 | items[].slug/title/year/summary/tags |
| public 作品详情 | 全部 + prev/next |
| public 文章列表 | 按年份分组：published_at, title |
| public 文章详情 | 全部 + prev/next |
| public 简历 | full_name, headline, email, location, summary, content.*, pdf_url, is_default |
