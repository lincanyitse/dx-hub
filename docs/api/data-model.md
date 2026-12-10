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
| status | ContentStatus | NOT NULL DEFAULT draft |
| published_at | timestamptz | NULL |
| reading_minutes | smallint | NULL（服务端按正文估算） |
| seo_title / seo_description | text | NULL |
| created_at / updated_at | timestamptz | NOT NULL |

索引：`UNIQUE(slug)`、`(status, published_at DESC)`、`(category_id)`。
规则：`status = published` 时 `category_id` 必填，且 `published_at` 必填。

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

## 与视觉稿的字段对应

| 页面 | 使用字段 |
| --- | --- |
| admin 作品表 | title, tags[].name, status, sort_order, updated_at |
| admin 作品编辑 | title, slug, year, summary, cover_url, body_md, tags, external_url, status, sort_order, published_at, seo_* |
| admin 文章表 | title, category.name, status, reading_minutes, published_at |
| admin 文章编辑 | title, slug, published_at, body_md, category, tags, cover_url, seo_* |
| admin 简历列表 | name, language, headline, is_default, updated_at |
| admin 简历编辑 | name, full_name, headline, language, slug, summary, content.* |
| admin 询盘 | name, email, project_type, budget, status, created_at, message, notes[] |
| public 作品列表 | items[].slug/title/year/summary/tags |
| public 作品详情 | 全部 + prev/next |
| public 文章列表 | 按年份分组：published_at, title, reading_minutes |
| public 文章详情 | 全部 + prev/next |
| public 简历 | full_name, headline, email, location, summary, content.*, pdf_url, is_default |
