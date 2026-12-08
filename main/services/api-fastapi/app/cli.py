"""命令行：创建管理员与演示数据。"""

from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.config import get_settings
from app.db.models import Education, Experience, Post, PostCategory, Skill, Work
from app.db.session import get_sessionmaker
from app.services.auth import create_admin
from app.services.content import get_or_create_profile, upsert_tag

SAMPLE_POST = """## 为什么做这个站

这是一篇**已发布**的演示文章，用来检查 Markdown 渲染。

### 技术栈

- 公开站：React Router 预渲染
- 后端：FastAPI
- 数据库：PostgreSQL

```ts
export function greet(name: string) {
  return `你好，${name}`;
}
```

[项目主页](https://example.com)
"""


async def _create_admin(email: str, password: str) -> None:
    session = get_sessionmaker()()
    async with session:
        await create_admin(session, email, password)
    print(f"已创建管理员 {email}")


async def _upsert(session: AsyncSession, model: type[Any], key: str, value: str, **fields: Any) -> Any:
    column = getattr(model, key)
    statement = select(model).where(column == value)
    if hasattr(model, "tags"):
        # 异步会话里不能懒加载关系，已有记录要先把 tags 一起查出来。
        statement = statement.options(selectinload(model.tags))
    row = await session.scalar(statement)
    if row is None:
        row = model(**{key: value}, **fields)
        session.add(row)
    else:
        for name, field_value in fields.items():
            setattr(row, name, field_value)
    return row


async def _seed() -> None:
    now = datetime.now(UTC)
    session = get_sessionmaker()()
    async with session:
        profile = await get_or_create_profile(session)
        profile.name = "独阋"
        profile.headline = "独立开发者，做产品也写代码"
        profile.bio = "用作品和文章建立信任，接少量长期合作。"
        profile.location = "上海"
        profile.email = "hello@example.com"

        skills = [
            ("TypeScript", "前端", True),
            ("React", "前端", True),
            ("FastAPI", "后端", True),
            ("PostgreSQL", "后端", False),
        ]
        for index, (name, group, featured) in enumerate(skills, start=1):
            await _upsert(session, Skill, "name", name, group_name=group, featured=featured, sort_order=index)
        await _upsert(
            session, Experience, "company", "某创业公司",
            title="全栈工程师", start_date="2022-03", end_date="", summary="负责从 0 到 1 的产品研发。", sort_order=1,
        )
        await _upsert(
            session, Education, "school", "某大学",
            degree="计算机科学 本科", start_date="2014-09", end_date="2018-06", summary="", sort_order=1,
        )

        category = await _upsert(session, PostCategory, "slug", "notes", name="笔记")
        web_tag = await upsert_tag(session, "Web", "web")
        await session.flush()

        sample = await _upsert(
            session, Work, "slug", "sample-work",
            title="示例作品", summary="已发布的示例，用来检查列表与详情。", role="独立完成设计与开发",
            process_md="先梳理需求，再用 **契约优先** 的方式拆分前后端。", result_md="- 上线周期 2 周\n- 访问稳定",
            links=[{"label": "在线预览", "url": "https://example.com"}],
            status="published", published_at=now - timedelta(days=1), featured=True,
            meta_description="已发布作品的描述", sort_order=1,
        )
        sample.tags = [web_tag]
        await _upsert(session, Work, "slug", "draft-work", title="草稿作品", status="draft", published_at=None)

        hello = await _upsert(
            session, Post, "slug", "hello-post",
            title="你好", summary="第一篇文章", meta_description="已发布文章", body_md=SAMPLE_POST,
            status="published", published_at=now - timedelta(hours=1), category_id=category.id,
        )
        hello.tags = [web_tag]
        await _upsert(
            session, Post, "slug", "future-post",
            title="定时文章", meta_description="还没到发布时间", body_md="稍后可见",
            status="published", published_at=now + timedelta(days=2),
        )
        await session.commit()
    print("演示数据已写入")


async def _reset(email: str, password: str) -> None:
    from app.core.security import hash_password
    from app.db.models import AdminUser

    session = get_sessionmaker()()
    async with session:
        user = await session.scalar(select(AdminUser).where(AdminUser.email == email))
        if user is None:
            raise SystemExit("管理员不存在")
        user.password_hash = hash_password(password)
        await session.commit()
    print("密码已重置")


def main() -> None:
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    create = sub.add_parser("create-admin")
    create.add_argument("--email", required=True)
    create.add_argument("--password", required=True)
    sub.add_parser("seed-demo")
    reset = sub.add_parser("reset-password")
    reset.add_argument("--email", required=True)
    reset.add_argument("--password", required=True)
    args = parser.parse_args()
    get_settings()
    if args.command == "create-admin":
        asyncio.run(_create_admin(args.email, args.password))
    elif args.command == "seed-demo":
        asyncio.run(_seed())
    elif args.command == "reset-password":
        asyncio.run(_reset(args.email, args.password))


if __name__ == "__main__":
    main()
